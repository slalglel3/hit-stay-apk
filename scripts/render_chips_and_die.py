"""Headless Blender 4.5.16 script to render luxury casino chips and an obsidian/gold d8 die.

Usage:
    /home/slalglel/.local/bin/blender --background --python scripts/render_chips_and_die.py -- --out raw_assets/blender
"""

from __future__ import annotations

import argparse
import math
import os
import sys
from pathlib import Path

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector


def parse_args() -> argparse.Namespace:
    argv = sys.argv
    if "--" in argv:
        argv = argv[argv.index("--") + 1 :]
    else:
        argv = []
    parser = argparse.ArgumentParser(description="Render HIT, STAY 3D chips and d8 die.")
    parser.add_argument("--out", default="raw_assets/blender", help="Output directory")
    parser.add_argument("--samples", type=int, default=20, help="Cycles CPU sample count")
    return parser.parse_args(argv)


def hex_to_rgba(hex_str: str, alpha: float = 1.0) -> tuple[float, float, float, float]:
    """Convert sRGB hex color to linear RGBA for Blender shader sockets."""
    h = hex_str.lstrip("#")
    r = int(h[0:2], 16) / 255.0
    g = int(h[2:4], 16) / 255.0
    b = int(h[4:6], 16) / 255.0

    def to_lin(c: float) -> float:
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4

    return (to_lin(r), to_lin(g), to_lin(b), alpha)


def reset_scene() -> bpy.types.Scene:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 20
    scene.cycles.use_adaptive_sampling = False
    scene.cycles.use_denoising = False
    scene.cycles.max_bounces = 4
    scene.cycles.diffuse_bounces = 2
    scene.cycles.glossy_bounces = 3
    scene.cycles.transmission_bounces = 0
    scene.cycles.transparent_max_bounces = 4
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.image_settings.color_depth = "8"
    scene.render.image_settings.compression = 15

    # Color management (AgX available in Blender 4.x; fall back cleanly if needed)
    try:
        scene.view_settings.view_transform = "AgX"
        try:
            scene.view_settings.look = "AgX - Medium High Contrast"
        except TypeError:
            scene.view_settings.look = "None"
    except TypeError:
        scene.view_settings.view_transform = "Filmic"
    scene.view_settings.exposure = 0.25
    scene.view_settings.gamma = 1.0

    # Subtle ambient world for realistic metal reflections (hidden by film_transparent)
    world = bpy.data.worlds.new("StudioWorld")
    scene.world = world
    world.use_nodes = True
    nodes = world.node_tree.nodes
    links = world.node_tree.links
    nodes.clear()
    bg = nodes.new(type="ShaderNodeBackground")
    bg.inputs["Color"].default_value = hex_to_rgba("#243048")
    bg.inputs["Strength"].default_value = 1.4
    out = nodes.new(type="ShaderNodeOutputWorld")
    links.new(bg.outputs["Background"], out.inputs["Surface"])

    return scene


def make_principled_material(
    name: str,
    color_hex: str,
    metallic: float = 0.0,
    roughness: float = 0.35,
    specular: float = 0.55,
    coat_weight: float = 0.0,
    coat_roughness: float = 0.12,
    emission_hex: str | None = None,
    emission_strength: float = 0.0,
) -> bpy.types.Material:
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    bsdf = nodes.get("Principled BSDF")
    if bsdf is None:
        bsdf = nodes.new("ShaderNodeBsdfPrincipled")

    bsdf.inputs["Base Color"].default_value = hex_to_rgba(color_hex)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = specular
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat_weight
    if "Coat Roughness" in bsdf.inputs:
        bsdf.inputs["Coat Roughness"].default_value = coat_roughness
    if emission_hex and "Emission Color" in bsdf.inputs:
        bsdf.inputs["Emission Color"].default_value = hex_to_rgba(emission_hex)
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    return mat


def add_area_light(
    name: str,
    location: tuple[float, float, float],
    target: tuple[float, float, float],
    energy: float,
    size: float,
    color_hex: str,
) -> bpy.types.Object:
    light_data = bpy.data.lights.new(name=name, type="AREA")
    light_data.energy = energy
    light_data.size = size
    light_data.shape = "DISK"
    c = hex_to_rgba(color_hex)
    light_data.color = (c[0], c[1], c[2])
    obj = bpy.data.objects.new(name=name, object_data=light_data)
    bpy.context.collection.objects.link(obj)
    obj.location = Vector(location)
    direction = Vector(target) - obj.location
    obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    return obj


