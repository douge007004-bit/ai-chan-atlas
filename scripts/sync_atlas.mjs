import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { buildOrLoadImageIndex } from "./ingest_inbox.mjs";
import { applyTaxonomy } from "./taxonomy_engine.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");

const jsonPath = path.join(root, "data", "characters.json");
const jsPath = path.join(root, "data", "characters.js");
const cutoutsJsonPath = path.join(root, "data", "cutouts.json");
const cutoutsDir = path.join(root, "assets", "cutouts");
const manualDir = path.join(root, "assets", "cutouts-manual");
const thumbsDir = path.join(root, "assets", "thumbs");

const MAX_SIDE = 640;
const WEBP_QUALITY = 80;
const WEBP_ALPHA_QUALITY = 95;
const FORCE_REBUILD = process.argv.includes("--force");

fs.mkdirSync(cutoutsDir, { recursive: true });
fs.mkdirSync(manualDir, { recursive: true });
fs.mkdirSync(thumbsDir, { recursive: true });

function readJsonClean(filePath) {
  return JSON.parse(fs.readFileSync(filePath, "utf8").replace(/^\uFEFF/, ""));
}

const data = readJsonClean(jsonPath);
const isIndex = value => /^omitted-\d{4,}$/.test(value);
const cutoutsMap = fs.existsSync(cutoutsJsonPath)
  ? readJsonClean(cutoutsJsonPath)
  : {};

const seenThumbs = new Map();
const forcedThumbSources = new Set();
const manualOverwritten = [];
const manualUnmatched = [];
const refreshedThumbs = [];
let generated = 0;
let skipped = 0;
let totalSrcBytes = 0;
let totalThumbBytes = 0;
let alphaVerified = 0;

function toPosix(p) {
  return p.split(path.sep).join("/");
}

function sortObjectKeys(obj) {
  return Object.fromEntries(
    Object.keys(obj)
      .sort((a, b) => a.localeCompare(b))
      .map((k) => [k, obj[k]])
  );
}

async function applyManualCutoutOverrides() {
  if (!fs.existsSync(manualDir)) {
    return false;
  }

  const stemToVariantFiles = new Map();
  for (const character of data.characters || []) {
    for (const variant of character.variants || []) {
      const fileBase = path.basename(variant.file || "");
      if (!fileBase || isIndex(fileBase)) continue;
      const stemKey = path.parse(fileBase).name.toLowerCase();
      if (!stemToVariantFiles.has(stemKey)) {
        stemToVariantFiles.set(stemKey, new Set());
      }
      stemToVariantFiles.get(stemKey).add(fileBase);
    }
  }
  for (const existingKey of Object.keys(cutoutsMap)) {
    const stemKey = path.parse(existingKey).name.toLowerCase();
    if (!stemToVariantFiles.has(stemKey)) {
      stemToVariantFiles.set(stemKey, new Set());
    }
    stemToVariantFiles.get(stemKey).add(existingKey);
  }

  const manualFiles = fs
    .readdirSync(manualDir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith(".png"))
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b));

  let cutoutsMapChanged = false;

  for (const manualName of manualFiles) {
    const manualAbs = path.join(manualDir, manualName);
    const stem = path.parse(manualName).name;
    const targetName = `${stem}.png`;
    const targetRel = `assets/cutouts/${targetName}`;
    const targetAbs = path.join(cutoutsDir, targetName);

    const manualMeta = await sharp(manualAbs).metadata();
    if (!manualMeta.hasAlpha) {
      throw new Error(`Manual cutout has no alpha channel: assets/cutouts-manual/${manualName}`);
    }

    const manualBytes = fs.readFileSync(manualAbs);
    const isChanged =
      !fs.existsSync(targetAbs) ||
      !manualBytes.equals(fs.readFileSync(targetAbs));

    if (isChanged) {
      fs.writeFileSync(targetAbs, manualBytes);
      forcedThumbSources.add(targetRel);
      manualOverwritten.push({
        manualFile: `assets/cutouts-manual/${manualName}`,
        cutoutFile: targetRel,
        thumbFile: `assets/thumbs/${stem}.webp`
      });
    }

    const matchedKeys = stemToVariantFiles.get(stem.toLowerCase());
    if (matchedKeys && matchedKeys.size > 0) {
      for (const variantKey of matchedKeys) {
        if (cutoutsMap[variantKey] !== targetRel) {
          cutoutsMap[variantKey] = targetRel;
          cutoutsMapChanged = true;
        }
      }
    } else {
      manualUnmatched.push(manualName);
      if (cutoutsMap[targetName] !== targetRel) {
        cutoutsMap[targetName] = targetRel;
        cutoutsMapChanged = true;
      }
    }
  }

  if (cutoutsMapChanged) {
    const sortedMap = sortObjectKeys(cutoutsMap);
    fs.writeFileSync(cutoutsJsonPath, JSON.stringify(sortedMap, null, 2) + "\n", "utf8");
  }

  return cutoutsMapChanged;
}

