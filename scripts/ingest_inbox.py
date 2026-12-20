#!/usr/bin/env python3
"""Generate 640px WebP thumbnails and JSON data templates for memes, realistic3d, and comics.

Usage examples:
  .venv-cutout\\Scripts\\python.exe scripts\\ingest_inbox.py --section memes --input inbox_raw --characters deepseek --creator ZipZipPipe
  .venv-cutout\\Scripts\\python.exe scripts\\ingest_inbox.py --section realistic3d --input inbox_raw --characters claude --medium "Cosplay"
  .venv-cutout\\Scripts\\python.exe scripts\\ingest_inbox.py --section comics --input inbox_raw/comic_01 --characters deepseek,claude --title "大肥鱼与小C日常"
  .venv-cutout\\Scripts\\python.exe scripts\\ingest_inbox.py --section comics --input assets/images/cp-claude-deepseek-lean.png --dry-run
"""

from __future__ import annotations

import argparse
import json
import re
import shutil
import sys
from pathlib import Path

try:
    from PIL import Image, ImageOps
except ImportError as exc:
    sys.stderr.write(
        "ERROR: Pillow is required. Run with .venv-cutout\\Scripts\\python.exe or install Pillow.\n"
    )
    raise SystemExit(1) from exc

ROOT = Path(__file__).resolve().parent.parent
IMAGES_DIR = ROOT / "assets" / "images"
THUMBS_DIR = ROOT / "assets" / "thumbs"
SUPPORTED_EXTS = {".png", ".jpg", ".jpeg", ".webp", ".bmp"}

SECTION_DEFAULTS = {
    "memes": {"prefix": "meme", "tag": "社区表情包"},
    "realistic3d": {"prefix": "r3d", "tag": "真人 / 立体", "medium": "Cosplay / 3D 渲染"},
    "comics": {"prefix": "comic", "tag": "同人漫画"},
}


def slugify(text: str) -> str:
    cleaned = re.sub(r"[^a-zA-Z0-9\u4e00-\u9fff_-]+", "-", text.strip()).strip("-")
    return cleaned.lower() or "item"


def collect_images(input_path: Path) -> list[Path]:
    if not input_path.exists():
        raise FileNotFoundError(f"Input path does not exist: {input_path}")
    if input_path.is_file():
        if input_path.suffix.lower() not in SUPPORTED_EXTS:
            raise ValueError(f"Unsupported image extension: {input_path.name}")
        return [input_path]
    files = [
        p
        for p in sorted(input_path.iterdir(), key=lambda x: x.name.lower())
        if p.is_file() and p.suffix.lower() in SUPPORTED_EXTS
    ]
    return files


def build_webp_thumb(src: Path, dst: Path, max_side: int, quality: int, dry_run: bool) -> tuple[int, int]:
    with Image.open(src) as img:
        img = ImageOps.exif_transpose(img)
        has_alpha = img.mode in ("RGBA", "LA") or ("transparency" in img.info)
        converted = img.convert("RGBA" if has_alpha else "RGB")
        converted.thumbnail((max_side, max_side), Image.Resampling.LANCZOS)
        w, h = converted.size
        if not dry_run:
            dst.parent.mkdir(parents=True, exist_ok=True)
            converted.save(
                dst,
                format="WEBP",
                quality=quality,
                alpha_quality=95,
                method=4,
            )
    return w, h