def setup_camera_and_lights(cam_loc: tuple[float, float, float], ortho_scale: float) -> bpy.types.Object:
    cam_data = bpy.data.cameras.new("MainCam")
    cam_data.type = "ORTHO"
    cam_data.ortho_scale = ortho_scale
    cam_data.clip_start = 0.1
    cam_data.clip_end = 50.0
    cam_obj = bpy.data.objects.new("MainCam", cam_data)
    bpy.context.collection.objects.link(cam_obj)
    cam_obj.location = Vector(cam_loc)
    direction = Vector((0.0, 0.0, 0.0)) - cam_obj.location
    cam_obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.camera = cam_obj

    # Warm luxury key light (top-right-front)
    add_area_light("KeyWarm", (2.8, -3.8, 3.0), (0.0, 0.0, 0.0), energy=190.0, size=2.8, color_hex="#FFF2D8")
    # Cool rim light (left-back) for noir edge separation
    add_area_light("RimCool", (-3.4, 2.2, 2.0), (0.0, 0.0, 0.0), energy=150.0, size=2.6, color_hex="#B5D4FF")
    # Lower-front bounce fill so tilted chip faces (30/60/120 deg) and bottom die edges stay bright & rich
    add_area_light("FillFrontLow", (-1.4, -4.4, -2.6), (0.0, 0.0, 0.0), energy=180.0, size=3.8, color_hex="#F0E8DA")
    # Subtle warm top accent for gold bevel gleam
    add_area_light("AccentGold", (0.8, -1.8, 4.0), (0.0, 0.0, 0.0), energy=110.0, size=2.2, color_hex="#FFE5AE")
    # Right-bottom accent so resting diamond right/bottom gold edges gleam sharply
    add_area_light("AccentRightLow", (3.2, -3.2, -2.0), (0.0, 0.0, 0.0), energy=120.0, size=2.4, color_hex="#FFE7BA")
    return cam_obj


def clear_mesh_objects() -> None:
    for obj in list(bpy.data.objects):
        if obj.type in {"MESH", "EMPTY"}:
            bpy.data.objects.remove(obj, do_unlink=True)
    for mesh in list(bpy.data.meshes):
        if mesh.users == 0:
            bpy.data.meshes.remove(mesh)


def set_smooth_normals(obj: bpy.types.Object) -> None:
    mesh = obj.data
    if isinstance(mesh, bpy.types.Mesh):
        mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))
        mesh.update()


def create_mesh_obj(name: str, bm: bmesh.types.BMesh, material: bpy.types.Material, parent: bpy.types.Object, smooth: bool = True) -> bpy.types.Object:
    mesh = bpy.data.meshes.new(name)
    bm.normal_update()
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.data.materials.append(material)
    bpy.context.collection.objects.link(obj)
    obj.parent = parent
    if smooth:
        set_smooth_normals(obj)
    return obj


