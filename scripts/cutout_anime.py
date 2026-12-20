#!/usr/bin/env python3
"""
Hair-strand-grade cutout pipeline for AI Girls Atlas.
Strict scope:
  - Excludes ALL 3-view turnarounds (sheet / turnaround / 三视图).
  - Excludes ALL wallpapers, scenic backgrounds, groups/celebrations, official avatars,
    tinted/gradient/snow/patterned backgrounds.
  - Preserves native 32-bit transparent solo portraits without AI degradation.
  - Cuts pure-white-background solo portraits using rembg (birefnet-general)
    + pymatting Alpha Matting & foreground color decontamination (no destructive erosion)
    + targeted micro white hair-gap island cleanup (strictly protecting skin/eyes/white clothes).
"""

from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
from io import BytesIO
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = Path(__file__).resolve().parent.parent
IMAGES_DIR = ROOT / "assets" / "images"
CUTOUTS_DIR = ROOT / "assets" / "cutouts"
MANUAL_DIR = ROOT / "assets" / "cutouts-manual"
DATA_JSON = ROOT / "data" / "characters.json"
DATA_JS = ROOT / "data" / "characters.js"
CUTOUTS_JSON = ROOT / "data" / "cutouts.json"
QA_REPORT_JSON = ROOT / "data" / "cutout_qa.json"
CHECK_HTML = ROOT / "cutout-check.html"

# Explicit exclusions: wallpapers, scenes, groups, avatars, tinted/themed backgrounds
SKIP_FILES = {
    "deepseek-wallpaper.png",
    "deepseek-winter.png",
    "gpt-wallpaper.png",
    "gpt-astra.png",
    "claude-wallpaper.png",
    "kimi-wallpaper.png",
    "glm-wallpaper.png",
    "glm-popcorn.png",
    "qwen-wallpaper.png",
    "seed-wallpaper.png",
    "seed-batch2.jpg",
    "grok-wallpaper.png",
    "ernie-wallpaper.png",
    "rwkv-portrait.png",
    "gemini-family.png",
    "gemini-ch4.png",
    "vera-agent.png",
    "mistral-group.png",
    "generative-group.png",
    "opencode-group.png",
    "infra-group.png",
    "doubao-fullbody.jpg",
    "doubao-avatar.png",
    "linux-portrait.jpg",
    "unisound-portrait.png",
    "cp-claude-deepseek-chibi.png",
}

SKIP_NAME_TOKENS = ("sheet", "turnaround", "wallpaper", "group", "family", "ch4", "avatar")
SKIP_LABEL_KEYWORDS = ("三视图", "壁纸", "贺图", "群像", "双人", "爆米花", "首发", "官方头像")

BORDER_TRANSPARENT_MIN = 0.60
OPAQUE_SUBJECT_MIN = 0.04
OPAQUE_SUBJECT_MAX = 0.92


def read_json_clean(path: Path) -> Any:
    raw = path.read_text(encoding="utf-8")
    if raw.startswith("\ufeff"):
        raw = raw[1:]
    return json.loads(raw)


