"""Convert raw_assets PNGs into alpha-preserving WebP files under public/assets/.

Enforces total bundle size <= 2.5 MB (2560 KB) with Pillow method=6.
"""

from __future__ import annotations

import argparse
from dataclasses import dataclass
from pathlib import Path

from PIL import Image


MAX_TOTAL_BYTES = 2560 * 1024  # 2.5 MB


@dataclass(frozen=True)
class AssetSpec:
    src: str
    dst: str
    max_size: tuple[int, int] | None
    quality: int


SPECS: tuple[AssetSpec, ...] = (
    AssetSpec("table_trim.png", "casino_table.webp", (768, 1024), 82),
    AssetSpec("trophy_trim.png", "trophy_gold.webp", (512, 512), 85),
    AssetSpec("chips_atlas.png", "chips_atlas.webp", None, 86),
    AssetSpec("die_d8_atlas.png", "die_d8_atlas.webp", None, 84),
)


def convert_one(src_path: Path, dst_path: Path, spec: AssetSpec) -> int:
    with Image.open(src_path) as im:
        rgba = im.convert("RGBA")
        if spec.max_size is not None:
            rgba.thumbnail(spec.max_size, Image.Resampling.LANCZOS)
        dst_path.parent.mkdir(parents=True, exist_ok=True)
        rgba.save(
            dst_path,
            format="WEBP",
            quality=spec.quality,
            method=6,
            exact=False,
        )
    size = dst_path.stat().st_size
    print(f"[webp] {src_path.name} -> {dst_path.name} ({rgba.width}x{rgba.height}, q={spec.quality}, {size / 1024:.1f} KB)")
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
        raise SystemExit(f"Asset bundle exceeds 2.5 MB limit: {total_kb:.1f} KB")


if __name__ == "__main__":
    main()