def resolve_asset_rel(src: Path, copy_to_images: bool, dry_run: bool) -> tuple[str, str]:
    try:
        rel = src.resolve().relative_to(ROOT.resolve())
        if rel.parts[:2] == ("assets", "images"):
            file_rel = rel.as_posix()
            thumb_rel = f"assets/thumbs/{src.stem}.webp"
            return file_rel, thumb_rel
    except ValueError:
        pass

    dest_img = IMAGES_DIR / src.name
    if copy_to_images and not dry_run:
        IMAGES_DIR.mkdir(parents=True, exist_ok=True)
        if src.resolve() != dest_img.resolve():
            shutil.copy2(src, dest_img)
    return f"assets/images/{src.name}", f"assets/thumbs/{src.stem}.webp"


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Generate 640px WebP thumbnails and JSON templates for memes / realistic3d / comics."
    )
    parser.add_argument(
        "--section",
        choices=("memes", "realistic3d", "comics"),
        default="memes",
        help="Target section in data/characters.json (default: memes)",
    )
    parser.add_argument(
        "--input",
        default="inbox_raw",
        help="Input image file or directory (default: inbox_raw)",
    )
    parser.add_argument(
        "--characters",
        default="",
        help="Comma-separated character IDs, e.g. deepseek,claude",
    )
    parser.add_argument("--title", default="", help="Title for comic or single item")
    parser.add_argument("--creator", default="", help="Artist or creator attribution")
    parser.add_argument("--tag", default="", help="Display tag")
    parser.add_argument("--medium", default="", help="Medium label for realistic3d (e.g. Cosplay, 3D 渲染)")
    parser.add_argument("--source-url", default="", help="Original post URL")
    parser.add_argument("--source-label", default="查看原帖出处", help="Source link label")
    parser.add_argument("--max-side", type=int, default=640, help="Max thumbnail dimension in px (default: 640)")
    parser.add_argument("--quality", type=int, default=80, help="WebP quality 1-100 (default: 80)")
    parser.add_argument(
        "--copy-to-images",
        action="store_true",
        help="Copy source images into assets/images/ automatically",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Preview thumbnail paths and JSON output without writing files",
    )
    args = parser.parse_args()

    input_path = Path(args.input)
    if not input_path.is_absolute():
        input_path = (ROOT / input_path).resolve()

    images = collect_images(input_path)
    if not images:
        print(f"[INGEST-PY] No supported images found in: {input_path}")
        return 0

    char_ids = [c.strip() for c in args.characters.split(",") if c.strip()]
    defaults = SECTION_DEFAULTS[args.section]
    tag = args.tag or defaults["tag"]
    templates: list[dict] = []

    if args.section == "comics":
        pages = []
        for idx, img_path in enumerate(images, start=1):
            file_rel, thumb_rel = resolve_asset_rel(img_path, args.copy_to_images, args.dry_run)
            thumb_abs = ROOT / thumb_rel
            w, h = build_webp_thumb(img_path, thumb_abs, args.max_side, args.quality, args.dry_run)
            mode = "DRY-RUN" if args.dry_run else "WROTE"
            print(f"[{mode}] {img_path.name} -> {thumb_rel} ({w}x{h})")
            pages.append(
                {
                    "file": file_rel,
                    "thumbFile": thumb_rel,
                    "caption": f"第 {idx} 页",
                }
            )
        comic_title = args.title or (input_path.stem if input_path.is_file() else input_path.name)
        comic_id = f"{defaults['prefix']}-{slugify(comic_title)}"
        templates.append(
            {
                "id": comic_id,
                "title": comic_title,
                "tag": tag,
                "characters": char_ids,
                "creator": args.creator or "待补充画师",
                "cover": pages[0]["file"],
                "coverThumb": pages[0]["thumbFile"],
                "summary": "待补充漫画简介。",
                "pages": pages,
                "sourceLabel": args.source_label,
                "sourceUrl": args.source_url,
            }
        )
    else:
        for img_path in images:
            file_rel, thumb_rel = resolve_asset_rel(img_path, args.copy_to_images, args.dry_run)
            thumb_abs = ROOT / thumb_rel
            w, h = build_webp_thumb(img_path, thumb_abs, args.max_side, args.quality, args.dry_run)
            mode = "DRY-RUN" if args.dry_run else "WROTE"
            print(f"[{mode}] {img_path.name} -> {thumb_rel} ({w}x{h})")
            item_title = args.title if (args.title and len(images) == 1) else img_path.stem
            entry = {
                "id": f"{defaults['prefix']}-{slugify(img_path.stem)}",
                "title": item_title,
                "tag": tag,
                "characters": char_ids,
                "creator": args.creator or "待补充画师",
                "file": file_rel,
                "thumbFile": thumb_rel,
                "caption": "待补充作品说明。",
                "sourceLabel": args.source_label,
                "sourceUrl": args.source_url,
            }
            if args.section == "realistic3d":
                entry["medium"] = args.medium or defaults["medium"]
            templates.append(entry)

    print(f"\n=== JSON TEMPLATE FOR data/characters.json -> \"{args.section}\" ===")
    print(json.dumps(templates, ensure_ascii=False, indent=2))
    print("\n提示：将上述模板粘贴进 data/characters.json 对应数组后，执行 node scripts/sync_atlas.mjs 即可同步至 data/characters.js。")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
