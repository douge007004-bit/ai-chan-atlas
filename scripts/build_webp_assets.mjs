import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const defaultRoot = path.resolve(__dirname, "..");

const FULL_MAX_SIDE = 2048;
const FULL_QUALITY = 85;
const CUTOUT_ALPHA_QUALITY = 100;
const IMAGE_ALPHA_QUALITY = 95;
const THUMB_MAX_SIDE = 600;
const THUMB_QUALITY = 78;
const THUMB_ALPHA_QUALITY = 95;
const WEBP_EFFORT = 6; // libwebp method = 6

export const IMAGE_EXT_RE = /\.(png|jpe?g|webp|gif|bmp)$/i;

function toPosix(p) {
  return p.split(path.sep).join("/");
}

export function walkImageFiles(dir) {
  const out = [];
  function walk(cur) {
    if (!fs.existsSync(cur)) return;
    for (const entry of fs.readdirSync(cur, { withFileTypes: true })) {
      const full = path.join(cur, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile() && IMAGE_EXT_RE.test(entry.name)) out.push(full);
    }
  }
  walk(dir);
  return out.sort((a, b) => a.localeCompare(b));
}

function removeEmptyDirs(dir, stopAt) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      removeEmptyDirs(path.join(dir, entry.name), stopAt);
    }
  }
  if (path.resolve(dir) !== path.resolve(stopAt) && fs.readdirSync(dir).length === 0) {
    fs.rmdirSync(dir);
  }
}

export function cleanupOrphanWebpFiles(outRoot, expectedOutAbsList) {
  const expectedRel = new Set(
    expectedOutAbsList.map(abs => toPosix(path.relative(outRoot, abs)))
  );
  const removed = [];
  for (const sub of ["images", "thumbs", "cutouts"]) {
    const subRoot = path.join(outRoot, sub);
    if (!fs.existsSync(subRoot)) continue;
    for (const fileAbs of walkImageFiles(subRoot)) {
      const rel = toPosix(path.relative(outRoot, fileAbs));
      if (!expectedRel.has(rel)) {
        fs.unlinkSync(fileAbs);
        removed.push(rel);
      }
    }
    removeEmptyDirs(subRoot, subRoot);
  }
  return removed.sort((a, b) => a.localeCompare(b));
}

async function convertOne(job, force) {
  const { srcAbs, outAbs, maxSide, quality, alphaQuality, requireAlpha } = job;
  fs.mkdirSync(path.dirname(outAbs), { recursive: true });

  const srcStat = fs.statSync(srcAbs);
  if (!force && fs.existsSync(outAbs)) {
    const outStat = fs.statSync(outAbs);
    if (outStat.size >= 128 && outStat.mtimeMs >= srcStat.mtimeMs) {
      return {
        skipped: true,
        srcBytes: srcStat.size,
        outBytes: outStat.size,
        animated: false,
        alphaOk: true
      };
    }
  }

  const meta = await sharp(srcAbs, { animated: true, limitInputPixels: false }).metadata();
  const isAnimated = (meta.pages || 1) > 1;
  const hasAlpha = Boolean(meta.hasAlpha);

  if (isAnimated) {
    const frameW = meta.width || maxSide;
    const frameH = meta.pageHeight || meta.height || maxSide;
    const scale = Math.min(1, maxSide / Math.max(frameW, frameH));
    let pipeline = sharp(srcAbs, { animated: true, pages: -1, limitInputPixels: false });
    if (scale < 1) {
      const targetW = Math.max(1, Math.round(frameW * scale));
      pipeline = pipeline.resize({ width: targetW, withoutEnlargement: true });
    }
    await pipeline
      .webp({
        quality,
        alphaQuality: hasAlpha ? alphaQuality : quality,
        effort: WEBP_EFFORT,
        loop: meta.loop ?? 0,
        delay: meta.delay
      })
      .toFile(outAbs);
  } else {
    await sharp(srcAbs, { limitInputPixels: false })
      .rotate()
      .resize({
        width: maxSide,
        height: maxSide,
        fit: "inside",
        withoutEnlargement: true
      })
      .webp({
        quality,
        alphaQuality: hasAlpha ? alphaQuality : quality,
        effort: WEBP_EFFORT
      })
      .toFile(outAbs);
  }

  const outStat = fs.statSync(outAbs);
  let alphaOk = true;
  if (requireAlpha) {
    const outMeta = await sharp(outAbs).metadata();
    alphaOk = Boolean(outMeta.hasAlpha);
    if (!alphaOk) {
      throw new Error(`Alpha channel lost on ${outAbs}`);
    }
  }
  return { skipped: false, srcBytes: srcStat.size, outBytes: outStat.size, animated: isAnimated, alphaOk };
}