def build_chip_assembly(
    name: str,
    body_mat: bpy.types.Material,
    notch_mat: bpy.types.Material,
    inner_mat: bpy.types.Material,
    accent_mat: bpy.types.Material,
    notch_count: int,
) -> bpy.types.Object:
    """Build a multi-part casino chip centered at origin, lying flat facing -Y (front camera at -Y)."""
    root = bpy.data.objects.new(name, None)
    bpy.context.collection.objects.link(root)

    # All local geometry built with chip axis along Z, then root-level inner pivot rotated X=+90deg so face points to -Y camera.
    face_pivot = bpy.data.objects.new(f"{name}_pivot", None)
    bpy.context.collection.objects.link(face_pivot)
    face_pivot.parent = root
    face_pivot.rotation_euler = Euler((math.radians(90.0), 0.0, 0.0), "XYZ")

    radius = 1.0
    half_t = 0.115

    # 1. Main beveled chip body disc
    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        cap_tris=False,
        segments=64,
        radius1=radius,
        radius2=radius,
        depth=half_t * 2.0,
    )
    cap_edges = [e for e in bm.edges if abs(e.verts[0].co.z - e.verts[1].co.z) < 1e-4]
    bmesh.ops.bevel(bm, geom=cap_edges, offset=0.032, segments=3, affect="EDGES", clamp_overlap=True)
    create_mesh_obj(f"{name}_body", bm, body_mat, face_pivot, smooth=True)

    # 2. Inner recessed medallion disc (front & back)
    for side in (-1.0, 1.0):
        bm_in = bmesh.new()
        bmesh.ops.create_cone(
            bm_in,
            cap_ends=True,
            cap_tris=False,
            segments=64,
            radius1=0.61,
            radius2=0.59,
            depth=0.018,
            matrix=Matrix.Translation((0.0, 0.0, side * (half_t + 0.004))),
        )
        in_edges = [e for e in bm_in.edges if abs(e.verts[0].co.z - e.verts[1].co.z) < 1e-4]
        bmesh.ops.bevel(bm_in, geom=in_edges, offset=0.007, segments=2, affect="EDGES", clamp_overlap=True)
        create_mesh_obj(f"{name}_medallion_{int(side)}", bm_in, inner_mat, face_pivot, smooth=True)

    # 3. Outer & inner metallic bevel rings (front & back)
    def add_ring(label: str, r_outer: float, r_inner: float, ring_h: float, mat: bpy.types.Material) -> None:
        for side in (-1.0, 1.0):
            bm_r = bmesh.new()
            segs = 64
            z_bot = side * (half_t - 0.002)
            z_top = side * (half_t + ring_h)
            v_ob = []
            v_ot = []
            v_it = []
            v_ib = []
            for i in range(segs):
                a = 2.0 * math.pi * i / segs
                ca, sa = math.cos(a), math.sin(a)
                v_ob.append(bm_r.verts.new((r_outer * ca, r_outer * sa, z_bot)))
                v_ot.append(bm_r.verts.new((r_outer * ca, r_outer * sa, z_top)))
                v_it.append(bm_r.verts.new((r_inner * ca, r_inner * sa, z_top)))
                v_ib.append(bm_r.verts.new((r_inner * ca, r_inner * sa, z_bot)))
            for i in range(segs):
                j = (i + 1) % segs
                bm_r.faces.new((v_ob[i], v_ob[j], v_ot[j], v_ot[i]))
                bm_r.faces.new((v_ot[i], v_ot[j], v_it[j], v_it[i]))
                bm_r.faces.new((v_it[i], v_it[j], v_ib[j], v_ib[i]))
                bm_r.faces.new((v_ib[i], v_ib[j], v_ob[j], v_ob[i]))
            bmesh.ops.recalc_face_normals(bm_r, faces=bm_r.faces)
            bmesh.ops.bevel(bm_r, geom=list(bm_r.edges), offset=0.004, segments=1, affect="EDGES", clamp_overlap=True)
            create_mesh_obj(f"{name}_{label}_{int(side)}", bm_r, mat, face_pivot, smooth=True)

    add_ring("ring_outer", 0.775, 0.725, 0.022, accent_mat)
    add_ring("ring_inner", 0.565, 0.530, 0.026, accent_mat)

    # 4. Rim notches wrapping edge & front/back collar
    arc_half = math.radians(11.0 if notch_count == 8 else 13.0)
    r_in_notch = 0.785
    r_out_notch = 1.012
    z_notch = half_t + 0.011
    sub_segs = 5
    bm_n = bmesh.new()
    for k in range(notch_count):
        base_a = 2.0 * math.pi * k / notch_count + math.pi / notch_count
        ring_verts = []
        for s in range(sub_segs + 1):
            a = base_a - arc_half + (2.0 * arc_half * s / sub_segs)
            ca, sa = math.cos(a), math.sin(a)
            p_ib = bm_n.verts.new((r_in_notch * ca, r_in_notch * sa, -z_notch))
            p_ob = bm_n.verts.new((r_out_notch * ca, r_out_notch * sa, -z_notch))
            p_ot = bm_n.verts.new((r_out_notch * ca, r_out_notch * sa, z_notch))
            p_it = bm_n.verts.new((r_in_notch * ca, r_in_notch * sa, z_notch))
            ring_verts.append((p_ib, p_ob, p_ot, p_it))
        for s in range(sub_segs):
            a0, a1, a2, a3 = ring_verts[s]
            b0, b1, b2, b3 = ring_verts[s + 1]
            bm_n.faces.new((a0, a1, b1, b0))
            bm_n.faces.new((a1, a2, b2, b1))
            bm_n.faces.new((a2, a3, b3, b2))
            bm_n.faces.new((a3, a0, b0, b3))
        # end caps
        a0, a1, a2, a3 = ring_verts[0]
        bm_n.faces.new((a0, a3, a2, a1))
        b0, b1, b2, b3 = ring_verts[-1]
        bm_n.faces.new((b0, b1, b2, b3))
    bmesh.ops.recalc_face_normals(bm_n, faces=bm_n.faces)
    bmesh.ops.bevel(bm_n, geom=list(bm_n.edges), offset=0.008, segments=1, affect="EDGES", clamp_overlap=True)
    create_mesh_obj(f"{name}_notches", bm_n, notch_mat, face_pivot, smooth=False)

    # 5. Subtle center 4-point luxury diamond crest (no text/numbers)
    for side in (-1.0, 1.0):
        bm_c = bmesh.new()
        z0 = side * (half_t + 0.010)
        z1 = side * (half_t + 0.036)
        pts = [
            (0.0, 0.34),
            (0.085, 0.085),
            (0.34, 0.0),
            (0.085, -0.085),
            (0.0, -0.34),
            (-0.085, -0.085),
            (-0.34, 0.0),
            (-0.085, 0.085),
        ]
        bot_v = [bm_c.verts.new((px, py, z0)) for px, py in pts]
        top_v = [bm_c.verts.new((px * 0.86, py * 0.86, z1)) for px, py in pts]
        bm_c.faces.new(top_v if side > 0 else list(reversed(top_v)))
        bm_c.faces.new(list(reversed(bot_v)) if side > 0 else bot_v)
        n = len(pts)
        for i in range(n):
            j = (i + 1) % n
            if side > 0:
                bm_c.faces.new((bot_v[i], bot_v[j], top_v[j], top_v[i]))
            else:
                bm_c.faces.new((bot_v[j], bot_v[i], top_v[i], top_v[j]))
        bmesh.ops.recalc_face_normals(bm_c, faces=bm_c.faces)
        create_mesh_obj(f"{name}_crest_{int(side)}", bm_c, accent_mat, face_pivot, smooth=False)

    # 6. Small rim accent pips between notches
    bm_pips = bmesh.new()
    for k in range(notch_count):
        a = 2.0 * math.pi * k / notch_count
        px, py = 0.665 * math.cos(a), 0.665 * math.sin(a)
        for side in (-1.0, 1.0):
            bmesh.ops.create_cone(
                bm_pips,
                cap_ends=True,
                cap_tris=False,
                segments=12,
                radius1=0.032,
                radius2=0.024,
                depth=0.024,
                matrix=Matrix.Translation((px, py, side * (half_t + 0.014))),
            )
    create_mesh_obj(f"{name}_pips", bm_pips, accent_mat, face_pivot, smooth=True)

    return root