def measure_alpha_metrics(rgba: Image.Image) -> dict[str, float]:
    arr = np.asarray(rgba.convert("RGBA"), dtype=np.uint8)
    alpha = arr[:, :, 3]
    h, w = alpha.shape
    bw = max(1, min(2, h // 10, w // 10))

    border_mask = np.zeros((h, w), dtype=bool)
    border_mask[:bw, :] = True
    border_mask[-bw:, :] = True
    border_mask[:, :bw] = True
    border_mask[:, -bw:] = True

    border_alpha = alpha[border_mask]
    return {
        "border_transparent_ratio": float(np.mean(border_alpha < 15)),
        "opaque_subject_ratio": float(np.mean(alpha > 200)),
        "transparent_ratio": float(np.mean(alpha < 15)),
        "width": int(w),
        "height": int(h),
    }


def passes_qa(metrics: dict[str, float]) -> tuple[bool, list[str]]:
    reasons: list[str] = []
    if metrics["border_transparent_ratio"] < BORDER_TRANSPARENT_MIN:
        reasons.append(f"边框透明占比 {metrics['border_transparent_ratio']*100:.1f}% < 60.0%")
    if metrics["opaque_subject_ratio"] < OPAQUE_SUBJECT_MIN:
        reasons.append(f"不透明主体占比 {metrics['opaque_subject_ratio']*100:.1f}% < 4.0%")
    if metrics["opaque_subject_ratio"] > OPAQUE_SUBJECT_MAX:
        reasons.append(f"不透明主体占比 {metrics['opaque_subject_ratio']*100:.1f}% > 92.0%")
    return (len(reasons) == 0, reasons)


def should_skip_by_rule(filename: str, labels: list[str]) -> tuple[bool, str]:
    lower = filename.lower()
    if filename in SKIP_FILES:
        return True, "skip_list"
    for tok in SKIP_NAME_TOKENS:
        if tok in lower:
            return True, f"name:{tok}"
    for lbl in labels:
        for kw in SKIP_LABEL_KEYWORDS:
            if kw in lbl:
                return True, f"label:{kw}"
    return False, ""


def inspect_white_background(rgba: Image.Image) -> tuple[bool, float, float]:
    """
    Automatic background detector:
    Returns (is_pure_white_bg, white_ratio, white_pixel_std).
    Requires >= 85% of outer 2px border to be near-pure-white with very low color variance.
    """
    arr = np.asarray(rgba.convert("RGBA"), dtype=np.uint8)
    h, w = arr.shape[:2]
    bmask = np.zeros((h, w), dtype=bool)
    bmask[:2, :] = True
    bmask[-2:, :] = True
    bmask[:, :2] = True
    bmask[:, -2:] = True

    bpx = arr[bmask]
    rgb = bpx[:, :3].astype(np.float32)
    alpha = bpx[:, 3]
    is_white = (rgb.min(axis=1) >= 236.0) & ((rgb.max(axis=1) - rgb.min(axis=1)) <= 15.0) & (alpha >= 200)
    white_ratio = float(np.mean(is_white))
    if not np.any(is_white):
        return False, white_ratio, 99.0
    white_std = float(np.std(rgb[is_white]))
    return (white_ratio >= 0.85 and white_std <= 8.0), white_ratio, white_std


def clean_hair_white_islands(
    rgb_u8: np.ndarray, alpha_f: np.ndarray, strong: bool = False
) -> tuple[np.ndarray, int]:
    """
    Detect & softly clear trapped pure-white background islands enclosed by
    dark or colorful hair/garment contours, strictly avoiding eyes/skin and white clothing.
    When strong=True, expands area ceiling to 1.5% of image area to clear medium
    enclosed background pockets (e.g. arm/tail/hair loops).
    """
    h, w = alpha_f.shape
    r = rgb_u8[:, :, 0].astype(np.float32)
    g = rgb_u8[:, :, 1].astype(np.float32)
    b = rgb_u8[:, :, 2].astype(np.float32)

    cmax = np.maximum(np.maximum(r, g), b)
    cmin = np.minimum(np.minimum(r, g), b)
    chroma = cmax - cmin
    sat = np.where(cmax > 1.0, chroma / np.maximum(cmax, 1.0), 0.0)
    luma = 0.299 * r + 0.587 * g + 0.114 * b

    min_white = 232.0 if strong else 238.0
    max_chroma = 18.0 if strong else 14.0
    white_cand = (cmin >= min_white) & (chroma <= max_chroma) & (alpha_f > 0.15)
    if not np.any(white_cand):
        return alpha_f, 0

    labeled, num_features = ndimage.label(white_cand)
    if num_features == 0:
        return alpha_f, 0

    max_island_area = int(0.015 * h * w) if strong else min(1800, max(400, int(0.0008 * h * w)))
    counts = np.bincount(labeled.ravel())
    slices = ndimage.find_objects(labeled)

    # Precompute pixel class maps for fast ring inspection
    skin_mask = (
        (r > 195.0) & (g > 145.0) & (b > 120.0)
        & (r > g) & (g >= b - 10.0) & ((r - b) > 16.0)
    )
    white_cloth_mask = (cmin >= 210.0) & (chroma <= 22.0)
    hair_colored_or_dark = ((luma < 155.0) | (sat > 0.20)) & (~skin_mask) & (~white_cloth_mask)

    outer_bg = alpha_f < 0.10
    near_silhouette = ndimage.binary_dilation(outer_bg, iterations=22 if strong else 14)

    clear_mask = np.zeros((h, w), dtype=bool)
    cleaned_count = 0

    ring_iters = 3 if strong else 2
    for label_id in range(1, num_features + 1):
        area = int(counts[label_id])
        if area < 4 or area > max_island_area:
            continue
        sl = slices[label_id - 1]
        if sl is None:
            continue
        pad = ring_iters + 2
        y0 = max(0, sl[0].start - pad)
        y1 = min(h, sl[0].stop + pad)
        x0 = max(0, sl[1].start - pad)
        x1 = min(w, sl[1].stop + pad)

        sub_island = labeled[y0:y1, x0:x1] == label_id
        ring = ndimage.binary_dilation(sub_island, iterations=ring_iters) & (~sub_island)
        ring_fg = ring & (alpha_f[y0:y1, x0:x1] > 0.35)
        ring_total = int(np.sum(ring_fg))
        if ring_total < 6:
            continue

        skin_ratio = float(np.sum(skin_mask[y0:y1, x0:x1] & ring_fg)) / ring_total
        if skin_ratio > (0.12 if strong else 0.10):
            # Near face/skin/eyes — never touch
            continue

        white_ratio = float(np.sum(white_cloth_mask[y0:y1, x0:x1] & ring_fg)) / ring_total
        if white_ratio > (0.32 if strong else 0.28):
            # Part of white clothing, white apron, white socks, or white hair body — never touch
            continue

        hair_ratio = float(np.sum(hair_colored_or_dark[y0:y1, x0:x1] & ring_fg)) / ring_total
        touches_sil = bool(np.any(near_silhouette[y0:y1, x0:x1] & sub_island))

        if strong:
            if (hair_ratio >= 0.58 and touches_sil) or (hair_ratio >= 0.68 and area >= 8):
                clear_mask[y0:y1, x0:x1] |= sub_island
                cleaned_count += 1
        else:
            if (hair_ratio >= 0.62 and touches_sil) or (hair_ratio >= 0.78 and area >= 10):
                clear_mask[y0:y1, x0:x1] |= sub_island
                cleaned_count += 1

    if cleaned_count == 0:
        return alpha_f, 0

    out_alpha = alpha_f.copy()
    soft_clear = ndimage.gaussian_filter(clear_mask.astype(np.float32), sigma=0.9 if strong else 0.75)
    out_alpha = np.where(clear_mask, 0.0, out_alpha * np.clip(1.0 - soft_clear * 0.85, 0.0, 1.0))
    return out_alpha, cleaned_count


def refine_with_pymatting(rgb_u8: np.ndarray, alpha_f: np.ndarray) -> Image.Image:
    """
    Hair-strand-preserving Alpha Matting + Multi-Level Foreground Color Estimation
    using pymatting (no foreground erosion!).
    """
    from pymatting import estimate_alpha_cf, estimate_foreground_ml

    img_f = rgb_u8.astype(np.float64) / 255.0
    a = np.clip(alpha_f.astype(np.float64), 0.0, 1.0)

    # Build a narrow, non-erosive trimap around the soft transition zone
    fg_sure = a >= 0.96
    bg_sure = a <= 0.04
    soft_band = (~fg_sure) & (~bg_sure)
    unknown = ndimage.binary_dilation(soft_band, iterations=1)

    # Apply Closed-Form Alpha Matting on the narrow transition band when size is tractable
    unknown_count = int(np.sum(unknown))
    if 100 <= unknown_count <= 220_000:
        trimap = np.where(unknown, 0.5, np.where(a >= 0.5, 1.0, 0.0))
        try:
            cf_alpha = estimate_alpha_cf(img_f, trimap, laplacian_kwargs={"epsilon": 1e-6})
            # Blend closed-form matting with birefnet semantic alpha inside unknown band
            # to get crisp hair-strand alpha without losing semantic boundaries
            a = np.where(unknown, np.clip(0.65 * cf_alpha + 0.35 * a, 0.0, 1.0), a)
        except Exception as exc:
            print(f"    [WARN] estimate_alpha_cf fallback ({exc})", flush=True)

    # Suppress tiny residual background dust
    a[a < (8.0 / 255.0)] = 0.0
    a[a > (248.0 / 255.0)] = 1.0

    # Multi-Level Foreground Color Decontamination (strips white halo from hair strands!)
    fg_f = estimate_foreground_ml(img_f, a)
    fg_u8 = np.clip(np.rint(fg_f * 255.0), 0, 255).astype(np.uint8)
    a_u8 = np.clip(np.rint(a * 255.0), 0, 255).astype(np.uint8)
    fg_u8[a_u8 == 0] = 0

    rgba = np.dstack([fg_u8, a_u8])
    return Image.fromarray(rgba, mode="RGBA")


def generate_check_html(records: list[dict[str, Any]], failed: list[dict[str, Any]], skipped: list[dict[str, Any]]) -> None:
    counts = {
        "total": len(records),
        "birefnet": sum(1 for r in records if r["method"].startswith("birefnet")),
        "native": sum(1 for r in records if r["method"] == "native-rgba"),
        "manual": sum(1 for r in records if r["method"] == "manual"),
        "failed": len(failed),
        "skipped": len(skipped),
    }

    data_payload = json.dumps(
        {"records": records, "failed": failed, "skipped": skipped, "counts": counts},
        ensure_ascii=False,
    )

    # Embed the report for offline use and keep the same workbench on clean builds.
    template = Path(__file__).with_name("cutout-check.template.html").read_text(encoding="utf-8")
    marker = "/*__QA_PAYLOAD__*/{}"
    if template.count(marker) != 1:
        raise ValueError("Missing or duplicate QA_DATA marker in cutout-check.template.html")
    html = template.replace(marker, data_payload.replace("<", r"\u003c"))
    CHECK_HTML.write_text(html, encoding="utf-8")


def main() -> int:
    parser = argparse.ArgumentParser(description="Hair-strand-grade cutout & strict scope pipeline")
    parser.add_argument("--only", nargs="+", help="Only re-process specific filename stems")
    parser.add_argument("--model", default="birefnet-general", help="rembg model name (default: birefnet-general, or birefnet-massive)")
    parser.add_argument("--strong-islands", action="store_true", help="Enable stronger enclosed white-hole cleaning (up to 1.5%% area)")
    args = parser.parse_args()

    from rembg.sessions import sessions_names
    active_model = args.model
    if active_model not in sessions_names:
        if active_model == "birefnet-massive" and "birefnet-general" in sessions_names:
            print("[WARN] birefnet-massive unavailable, falling back to birefnet-general", flush=True)
            active_model = "birefnet-general"
        else:
            print(f"[ERROR] rembg model '{active_model}' is not supported. Upgrade rembg first.", file=sys.stderr)
            return 2

    CUTOUTS_DIR.mkdir(parents=True, exist_ok=True)
    MANUAL_DIR.mkdir(parents=True, exist_ok=True)

    data = read_json_clean(DATA_JSON)

    file_to_meta: dict[str, dict[str, Any]] = {}
    for ch in data.get("characters", []):
        for v in ch.get("variants", []):
            rel = v.get("file", "")
            if not rel or rel.startswith("omitted-"):
                continue
            fname = Path(rel).name
            if fname not in file_to_meta:
                file_to_meta[fname] = {"rel": rel, "character": ch["name"], "labels": []}
            file_to_meta[fname]["labels"].append(v.get("label", ""))

    rembg_session = None

    def get_session():
        nonlocal rembg_session
        if rembg_session is None:
            from rembg import new_session
            print(f"[INIT] Loading rembg session: {active_model} (CPUExecutionProvider)...", flush=True)
            rembg_session = new_session(active_model, providers=["CPUExecutionProvider"])
        return rembg_session

    only_stems = {Path(x).stem for x in args.only} if args.only else None

    cutouts_map: dict[str, str] = {}
    qa_records: list[dict[str, Any]] = []
    qa_failed: list[dict[str, Any]] = []
    skipped_list: list[dict[str, Any]] = []

    prev_qa_by_file: dict[str, dict[str, Any]] = {}
    prev_skipped_by_file: dict[str, dict[str, Any]] = {}
    if only_stems and QA_REPORT_JSON.exists():
        prev_qa = read_json_clean(QA_REPORT_JSON)
        for r in prev_qa.get("records", []):
            prev_qa_by_file[r["file"]] = r
        for s in prev_qa.get("skipped", []):
            prev_skipped_by_file[s["file"]] = s

    total_files = len(file_to_meta)
    print(f"[START] Strict solo cutout pipeline ({total_files} assets, model={args.model})", flush=True)

    for idx, (fname, info) in enumerate(sorted(file_to_meta.items()), start=1):
        src_path = ROOT / info["rel"].replace("/", os.sep)
        stem = src_path.stem
        out_path = CUTOUTS_DIR / f"{stem}.png"
        out_rel = f"assets/cutouts/{stem}.png"
        manual_path = MANUAL_DIR / f"{stem}.png"
        label_str = " / ".join(dict.fromkeys(info["labels"]))

        if not src_path.exists():
            print(f"[{idx}/{total_files}] MISSING: {fname}", flush=True)
            continue

        if only_stems and stem not in only_stems:
            if fname in prev_qa_by_file and out_path.exists():
                cutouts_map[fname] = out_rel
                qa_records.append(prev_qa_by_file[fname])
            elif fname in prev_skipped_by_file:
                skipped_list.append(prev_skipped_by_file[fname])
            continue

        # 1) Manual override (never overwrite user's manual精修)
        if manual_path.exists():
            img = Image.open(manual_path).convert("RGBA")
            img.save(out_path, format="PNG")
            metrics = measure_alpha_metrics(img)
            ok, reasons = passes_qa(metrics)
            if ok:
                cutouts_map[fname] = out_rel
                qa_records.append({
                    "file": fname, "cutout": out_rel, "character": info["character"],
                    "label": label_str, "method": "manual", "cleaned_islands": 0, **metrics,
                })
                print(f"[{idx}/{total_files}] MANUAL OK: {fname}", flush=True)
            else:
                if out_path.exists():
                    out_path.unlink()
                qa_failed.append({"file": fname, "label": label_str, "reasons": reasons})
                print(f"[{idx}/{total_files}] MANUAL QA FAIL: {fname} -> {'; '.join(reasons)}", flush=True)
            continue

        # 2) Strict rule-based exclusion (turnarounds, wallpapers, scenes, groups, avatars, themed skins)
        skip, reason = should_skip_by_rule(fname, info["labels"])
        if skip:
            if out_path.exists():
                out_path.unlink()
            skipped_list.append({"file": fname, "character": info["character"], "label": label_str, "reason": reason})
            print(f"[{idx}/{total_files}] EXCLUDE ({reason}): {fname}", flush=True)
            continue

        # 3) Inspect image: preserve native transparent solo PNGs, or check pure-white border
        with Image.open(src_path) as raw_img:
            raw_has_alpha = raw_img.mode in ("RGBA", "LA") or ("transparency" in raw_img.info)
            if raw_has_alpha:
                native_rgba = raw_img.convert("RGBA")
                native_metrics = measure_alpha_metrics(native_rgba)
                native_ok, _ = passes_qa(native_metrics)
                if native_ok:
                    native_rgba.save(out_path, format="PNG")
                    cutouts_map[fname] = out_rel
                    qa_records.append({
                        "file": fname, "cutout": out_rel, "character": info["character"],
                        "label": label_str, "method": "native-rgba", "cleaned_islands": 0, **native_metrics,
                    })
                    print(
                        f"[{idx}/{total_files}] NATIVE RGBA OK: {fname} "
                        f"(trans={native_metrics['transparent_ratio']*100:.1f}%)",
                        flush=True,
                    )
                    continue

            src_rgba = raw_img.convert("RGBA")

        # Automatic pure-white background gate
        is_white_bg, w_ratio, w_std = inspect_white_background(src_rgba)
        if not is_white_bg:
            if out_path.exists():
                out_path.unlink()
            reason_txt = f"non_white_bg(w={w_ratio:.2f},std={w_std:.1f})"
            skipped_list.append({"file": fname, "character": info["character"], "label": label_str, "reason": reason_txt})
            print(f"[{idx}/{total_files}] EXCLUDE ({reason_txt}): {fname}", flush=True)
            continue

        # 4) Run birefnet-general + micro white hair-gap island cleanup + pymatting matting & color decontamination
        from rembg import remove
        session = get_session()
        mask_img = remove(src_rgba, session=session, only_mask=True)
        if not isinstance(mask_img, Image.Image):
            mask_img = Image.open(BytesIO(mask_img))
        alpha_raw = np.asarray(mask_img.convert("L"), dtype=np.float32) / 255.0
        rgb_u8 = np.asarray(src_rgba.convert("RGB"), dtype=np.uint8)

        alpha_clean, islands_cleaned = clean_hair_white_islands(rgb_u8, alpha_raw, strong=args.strong_islands)
        cut_rgba = refine_with_pymatting(rgb_u8, alpha_clean)

        metrics = measure_alpha_metrics(cut_rgba)
        ok, reasons = passes_qa(metrics)

        if ok:
            cut_rgba.save(out_path, format="PNG")
            cutouts_map[fname] = out_rel
            qa_records.append({
                "file": fname, "cutout": out_rel, "character": info["character"],
                "label": label_str, "method": f"{active_model}+pymatting",
                "cleaned_islands": islands_cleaned, **metrics,
            })
            print(
                f"[{idx}/{total_files}] BIREFNET+PYMATTING OK: {fname} "
                f"(trans={metrics['transparent_ratio']*100:.1f}%, border={metrics['border_transparent_ratio']*100:.1f}%, "
                f"subj={metrics['opaque_subject_ratio']*100:.1f}%, islands=-{islands_cleaned})",
                flush=True,
            )
        else:
            if out_path.exists():
                out_path.unlink()
            qa_failed.append({"file": fname, "label": label_str, "reasons": reasons})
            print(f"[{idx}/{total_files}] QA GATE REJECTED: {fname} -> {'; '.join(reasons)}", flush=True)

    # Clean up ALL obsolete cutouts in assets/cutouts/
    valid_cutout_names = {Path(v).name for v in cutouts_map.values()}
    removed_old = 0
    for existing in CUTOUTS_DIR.glob("*.png"):
        if existing.name not in valid_cutout_names:
            existing.unlink()
            removed_old += 1
    if removed_old:
        print(f"[CLEANUP] Deleted {removed_old} excluded/obsolete cutout PNGs from assets/cutouts/", flush=True)

    CUTOUTS_JSON.write_text(json.dumps(cutouts_map, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    QA_REPORT_JSON.write_text(
        json.dumps({"records": qa_records, "failed": qa_failed, "skipped": skipped_list}, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )

    # Update character variants: attach ONLY valid cutoutFile, remove otherwise
    for ch in data.get("characters", []):
        for v in ch.get("variants", []):
            fname = Path(v.get("file", "")).name
            if fname in cutouts_map:
                v["cutoutFile"] = cutouts_map[fname]
            else:
                v.pop("cutoutFile", None)

    # Update couples: ensure ZERO broken cutout references
    for cp in data.get("couples", []):
        fixed_imgs = []
        for img_rel in cp.get("images", []):
            img_abs = ROOT / img_rel.replace("/", os.sep)
            if img_abs.exists():
                fixed_imgs.append(img_rel)
            elif img_rel.startswith("assets/cutouts/"):
                stem = Path(img_rel).stem
                if stem == "deepseek-winter" and (CUTOUTS_DIR / "deepseek-portrait-1.png").exists():
                    fixed_imgs.append("assets/cutouts/deepseek-portrait-1.png")
                    print(f"[CP FIX] {cp['id']}: replaced excluded deepseek-winter cutout with deepseek-portrait-1.png", flush=True)
                    continue
                fallback = None
                for ext in (".png", ".jpg", ".jpeg"):
                    cand = IMAGES_DIR / f"{stem}{ext}"
                    if cand.exists():
                        fallback = f"assets/images/{stem}{ext}"
                        break
                print(f"[CP FIX] {cp['id']}: {img_rel} -> {fallback}", flush=True)
                fixed_imgs.append(fallback or img_rel)
            else:
                fixed_imgs.append(img_rel)
        cp["images"] = fixed_imgs

    serialized = json.dumps(data, ensure_ascii=False, indent=2) + "\n"
    DATA_JSON.write_text(serialized, encoding="utf-8")
    DATA_JS.write_text(f"window.ATLAS_DATA = {serialized.rstrip()};\n", encoding="utf-8")

    generate_check_html(qa_records, qa_failed, skipped_list)

    biref_cnt = sum(1 for r in qa_records if r["method"].startswith("birefnet"))
    native_cnt = sum(1 for r in qa_records if r["method"] == "native-rgba")
    manual_cnt = sum(1 for r in qa_records if r["method"] == "manual")
    print("\n================ HAIR-GRADE CUTOUT SUMMARY ================", flush=True)
    print(f"RETAINED  : {len(qa_records)} (birefnet+pymatting={biref_cnt}, native-rgba={native_cnt}, manual={manual_cnt})", flush=True)
    print(f"EXCLUDED  : {len(skipped_list)} (turnarounds / wallpapers / tinted / scenes / avatars)", flush=True)
    print(f"QA FAILED : {len(qa_failed)}", flush=True)
    if qa_failed:
        for item in qa_failed:
            print(f"  - {item['file']} ({item['label']}): {'; '.join(item['reasons'])}", flush=True)

    # Refresh WebP thumbnails: incremental in --only mode so untouched files stay unchanged!
    sync_script = ROOT / "scripts" / "sync_atlas.mjs"
    if sync_script.exists():
        cmd = ["node", str(sync_script)] if only_stems else ["node", str(sync_script), "--force"]
        print(f"\n[SYNC] Running {' '.join(cmd)} ...", flush=True)
        res = subprocess.run(cmd, cwd=str(ROOT), capture_output=True, text=True, encoding="utf-8")
        print(res.stdout.strip(), flush=True)
        if res.returncode != 0:
            print(res.stderr.strip(), file=sys.stderr, flush=True)
            return res.returncode

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
