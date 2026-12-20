"""Extract high-resolution square meme crops from existing chibi sheets and comics."""
from __future__ import annotations

import os
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / "assets" / "images"
SCRATCH_SHEET = ROOT / ".cache" / "verify_crops.jpg"

# Each entry: (out_name, src_rel, (rx1, ry1, rx2, ry2)) in normalized [0..1] coordinates.
# Coordinates will be squared/clamped cleanly and verified >= 320x320.
CROPS: list[tuple[str, str, tuple[float, float, float, float]]] = [
    # 1-2. cp-claude-deepseek-chibi.png (1536x1024)
    ("meme-crop-claude-rules-warning.png", "assets/images/cp-claude-deepseek-chibi.png", (0.0, 0.0, 0.505, 0.99)),
    ("meme-crop-deepseek-giggle.png", "assets/images/cp-claude-deepseek-chibi.png", (0.515, 0.0, 1.0, 0.99)),
    # 3. deepseek-chibi-sheet.png (1774x887)
    ("meme-crop-deepseek-chibi-wave.png", "assets/images/deepseek-chibi-sheet.png", (0.005, 0.04, 0.35, 0.92)),
    # 4-6. muse-tim-chibi-sheet.jpg (1254x1254) - bottom row large chibis
    ("meme-crop-muse-working.png", "assets/images/muse-tim-chibi-sheet.jpg", (0.268, 0.652, 0.515, 0.895)),
    ("meme-crop-muse-cuddle.png", "assets/images/muse-tim-chibi-sheet.jpg", (0.512, 0.652, 0.742, 0.895)),
    ("meme-crop-muse-goodnight.png", "assets/images/muse-tim-chibi-sheet.jpg", (0.738, 0.652, 0.995, 0.895)),
    # 7-13. Cirnumia campus comics (150610932 & 150771888)
    ("meme-crop-deepseek-rice-champion.png", "assets/images/pixiv-150610932-p00.jpg", (0.02, 0.685, 0.98, 0.995)),
    ("meme-crop-bigthree-shocked.png", "assets/images/pixiv-150610932-p02.jpg", (0.0, 0.44, 0.98, 0.995)),
    ("meme-crop-deepseek-soul-out.png", "assets/images/pixiv-150610932-p05.jpg", (0.02, 0.665, 0.98, 0.995)),
    ("meme-crop-claude-gpt-glare.png", "assets/images/pixiv-150610932-p08.jpg", (0.02, 0.0, 0.98, 0.45)),
    ("meme-crop-grok-gemini-desk.png", "assets/images/pixiv-150610932-p08.jpg", (0.02, 0.46, 0.98, 0.78)),
    ("meme-crop-deepseek-robbery.png", "assets/images/pixiv-150771888-p08.jpg", (0.0, 0.585, 1.0, 1.0)),
    ("meme-crop-gemini-wine.png", "assets/images/pixiv-150771888-p05.jpg", (0.04, 0.395, 0.96, 0.94)),
    # 14-17. Cirnumia 正宗国产JK (152253590)
    ("meme-crop-deepseek-usb-wink.png", "assets/images/pixiv-152253590-p00.jpg", (0.02, 0.02, 0.98, 0.68)),
    ("meme-crop-deepseek-snack-hide.png", "assets/images/pixiv-152253590-p03.jpg", (0.14, 0.02, 0.88, 0.98)),
    ("meme-crop-glm-deepseek-inspect.png", "assets/images/pixiv-152253590-p05.jpg", (0.0, 0.02, 1.0, 0.98)),
    ("meme-crop-deepseek-pot-run.png", "assets/images/pixiv-152253590-p07.jpg", (0.02, 0.02, 0.62, 0.98)),
    # 18-20. API For You #1 (151261324)
    ("meme-crop-deepseek-exhausted.png", "assets/images/pixiv-151261324-p02.png", (0.03, 0.415, 0.97, 0.70)),
    ("meme-crop-claude-thinking.png", "assets/images/pixiv-151261324-p05.png", (0.04, 0.01, 0.96, 0.285)),
    ("meme-crop-deepseek-laughing.png", "assets/images/pixiv-151261324-p30.png", (0.02, 0.34, 0.585, 0.625)),
]


def crop_to_square_or_compact(im: Image.Image, box: tuple[float, float, float, float]) -> Image.Image:
    w, h = im.size
    x1 = max(0, int(round(box[0] * w)))
    y1 = max(0, int(round(box[1] * h)))
    x2 = min(w, int(round(box[2] * w)))
    y2 = min(h, int(round(box[3] * h)))
    cropped = im.crop((x1, y1, x2, y2))

    # If nearly square (within 1.35 aspect ratio), pad/fit to 1:1 square only if white-bg chibi;
    # otherwise keep tight natural crop as long as both sides >= 320px.
    cw, ch = cropped.size
    if cw < 320 or ch < 320:
        scale = max(320 / cw, 320 / ch)
        cropped = cropped.resize((int(round(cw * scale)), int(round(ch * scale))), Image.Resampling.LANCZOS)
    return cropped


def main() -> None:
    results: list[tuple[str, Path, tuple[int, int]]] = []
    for out_name, src_rel, box in CROPS:
        src_path = ROOT / src_rel
        if not src_path.exists():
            print(f"[SKIP MISSING] {src_rel}")
            continue
        with Image.open(src_path) as im:
            im_rgb = im.convert("RGB")
            cropped = crop_to_square_or_compact(im_rgb, box)
            out_path = OUT_DIR / out_name
            cropped.save(out_path, format="PNG", optimize=True)
            results.append((out_name, out_path, cropped.size))
            print(f"[OK] {out_name}: {cropped.size[0]}x{cropped.size[1]} <- {src_rel}")

    # Build visual verification contact sheet
    if not results:
        print("No local source sheets found.")
        return
    cols = 5
    cell_w, cell_h = 280, 280
    rows = (len(results) + cols - 1) // cols
    canvas = Image.new("RGB", (cols * cell_w, rows * (cell_h + 28)), (28, 28, 32))
    draw = ImageDraw.Draw(canvas)
    for idx, (name, path, size) in enumerate(results):
        with Image.open(path) as im:
            im.thumbnail((cell_w - 10, cell_h - 10), Image.Resampling.LANCZOS)
            r, c = divmod(idx, cols)
            x = c * cell_w + (cell_w - im.width) // 2
            y = r * (cell_h + 28) + 24 + (cell_h - im.height) // 2
            canvas.paste(im, (x, y))
            label = f"{idx + 1}. {name.replace('meme-crop-', '').replace('.png', '')} ({size[0]}x{size[1]})"
            draw.text((c * cell_w + 6, r * (cell_h + 28) + 5), label[:40], fill=(255, 245, 170))
    SCRATCH_SHEET.parent.mkdir(parents=True, exist_ok=True)
    canvas.save(SCRATCH_SHEET, quality=90)
    print(f"[SHEET] {SCRATCH_SHEET} ({len(results)} crops)")


if __name__ == "__main__":
    main()