def build_octahedron_die(
    body_mat: bpy.types.Material,
    edge_mat: bpy.types.Material,
) -> bpy.types.Object:
    """Build a regular octahedron d8 with dark obsidian faces and brushed gold beveled edges."""
    bm = bmesh.new()
    s = 1.0
    v_px = bm.verts.new((s, 0.0, 0.0))
    v_nx = bm.verts.new((-s, 0.0, 0.0))
    v_py = bm.verts.new((0.0, s, 0.0))
    v_ny = bm.verts.new((0.0, -s, 0.0))
    v_pz = bm.verts.new((0.0, 0.0, s))
    v_nz = bm.verts.new((0.0, 0.0, -s))

    face_defs = [
        (v_pz, v_px, v_py),
        (v_pz, v_py, v_nx),
        (v_pz, v_nx, v_ny),
        (v_pz, v_ny, v_px),
        (v_nz, v_py, v_px),
        (v_nz, v_nx, v_py),
        (v_nz, v_ny, v_nx),
        (v_nz, v_px, v_ny),
    ]
    for fverts in face_defs:
        f = bm.faces.new(fverts)
        f.material_index = 0
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)

    # Bevel all 12 edges and 6 vertices cleanly with brushed gold material
    edges = list(bm.edges)
    res = bmesh.ops.bevel(
        bm,
        geom=edges,
        offset=0.075,
        offset_type="OFFSET",
        segments=2,
        profile=0.65,
        affect="EDGES",
        clamp_overlap=True,
    )
    for f in res.get("faces", []):
        f.material_index = 1

    mesh = bpy.data.meshes.new("OctaDieD8")
    bm.normal_update()
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new("OctaDieD8", mesh)
    obj.data.materials.append(body_mat)
    obj.data.materials.append(edge_mat)
    bpy.context.collection.objects.link(obj)
    # Crisp flat facets on obsidian faces, subtle smooth catchlight on gold bevels
    for poly in obj.data.polygons:
        poly.use_smooth = poly.material_index == 1
    obj.data.update()
    return obj


