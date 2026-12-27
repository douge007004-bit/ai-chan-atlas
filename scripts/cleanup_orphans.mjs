import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");

const jsonPath = path.join(root, "data", "characters.json");
const cutoutsJsonPath = path.join(root, "data", "cutouts.json");
const cutoutQaJsonPath = path.join(root, "data", "cutout_qa.json");
const cutoutCheckHtmlPath = path.join(root, "cutout-check.html");
const imagesDir = path.join(root, "assets", "images");
const thumbsDir = path.join(root, "assets", "thumbs");
const cutoutsDir = path.join(root, "assets", "cutouts");
const manualDir = path.join(root, "assets", "cutouts-manual");

const DRY_RUN = process.argv.includes("--dry-run");
const CLEAR_LOW_QUALITY = process.argv.includes("--clear-sections");

function readJsonClean(filePath) {
  return JSON.parse(fs.readFileSync(filePath, "utf8").replace(/^\uFEFF/, ""));
}

function normRel(p) {
  if (typeof p !== "string") return null;
  const trimmed = p.trim().replace(/\\/g, "/").replace(/^\.\//, "");
  return trimmed.startsWith("assets/") ? trimmed : null;
}

function collectReferencedPaths(data) {
  const refs = new Set();

  const add = (val) => {
    const n = normRel(val);
    if (n) refs.add(n);
  };

  for (const c of data.characters || []) {
    add(c.image);
    for (const v of c.variants || []) {
      add(v.file);
      add(v.cutoutFile);
      add(v.thumbFile);
      add(v.image);
    }
  }

  for (const cp of data.couples || []) {
    add(cp.image);
    add(cp.thumbFile);
    for (const img of cp.images || []) add(img);
    for (const th of cp.thumbFiles || []) add(th);
  }

  for (const key of ["memes", "derivatives", "realistic3d", "videos"]) {
    for (const item of data[key] || []) {
      add(item.file);
      add(item.cutoutFile);
      add(item.thumbFile);
      add(item.image);
      for (const img of item.images || []) add(img);
      for (const th of item.thumbFiles || []) add(th);
    }
  }

  for (const comic of data.comics || []) {
    add(comic.cover);
    add(comic.coverThumb);
    add(comic.image);
    for (const p of comic.pages || []) {
      add(p.file);
      add(p.thumbFile);
      add(p.image);
    }
  }

  // Protect manual locked cutouts and their corresponding generated assets
  if (fs.existsSync(manualDir)) {
    for (const entry of fs.readdirSync(manualDir, { withFileTypes: true })) {
      if (!entry.isFile()) continue;
      const stem = path.parse(entry.name).name;
      refs.add(`assets/cutouts-manual/${entry.name}`);
      refs.add(`assets/cutouts/${stem}.png`);
      refs.add(`assets/thumbs/${stem}.webp`);
    }
  }

  return refs;
}

function listDirFiles(dirAbs, relPrefix) {
  if (!fs.existsSync(dirAbs)) return [];
  const out = [];
  for (const entry of fs.readdirSync(dirAbs, { withFileTypes: true })) {
    if (!entry.isFile()) continue;
    out.push({
      rel: `${relPrefix}/${entry.name}`,
      abs: path.join(dirAbs, entry.name),
      name: entry.name
    });
  }
  return out.sort((a, b) => a.rel.localeCompare(b.rel));
}

function main() {
  const data = readJsonClean(jsonPath);

  if (CLEAR_LOW_QUALITY) {
    const prevDerivatives = (data.derivatives || []).length;
    const prevRealistic3d = (data.realistic3d || []).length;
    data.derivatives = [];
    data.realistic3d = [];
    if (!DRY_RUN) {
      fs.writeFileSync(jsonPath, JSON.stringify(data, null, 2) + "\n", "utf8");
    }
    console.log(
      `SECTIONS CLEARED${DRY_RUN ? " (DRY RUN)" : ""}: derivatives ${prevDerivatives} -> 0, realistic3d ${prevRealistic3d} -> 0`
    );
  }

  const refs = collectReferencedPaths(data);
  const dirs = [
    { label: "images", abs: imagesDir, prefix: "assets/images" },
    { label: "thumbs", abs: thumbsDir, prefix: "assets/thumbs" },
    { label: "cutouts", abs: cutoutsDir, prefix: "assets/cutouts" }
  ];

  const orphans = [];
  let kept = 0;

  for (const d of dirs) {
    for (const file of listDirFiles(d.abs, d.prefix)) {
      if (refs.has(file.rel)) {
        kept += 1;
      } else {
        orphans.push({ ...file, group: d.label });
      }
    }
  }

  let deletedBytes = 0;
  for (const f of orphans) {
    const stat = fs.statSync(f.abs);
    deletedBytes += stat.size;
    if (!DRY_RUN) {
      fs.unlinkSync(f.abs);
    }
  }

  // Also prune stale keys from data/cutouts.json whose cutoutFile is no longer referenced
  let cutoutsPruned = [];
  if (fs.existsSync(cutoutsJsonPath)) {
    const cutoutsMap = readJsonClean(cutoutsJsonPath);
    const nextMap = {};
    for (const [k, v] of Object.entries(cutoutsMap)) {
      const normV = normRel(v);
      if (normV && refs.has(normV)) {
        nextMap[k] = v;
      } else {
        cutoutsPruned.push(`${k} -> ${v}`);
      }
    }
    if (cutoutsPruned.length > 0 && !DRY_RUN) {
      fs.writeFileSync(cutoutsJsonPath, JSON.stringify(nextMap, null, 2) + "\n", "utf8");
    }
  }

  // Also prune stale records from data/cutout_qa.json and embedded QA_DATA in cutout-check.html
  let qaPruned = [];
  if (fs.existsSync(cutoutQaJsonPath)) {
    const qaData = readJsonClean(cutoutQaJsonPath);
    const prevRecords = qaData.records || [];
    const nextRecords = prevRecords.filter((rec) => {
      const normC = normRel(rec.cutout);
      const keep = Boolean(normC && refs.has(normC));
      if (!keep) qaPruned.push(`${rec.file} -> ${rec.cutout}`);
      return keep;
    });
    if (qaPruned.length > 0 && !DRY_RUN) {
      qaData.records = nextRecords;
      const counts = qaData.counts || {};
      counts.total = nextRecords.length;
      counts.native = nextRecords.filter((r) => r.method === "native-rgba").length;
      counts.manual = nextRecords.filter((r) => r.method === "manual").length;
      counts.birefnet = nextRecords.filter(
        (r) => r.method !== "native-rgba" && r.method !== "manual"
      ).length;
      counts.failed = (qaData.failed || []).length;
      counts.skipped = (qaData.skipped || []).length;
      qaData.counts = counts;
      fs.writeFileSync(cutoutQaJsonPath, JSON.stringify(qaData, null, 2) + "\n", "utf8");

      if (fs.existsSync(cutoutCheckHtmlPath)) {
        const html = fs.readFileSync(cutoutCheckHtmlPath, "utf8");
        const replaced = html.replace(
          /const QA_DATA = \{[\s\S]*?\};/,
          `const QA_DATA = ${JSON.stringify(qaData)};`
        );
        if (replaced !== html) {
          fs.writeFileSync(cutoutCheckHtmlPath, replaced, "utf8");
        }
      }
    }
  }

  const byGroup = orphans.reduce((acc, f) => {
    acc[f.group] = (acc[f.group] || 0) + 1;
    return acc;
  }, {});

  console.log(`MODE: ${DRY_RUN ? "DRY RUN" : "APPLY"}`);
  console.log(`REFERENCED ASSETS: ${refs.size}, KEPT FILES: ${kept}`);
  console.log(
    `ORPHANS ${DRY_RUN ? "FOUND" : "DELETED"}: ${orphans.length} total (${JSON.stringify(byGroup)}), ${(deletedBytes / (1024 * 1024)).toFixed(2)} MB`
  );
  for (const f of orphans) {
    console.log(`  - ${f.rel}`);
  }
  if (cutoutsPruned.length > 0) {
    console.log(`CUTOUTS.JSON PRUNED: ${cutoutsPruned.length}`);
    for (const entry of cutoutsPruned) {
      console.log(`  - ${entry}`);
    }
  }
  if (qaPruned.length > 0) {
    console.log(`CUTOUT_QA PRUNED: ${qaPruned.length}`);
    for (const entry of qaPruned) {
      console.log(`  - ${entry}`);
    }
  }
}

main();
