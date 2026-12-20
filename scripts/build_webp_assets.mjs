import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const defaultRoot = path.resolve(__dirname, "..");

const args = process.argv.slice(2);
function getArg(flag, fallback) {
  const idx = args.indexOf(flag);
  return idx >= 0 && args[idx + 1] ? path.resolve(args[idx + 1]) : fallback;
}

const srcRoot = getArg("--src", defaultRoot);
const outRoot = getArg("--out", path.join(defaultRoot, ".atlas-publish", "repo", "assets_webp"));
const CONCURRENCY = Math.max(2, Math.min(6, Number(getArg("--concurrency", "4")) || 4));
const FORCE = args.includes("--force");

const FULL_MAX_SIDE = 2048;
const FULL_QUALITY = 85;
const CUTOUT_ALPHA_QUALITY = 100;
const IMAGE_ALPHA_QUALITY = 95;
const THUMB_MAX_SIDE = 600;
const THUMB_QUALITY = 78;
const THUMB_ALPHA_QUALITY = 95;
const WEBP_EFFORT = 6; // libwebp method = 6

const IMAGE_EXT_RE = /\.(png|jpe?g|webp|gif|bmp)$/i;

function toPosix(p) {
  return p.split(path.sep).join("/");
}

function walkFiles(dir) {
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

async function convertOne(job) {
  const { srcAbs, outAbs, maxSide, quality, alphaQuality, requireAlpha } = job;
  fs.mkdirSync(path.dirname(outAbs), { recursive: true });

  const srcStat = fs.statSync(srcAbs);
  if (!FORCE && fs.existsSync(outAbs)) {
    const outStat = fs.statSync(outAbs);
    if (outStat.size >= 128 && outStat.mtimeMs >= srcStat.mtimeMs) {
      return { skipped: true, srcBytes: srcStat.size, outBytes: outStat.size, animated: false, alphaOk: !requireAlpha || (await sharp(outAbs).metadata()).hasAlpha };
    }
  }

  const meta = await sharp(srcAbs, { animated: true, limitInputPixels: false }).metadata();
  const isAnimated = (meta.pages || 1) > 1;
  const hasAlpha = Boolean(meta.hasAlpha);

  let pipeline;
  if (isAnimated) {
    const frameW = meta.width || maxSide;
    const frameH = meta.pageHeight || meta.height || maxSide;
    const scale = Math.min(1, maxSide / Math.max(frameW, frameH));
    pipeline = sharp(srcAbs, { animated: true, pages: -1, limitInputPixels: false });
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
    pipeline = sharp(srcAbs, { limitInputPixels: false })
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
      });
    await pipeline.toFile(outAbs);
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

async function runPool(jobs, label) {
  let cursor = 0;
  let done = 0;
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
      const res = await convertOne(jobs[idx]);
      done++;
      if (res.skipped) skipped++;
      if (res.animated) animated++;
      srcBytes += res.srcBytes;
      outBytes += res.outBytes;
      if (done % 100 === 0 || done === total) {
        const sec = ((Date.now() - started) / 1000).toFixed(1);
        console.log(`[${label}] ${done}/${total} (${(outBytes / 1048576).toFixed(2)} MB, ${sec}s)`);
      }
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));
  return { total, skipped, animated, srcBytes, outBytes };
}

async function main() {
  const imagesDir = path.join(srcRoot, "assets", "images");
  const cutoutsDir = path.join(srcRoot, "assets", "cutouts");
  const rawImages = walkFiles(imagesDir);
  const rawCutouts = walkFiles(cutoutsDir);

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
      throw new Error(`Duplicate target WebP path in images: ${webpRel}`);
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
    if (seenThumbTargets.has(thumbKey)) {
      throw new Error(`Duplicate target thumbnail stem: ${parsed.name}`);
    }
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
  }

  console.log(`Source root: ${srcRoot}`);
  console.log(`Output root: ${outRoot}`);
  console.log(`Jobs: images=${imageJobs.length}, cutouts=${cutoutJobs.length}, thumbs=${thumbJobs.length}`);

  const rCutouts = await runPool(cutoutJobs, "cutouts");
  const rThumbs = await runPool(thumbJobs, "thumbs");
  const rImages = await runPool(imageJobs, "images");

  const totalOutBytes = rCutouts.outBytes + rThumbs.outBytes + rImages.outBytes;
  const totalSrcBytes = rCutouts.srcBytes + rImages.srcBytes;
  const mb = b => (b / 1048576).toFixed(2);

  console.log("=== SUMMARY ===");
  console.log(`cutouts: ${rCutouts.total} files, ${mb(rCutouts.srcBytes)} MB -> ${mb(rCutouts.outBytes)} MB (alpha verified)`);
  console.log(`thumbs:  ${rThumbs.total} files, ${mb(rThumbs.outBytes)} MB (cutout alpha verified)`);
  console.log(`images:  ${rImages.total} files, ${mb(rImages.srcBytes)} MB -> ${mb(rImages.outBytes)} MB (animated: ${rImages.animated})`);
  console.log(`TOTAL assets_webp: ${rCutouts.total + rThumbs.total + rImages.total} files, ${mb(totalOutBytes)} MB (from ${mb(totalSrcBytes)} MB originals+cutouts)`);
}

main().catch(err => {
  console.error("WebP build failed:", err);
  process.exitCode = 1;
});