def render_chips(scene: bpy.types.Scene, out_dir: Path) -> None:
    chips_dir = out_dir / "chips"
    chips_dir.mkdir(parents=True, exist_ok=True)
    scene.render.resolution_x = 128
    scene.render.resolution_y = 128
    scene.render.resolution_percentage = 100

    # Shared accents
    gold_bright = make_principled_material("GoldBright", "#F3D36B", metallic=0.92, roughness=0.22, coat_weight=0.2)
    ivory_accent = make_principled_material("IvoryAccent", "#F2ECDC", metallic=0.08, roughness=0.28, coat_weight=0.35)
    silver_bright = make_principled_material("SilverBright", "#F2F6FC", metallic=0.88, roughness=0.20, coat_weight=0.2)

    specs = [
        (
            "chip_10",
            make_principled_material("GoldAmber", "#D4AF37", metallic=0.88, roughness=0.26, coat_weight=0.25),
            make_principled_material("ObsidianNotch", "#151923", metallic=0.35, roughness=0.28, coat_weight=0.45),
            make_principled_material("BronzeMedallion", "#7A5B14", metallic=0.72, roughness=0.34, coat_weight=0.2),
            gold_bright,
            8,
        ),
        (
            "chip_5",
            make_principled_material("CrimsonBody", "#C83E46", metallic=0.14, roughness=0.27, coat_weight=0.55),
            ivory_accent,
            make_principled_material("BurgundyMedallion", "#6B1B21", metallic=0.20, roughness=0.30, coat_weight=0.45),
            gold_bright,
            8,
        ),
        (
            "chip_1",
            make_principled_material("SilverIvoryBody", "#DDE3EE", metallic=0.28, roughness=0.26, coat_weight=0.45),
            make_principled_material("SlateNotch", "#2F394B", metallic=0.35, roughness=0.30, coat_weight=0.35),
            make_principled_material("SteelMedallion", "#8B97AD", metallic=0.45, roughness=0.32, coat_weight=0.30),
            silver_bright,
            6,
        ),
    ]

    # Slightly elevated camera for crisp edge depth while keeping frame 0 heroic and circular
    setup_camera_and_lights((0.0, -4.4, 0.0), ortho_scale=2.36)

    # 6 tilt/spin frames: 0, 30, 60, 90, 120, 150 deg tilting slightly toward the warm key light so every angle gleams
    angles_deg = [0, 30, 60, 90, 120, 150]
    for prefix, body_mat, notch_mat, inner_mat, accent_mat, notch_count in specs:
        clear_mesh_objects()
        chip = build_chip_assembly(prefix, body_mat, notch_mat, inner_mat, accent_mat, notch_count)
        for idx, deg in enumerate(angles_deg):
            if idx == 0:
                chip.rotation_euler = Euler((0.0, 0.0, 0.0), "XYZ")
            else:
                rad = math.radians(deg)
                # Negative X rotation tilts top face toward overhead/front key light, keeping luxury colors vivid on every frame
                chip.rotation_euler = Euler((-rad, math.radians(14.0 * math.sin(rad)), math.radians(16.0 * math.sin(rad))), "XYZ")
            out_path = chips_dir / f"{prefix}_{idx}.png"
            scene.render.filepath = str(out_path)
            bpy.ops.render.render(write_still=True)
            print(f"[chip] rendered {out_path}")


