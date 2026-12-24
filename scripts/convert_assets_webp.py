"""Convert raw_assets PNGs into alpha-preserving WebP files under public/assets/.

Supports v2.0.0 assets (emerald table, gold die tray, 5 noir portraits, trophy,
and Blender 3D chip/d8 atlases). Enforces total bundle size <= 3.0 MB (3072 KB).
"""

from __future__ import annotations

import argparse
from dataclasses import dataclass
from pathlib import Path

from PIL import Image


MAX_TOTAL_BYTES = 3072 * 1024  # 3.0 MB


@dataclass(frozen=True)
class AssetSpec:
    src: str
    dst: str
    max_size: tuple[int, int] | None
    quality: int
    square_crop: bool = False
    preserve_alpha: bool = True


SPECS: tuple[AssetSpec, ...] = (
    AssetSpec("table_emerald_trim.png", "casino_table_emerald.webp", (768, 1080), 82, False, True),
    AssetSpec("die_tray_gold_trim.png", "die_tray_gold.webp", (320, 256), 84, False, True),
    AssetSpec("trophy_trim.png", "trophy_gold.webp", (512, 512), 85, False, True),
    AssetSpec("chips_atlas.png", "chips_atlas.webp", None, 86, False, True),
    AssetSpec("die_d8_atlas.png", "die_d8_atlas.webp", None, 84, False, True),
    AssetSpec("avatar_you_raw.png", "avatar_you.webp", (192, 192), 82, True, False),
    AssetSpec("avatar_calc_raw.png", "avatar_calc.webp", (192, 192), 82, True, False),
    AssetSpec("avatar_bluff_raw.png", "avatar_bluff.webp", (192, 192), 82, True, False),
    AssetSpec("avatar_cautious_raw.png", "avatar_cautious.webp", (192, 192), 82, True, False),
    AssetSpec("avatar_aggr_raw.png", "avatar_aggr.webp", (192, 192), 82, True, False),
)


def center_crop_square(im: Image.Image) -> Image.Image:
    w, h = im.size
    side = min(w, h)
    x0 = (w - side) // 2
    y0 = max(0, int((h - side) * 0.38))  # slight upward bias favors portrait eyes/head
    if y0 + side > h:
        y0 = h - side
    return im.crop((x0, y0, x0 + side, y0 + side))


def convert_one(src_path: Path, dst_path: Path, spec: AssetSpec) -> int:
    with Image.open(src_path) as im:
        work = im.convert("RGBA" if spec.preserve_alpha else "RGB")
        if spec.square_crop:
            work = center_crop_square(work)
        if spec.max_size is not None:
            if spec.square_crop:
                work = work.resize(spec.max_size, Image.Resampling.LANCZOS)
            else:
                work.thumbnail(spec.max_size, Image.Resampling.LANCZOS)
        dst_path.parent.mkdir(parents=True, exist_ok=True)
        work.save(
            dst_path,
            format="WEBP",
            quality=spec.quality,
            method=6,
            exact=False,
        )
    size = dst_path.stat().st_size
    print(
        f"[webp] {src_path.name} -> {dst_path.name} "
        f"({work.width}x{work.height}, {work.mode}, q={spec.quality}, {size / 1024:.1f} KB)"
    )
    return size


def main() -> None:
    parser = argparse.ArgumentParser(description="Convert raw_assets PNGs to public/assets WebPs.")
    parser.add_argument("--raw-dir", default="raw_assets", help="Source directory containing PNGs")
    parser.add_argument("--out-dir", default="public/assets", help="Output directory for WebPs")
    parser.add_argument("--require-all", action="store_true", help="Fail if any asset PNG is missing")
    args = parser.parse_args()

    raw_dir = Path(args.raw_dir)
    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)

    converted = 0
    missing: list[str] = []
    for spec in SPECS:
        src_path = raw_dir / spec.src
        dst_path = out_dir / spec.dst
        if not src_path.exists():
            missing.append(spec.src)
            print(f"[skip] missing {src_path}")
            continue
        convert_one(src_path, dst_path, spec)
        converted += 1

    if args.require_all and missing:
        raise SystemExit(f"Missing required raw PNGs: {', '.join(missing)}")
    if converted == 0:
        raise SystemExit("No PNG assets found to convert.")

    total_bytes = sum(p.stat().st_size for p in out_dir.glob("*.webp"))
    total_kb = total_bytes / 1024.0
    print(f"[total] {out_dir}: {total_kb:.1f} KB / {MAX_TOTAL_BYTES / 1024:.0f} KB limit")
    if total_bytes > MAX_TOTAL_BYTES:
        raise SystemExit(f"Asset bundle exceeds 3.0 MB limit: {total_kb:.1f} KB")


if __name__ == "__main__":
    main()