// The offline workbench has no /api/health. Reflect manual overrides in its
// embedded snapshot while retaining the original QA measurements on disk.
function syncOfflineWorkbench() {
  const reportPath = path.join(root, "data", "cutout_qa.json");
  if (!fs.existsSync(reportPath)) return;
  const report = readJsonClean(reportPath);
  const manual = new Set(fs.readdirSync(manualDir, { withFileTypes: true })
    .filter(e => e.isFile() && /\.png$/i.test(e.name)).map(e => e.name.toLowerCase()));
  const counts = { total: report.records.length, birefnet: 0, native: 0, manual: 0,
    failed: report.failed.length, skipped: report.skipped.length };
  for (const row of report.records) {
    if (manual.has(path.basename(row.cutout).toLowerCase())) row.method = "manual";
    if (row.method === "manual") counts.manual++;
    else if (row.method === "native-rgba") counts.native++;
    else counts.birefnet++;
  }
  report.counts = counts;
  const serializedReport = JSON.stringify(report, null, 2) + "\n";
  if (fs.readFileSync(reportPath, "utf8").replaceAll("\r\n", "\n") !== serializedReport) {
    fs.writeFileSync(reportPath, serializedReport, "utf8");
  }
  const template = fs.readFileSync(path.join(__dirname, "cutout-check.template.html"), "utf8");
  const marker = "/*__QA_PAYLOAD__*/{}";
  if (template.split(marker).length !== 2) throw new Error("点修台模板缺少唯一的 QA 数据位置");
  const html = template.replace(marker, () => JSON.stringify(report).replaceAll("<", "\\u003c"));
  const target = path.join(root, "cutout-check.html");
  if (!fs.existsSync(target) || fs.readFileSync(target, "utf8") !== html) fs.writeFileSync(target, html);
}