def render_die(samples: int, out_dir: Path) -> None:
    die_dir = out_dir / "die"
    die_dir.mkdir(parents=True, exist_ok=True)
    # Remove old lights/camera before fresh die rig
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = samples
    scene.cycles.use_adaptive_sampling = False
    scene.cycles.use_denoising = False
    scene.cycles.max_bounces = 4
    scene.cycles.diffuse_bounces = 2
    scene.cycles.glossy_bounces = 3
    scene.cycles.transmission_bounces = 0
    scene.cycles.transparent_max_bounces = 4
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.image_settings.color_depth = "8"
    scene.render.resolution_x = 160
    scene.render.resolution_y = 160
    scene.render.resolution_percentage = 100
    try:
        scene.view_settings.view_transform = "AgX"
        try:
            scene.view_settings.look = "AgX - Medium High Contrast"
        except TypeError:
            scene.view_settings.look = "None"
    except TypeError:
        scene.view_settings.view_transform = "Filmic"
    scene.view_settings.exposure = 0.35

    world = bpy.data.worlds.new("DieWorld")
    scene.world = world
    world.use_nodes = True
    nodes = world.node_tree.nodes
    links = world.node_tree.links
    nodes.clear()
    bg = nodes.new(type="ShaderNodeBackground")
    bg.inputs["Color"].default_value = hex_to_rgba("#23304D")
    bg.inputs["Strength"].default_value = 1.35
    out = nodes.new(type="ShaderNodeOutputWorld")
    links.new(bg.outputs["Background"], out.inputs["Surface"])

    setup_camera_and_lights((0.0, -4.6, 0.0), ortho_scale=2.28)

    obsidian = make_principled_material(
        "ObsidianBody",
        "#182030",
        metallic=0.30,
        roughness=0.32,
        specular=0.68,
        coat_weight=0.55,
        coat_roughness=0.14,
    )
    brushed_gold = make_principled_material(
        "BrushedGoldEdge",
        "#E6C056",
        metallic=0.92,
        roughness=0.22,
        coat_weight=0.20,
    )

    die = build_octahedron_die(obsidian, brushed_gold)

    # 8 tumbling frames across distinct 3D orientations
    tumble_angles = [
        (18, 22, 10),
        (52, 65, 35),
        (88, 110, 58),
        (124, 152, 92),
        (162, 198, 128),
        (205, 240, 165),
        (252, 286, 205),
        (308, 328, 250),
    ]
    for idx, (rx, ry, rz) in enumerate(tumble_angles):
        die.rotation_euler = Euler((math.radians(rx), math.radians(ry), math.radians(rz)), "XYZ")
        out_path = die_dir / f"d8_{idx}.png"
        scene.render.filepath = str(out_path)
        bpy.ops.render.render(write_still=True)
        print(f"[die] rendered {out_path}")

    # Front-facing diamond resting frame: sharp symmetric diamond facing camera with gentle upper light catch
    die.rotation_euler = Euler((math.radians(0.0), math.radians(0.0), math.radians(0.0)), "XYZ")
    # Slightly tilt rest diamond so all 4 bevel arms catch crisp key/fill highlights symmetrically
    die.rotation_euler = Euler((math.radians(-4.0), math.radians(4.0), math.radians(0.0)), "XYZ")
    rest_path = die_dir / "d8_rest.png"
    scene.render.filepath = str(rest_path)
    bpy.ops.render.render(write_still=True)
    print(f"[die] rendered {rest_path}")


def main() -> None:
    args = parse_args()
    out_dir = Path(args.out).resolve()
    out_dir.mkdir(parents=True, exist_ok=True)
    os.makedirs(out_dir / "chips", exist_ok=True)
    os.makedirs(out_dir / "die", exist_ok=True)

    samples = max(8, min(64, args.samples))
    scene = reset_scene()
    scene.cycles.samples = samples
    render_chips(scene, out_dir)
    render_die(samples, out_dir)
    print(f"[done] Rendered chips & d8 die to {out_dir}")


if __name__ == "__main__":
    main()