async function runPool(jobs, label, { concurrency, force, log }) {
  let cursor = 0;
  let done = 0;
  let converted = 0;
  let skipped = 0;
  let animated = 0;
  let srcBytes = 0;
  let outBytes = 0;
  const total = jobs.length;
  const started = Date.now();

  async function worker() {
    while (true) {
      const idx = cursor++;
      if (idx >= total) return;
      const res = await convertOne(jobs[idx], force);
      done++;
      if (res.skipped) skipped++;
      else converted++;
      if (res.animated) animated++;
      srcBytes += res.srcBytes;
      outBytes += res.outBytes;
      if (log && (converted > 0 && (done % 100 === 0 || done === total))) {
        const sec = ((Date.now() - started) / 1000).toFixed(1);
        log(`[${label}] ${done}/${total} (新转换 ${converted}, 跳过 ${skipped}, ${(outBytes / 1048576).toFixed(2)} MB, ${sec}s)`);
      }
    }
  }

  await Promise.all(Array.from({ length: concurrency }, () => worker()));
  return { total, converted, skipped, animated, srcBytes, outBytes };
}

export async function buildWebpAssets(options = {}) {
  sharp.cache(false);
  const srcRoot = path.resolve(options.srcRoot || defaultRoot);
  const outRoot = path.resolve(options.outRoot || path.join(srcRoot, ".atlas-publish", "repo", "assets_webp"));
  const concurrency = Math.max(2, Math.min(6, Number(options.concurrency) || 4));
  const force = Boolean(options.force);
  const cleanOrphans = options.cleanOrphans !== false;
  const log = options.log === undefined ? console.log : options.log;

  const imagesDir = path.join(srcRoot, "assets", "images");
  const cutoutsDir = path.join(srcRoot, "assets", "cutouts");
  const rawImages = walkImageFiles(imagesDir);
  const rawCutouts = walkImageFiles(cutoutsDir);

  const cutoutByStem = new Map();
  for (const abs of rawCutouts) {
    const stem = path.parse(abs).name;
    cutoutByStem.set(stem.toLowerCase(), abs);
  }

  const seenImageTargets = new Set();
  const seenThumbTargets = new Set();
  const imageJobs = [];
  const cutoutJobs = [];
  const thumbJobs = [];

  for (const abs of rawImages) {
    const relFromImages = toPosix(path.relative(imagesDir, abs));
    const parsed = path.posix.parse(relFromImages);
    const webpRel = parsed.dir ? `${parsed.dir}/${parsed.name}.webp` : `${parsed.name}.webp`;
    if (seenImageTargets.has(webpRel.toLowerCase())) {
      throw new Error(`发现同名图片冲突（仅扩展名不同）：assets/images/${relFromImages}`);
    }
    seenImageTargets.add(webpRel.toLowerCase());
    imageJobs.push({
      srcAbs: abs,
      outAbs: path.join(outRoot, "images", webpRel.replace(/\//g, path.sep)),
      maxSide: FULL_MAX_SIDE,
      quality: FULL_QUALITY,
      alphaQuality: IMAGE_ALPHA_QUALITY,
      requireAlpha: false
    });

    const thumbKey = parsed.name.toLowerCase();
    if (!seenThumbTargets.has(thumbKey)) {
      seenThumbTargets.add(thumbKey);
      const matchingCutout = cutoutByStem.get(thumbKey);
      thumbJobs.push({
        srcAbs: matchingCutout || abs,
        outAbs: path.join(outRoot, "thumbs", `${parsed.name}.webp`),
        maxSide: THUMB_MAX_SIDE,
        quality: THUMB_QUALITY,
        alphaQuality: THUMB_ALPHA_QUALITY,
        requireAlpha: Boolean(matchingCutout)
      });
    }
  }

  for (const abs of rawCutouts) {
    const parsed = path.parse(abs);
    cutoutJobs.push({
      srcAbs: abs,
      outAbs: path.join(outRoot, "cutouts", `${parsed.name}.webp`),
      maxSide: FULL_MAX_SIDE,
      quality: FULL_QUALITY,
      alphaQuality: CUTOUT_ALPHA_QUALITY,
      requireAlpha: true
    });
    const thumbKey = parsed.name.toLowerCase();
    if (!seenThumbTargets.has(thumbKey)) {
      seenThumbTargets.add(thumbKey);
      thumbJobs.push({
        srcAbs: abs,
        outAbs: path.join(outRoot, "thumbs", `${parsed.name}.webp`),
        maxSide: THUMB_MAX_SIDE,
        quality: THUMB_QUALITY,
        alphaQuality: THUMB_ALPHA_QUALITY,
        requireAlpha: true
      });
    }
  }

  const rCutouts = await runPool(cutoutJobs, "cutouts", { concurrency, force, log });
  const rThumbs = await runPool(thumbJobs, "thumbs", { concurrency, force, log });
  const rImages = await runPool(imageJobs, "images", { concurrency, force, log });

  const expectedOutputs = [
    ...cutoutJobs.map(j => j.outAbs),
    ...thumbJobs.map(j => j.outAbs),
    ...imageJobs.map(j => j.outAbs)
  ];
  const removedOrphans = cleanOrphans ? cleanupOrphanWebpFiles(outRoot, expectedOutputs) : [];
  if (log && removedOrphans.length > 0) {
    log(`[cleanup] 已清理 ${removedOrphans.length} 个历史孤儿 WebP 文件`);
  }

  const totalOutBytes = rCutouts.outBytes + rThumbs.outBytes + rImages.outBytes;
  const totalSrcBytes = rCutouts.srcBytes + rImages.srcBytes;
  const totalFiles = rCutouts.total + rThumbs.total + rImages.total;
  const totalConverted = rCutouts.converted + rThumbs.converted + rImages.converted;
  const totalSkipped = rCutouts.skipped + rThumbs.skipped + rImages.skipped;

  return {
    cutouts: rCutouts,
    thumbs: rThumbs,
    images: rImages,
    removedOrphans,
    totalFiles,
    totalConverted,
    totalSkipped,
    totalOutBytes,
    totalSrcBytes
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const getArg = (flag, fallback) => {
    const idx = args.indexOf(flag);
    return idx >= 0 && args[idx + 1] ? path.resolve(args[idx + 1]) : fallback;
  };
  const srcRoot = getArg("--src", defaultRoot);
  const outRoot = getArg("--out", path.join(defaultRoot, ".atlas-publish", "repo", "assets_webp"));
  const concurrency = Number(getArg("--concurrency", "4")) || 4;
  const force = args.includes("--force");

  console.log(`Source root: ${srcRoot}`);
  console.log(`Output root: ${outRoot}`);
  buildWebpAssets({ srcRoot, outRoot, concurrency, force })
    .then(res => {
      const mb = b => (b / 1048576).toFixed(2);
      console.log("=== SUMMARY ===");
      console.log(`cutouts: ${res.cutouts.total} files (converted ${res.cutouts.converted}, skipped ${res.cutouts.skipped}), ${mb(res.cutouts.outBytes)} MB`);
      console.log(`thumbs:  ${res.thumbs.total} files (converted ${res.thumbs.converted}, skipped ${res.thumbs.skipped}), ${mb(res.thumbs.outBytes)} MB`);
      console.log(`images:  ${res.images.total} files (converted ${res.images.converted}, skipped ${res.images.skipped}), ${mb(res.images.outBytes)} MB`);
      if (res.removedOrphans.length > 0) {
        console.log(`orphans: removed ${res.removedOrphans.length} stale WebP files`);
      }
      console.log(`TOTAL assets_webp: ${res.totalFiles} files, ${mb(res.totalOutBytes)} MB`);
    })
    .catch(err => {
      console.error("WebP build failed:", err);
      process.exitCode = 1;
    });
}