async function ensureWebpThumb(sourceRel) {
  if (!sourceRel || isIndex(sourceRel)) return null;
  const sourceAbs = path.join(root, sourceRel.replace(/\//g, path.sep));
  if (!fs.existsSync(sourceAbs)) {
    throw new Error(`Source image not found: ${sourceRel}`);
  }

  const parsed = path.parse(sourceAbs);
  const thumbFileName = `${parsed.name}.webp`;
  const thumbRel = `assets/thumbs/${thumbFileName}`;
  const thumbAbs = path.join(thumbsDir, thumbFileName);

  if (seenThumbs.has(thumbRel)) {
    return thumbRel;
  }

  const srcStat = fs.statSync(sourceAbs);
  totalSrcBytes += srcStat.size;

  const needsBuild =
    FORCE_REBUILD ||
    forcedThumbSources.has(sourceRel) ||
    !fs.existsSync(thumbAbs) ||
    fs.statSync(thumbAbs).size < 256 ||
    fs.statSync(thumbAbs).mtimeMs < srcStat.mtimeMs;

  if (needsBuild) {
    const srcMeta = await sharp(sourceAbs).metadata();
    await sharp(sourceAbs)
      .resize({
        width: MAX_SIDE,
        height: MAX_SIDE,
        fit: "inside",
        withoutEnlargement: true
      })
      .webp({
        quality: WEBP_QUALITY,
        alphaQuality: WEBP_ALPHA_QUALITY,
        effort: 4
      })
      .toFile(thumbAbs);

    const outMeta = await sharp(thumbAbs).metadata();
    if (sourceRel.startsWith("assets/cutouts/")) {
      if (!outMeta.hasAlpha) {
        throw new Error(`Alpha channel lost for cutout ${thumbRel}`);
      }
      alphaVerified += 1;
    }
    refreshedThumbs.push(thumbRel);
    generated += 1;
  } else {
    skipped += 1;
  }

  totalThumbBytes += fs.statSync(thumbAbs).size;
  seenThumbs.set(thumbRel, true);
  return thumbRel;
}

async function main() {
  // 0. Prioritize manual refined cutouts from assets/cutouts-manual/
  const cutoutsJsonUpdated = await applyManualCutoutOverrides();

  // 1. Reconcile cutoutFile, persist official-before-fanart order & generate WebP thumbnails
  for (const character of data.characters || []) {
    if (Array.isArray(character.variants)) {
      character.variants.sort((a, b) => Number(a.group === "fanart") - Number(b.group === "fanart"));
    }
    for (const variant of character.variants || []) {
      const fileBase = path.basename(variant.file || "");
      if (cutoutsMap[fileBase]) {
        variant.cutoutFile = toPosix(cutoutsMap[fileBase]);
      }
      const bestSource = variant.cutoutFile || variant.file;
      const thumbRel = await ensureWebpThumb(bestSource);
      if (thumbRel) {
        variant.thumbFile = thumbRel;
      }
    }
  }

  // 2. Generate WebP thumbnails for every CP / duo image
  for (const cp of data.couples || []) {
    const thumbList = [];
    for (const imgRel of cp.images || []) {
      const thumbRel = await ensureWebpThumb(imgRel);
      thumbList.push(thumbRel);
    }
    if (!thumbList.some(Boolean)) continue;
    cp.thumbFiles = thumbList;
    if (thumbList.length === 1) {
      cp.thumbFile = thumbList[0];
    } else {
      delete cp.thumbFile;
    }
  }

  // 2b. Generate WebP thumbnails for memes, derivatives, realistic3d, videos, and multi-page comics
  for (const item of [...(data.memes || []), ...(data.derivatives || []), ...(data.realistic3d || []), ...(data.videos || [])]) {
    if (Array.isArray(item.images) && item.images.length > 0) {
      const thumbs = [];
      for (const imgPath of item.images) {
        const thumbRel = await ensureWebpThumb(imgPath);
        thumbs.push(thumbRel);
      }
      if (!thumbs.some(Boolean)) continue;
      item.thumbFiles = thumbs;
      item.file = item.file || item.images[0];
      item.thumbFile = thumbs[0] || item.thumbFile;
    } else if (item.file) {
      const thumbRel = await ensureWebpThumb(item.file);
      if (thumbRel) item.thumbFile = thumbRel;
    }
  }
  for (const comic of data.comics || []) {
    const coverSrc = comic.cover || (comic.pages && comic.pages[0] && comic.pages[0].file);
    if (coverSrc) {
      const coverThumb = await ensureWebpThumb(coverSrc);
      if (coverThumb) comic.coverThumb = coverThumb;
    }
    for (const page of comic.pages || []) {
      if (page.file) {
        const pageThumb = await ensureWebpThumb(page.file);
        if (pageThumb) page.thumbFile = pageThumb;
      }
    }
  }

  // 2c. Apply taxonomy, stable workIds, image pixel dimensions, multi-dim tags & curated form trees
  // (manual overrides in data/taxonomy_overrides.json are always preserved with highest priority).
  const taxonomySummary = await applyTaxonomy(data, { root });

  // Refresh only the fingerprint cache. Never process inbox files during sync.
  await buildOrLoadImageIndex();

  // 3. Write back canonical data/characters.json & generate offline data/characters.js
  const serialized = JSON.stringify(data, null, 2) + "\n";
  fs.writeFileSync(jsonPath, serialized, "utf8");
  fs.writeFileSync(jsPath, `window.ATLAS_DATA = ${serialized.trimEnd()};\n`, "utf8");
  syncOfflineWorkbench();

  const srcMB = (totalSrcBytes / (1024 * 1024)).toFixed(2);
  const thumbMB = (totalThumbBytes / (1024 * 1024)).toFixed(2);
  const savedPct = totalSrcBytes > 0 ? ((1 - totalThumbBytes / totalSrcBytes) * 100).toFixed(1) : "0.0";

  console.log(
    `SYNC COMPLETE: ${data.characters.length} characters, ${(data.couples || []).length} couples, ${(data.memes || []).length} memes, ${(data.derivatives || []).length} derivatives, ${(data.realistic3d || []).length} realistic3d, ${(data.comics || []).length} comics, ${(data.videos || []).length} videos`
  );
  console.log(
    `TAXONOMY: ${taxonomySummary.uniqueWorks} unique works (${taxonomySummary.totalVariantRecords} records), ${taxonomySummary.formTreeCount} form trees, unique[manual=${taxonomySummary.uniqueManualCount}, explicit=${taxonomySummary.uniqueExplicitCount}, inferred=${taxonomySummary.uniqueInferredCount}, needs_review=${taxonomySummary.uniqueNeedsReviewCount}]`
  );
  console.log(`MANUAL OVERRIDES: ${manualOverwritten.length} overwritten${cutoutsJsonUpdated ? " (data/cutouts.json updated)" : ""}`);
  for (const item of manualOverwritten) {
    console.log(`  - ${item.manualFile} -> ${item.cutoutFile} (thumb: ${item.thumbFile})`);
  }
  if (manualUnmatched.length > 0) {
    console.log(`MANUAL UNMATCHED WARNING: ${manualUnmatched.join(", ")}`);
  }
  console.log(`THUMBS: ${seenThumbs.size} total (${generated} generated, ${skipped} skipped, ${alphaVerified} alpha-verified)`);
  if (refreshedThumbs.length > 0) {
    console.log(`REFRESHED THUMBS: ${refreshedThumbs.join(", ")}`);
  }
  console.log(`SIZE: ${srcMB} MB -> ${thumbMB} MB (${savedPct}% smaller)`);
  console.log(`DATA SYNCED: data/characters.json -> data/characters.js (100% identical)`);
}

main().catch((err) => {
  console.error("SYNC FAILED:", err);
  process.exit(1);
});
