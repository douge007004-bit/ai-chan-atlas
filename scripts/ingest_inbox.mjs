import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");

const INBOX_RAW_DIR = path.join(root, "inbox_raw");
const INBOX_DUP_DIR = path.join(root, "inbox_duplicates");
const IMAGES_DIR = path.join(root, "assets", "images");
const DATA_JSON = path.join(root, "data", "characters.json");
const WATCHLIST_JSON = path.join(root, "data", "sources_watchlist.json");
const FINGERPRINTS_JSON = path.join(root, "data", "image_fingerprints.json");
const PENDING_JSON = path.join(root, "data", "inbox_pending.json");
const LAST_RUN_JSON = path.join(root, "data", "inbox_last_run.json");
const PYTHON_EXE = path.join(root, ".venv-cutout", process.platform === "win32" ? "Scripts/python.exe" : "bin/python");
const CUTOUT_SCRIPT = path.join(root, "scripts", "cutout_anime.py");
const SYNC_SCRIPT = path.join(root, "scripts", "sync_atlas.mjs");

const IMAGE_EXTS = new Set([".png", ".jpg", ".jpeg", ".webp"]);

function parseArgs(argv) {
  const opts = {
    dryRun: false,
    noCutout: false,
    noSync: false,
    asCover: false,
    rebuildIndex: false,
    charId: null,
    cpMembers: null,
    groupMembers: null,
    creator: "收件箱入库",
    sourceUrl: "",
    label: "",
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--dry-run") opts.dryRun = true;
    else if (a === "--no-cutout") opts.noCutout = true;
    else if (a === "--no-sync") opts.noSync = true;
    else if (a === "--as-cover") opts.asCover = true;
    else if (a === "--rebuild-index") opts.rebuildIndex = true;
    else if (a === "--char" && argv[i + 1]) opts.charId = argv[++i].trim();
    else if (a === "--cp" && argv[i + 1]) opts.cpMembers = argv[++i].split(",").map((s) => s.trim()).filter(Boolean);
    else if (a === "--group" && argv[i + 1]) opts.groupMembers = argv[++i].split(",").map((s) => s.trim()).filter(Boolean);
    else if (a === "--creator" && argv[i + 1]) opts.creator = argv[++i].trim();
    else if (a === "--source" && argv[i + 1]) opts.sourceUrl = argv[++i].trim();
    else if (a === "--label" && argv[i + 1]) opts.label = argv[++i].trim();
    else if (a === "--help" || a === "-h") {
      console.log(`AI 娘图谱收件箱查重与自动分流工具 (scripts/ingest_inbox.mjs)

用法:
  npm run ingest                           扫描 inbox_raw/，自动去重、归类、移入 assets/images/ 并增量同步
  npm run ingest:dry                       预览查重与分类结果，不移动文件也不修改数据
  node scripts/ingest_inbox.mjs --char cursor --as-cover   将本次收件箱新图归入指定角色并设为首位封面
  node scripts/ingest_inbox.mjs --cp deepseek,claude       将本次收件箱新图登记为指定双人 CP 同框
  node scripts/ingest_inbox.mjs --group gemini,gemma       将本次收件箱新图登记为多人同框群像
  node scripts/ingest_inbox.mjs --rebuild-index            仅刷新 assets/images/ 指纹库

可选参数:
  --dry-run          仅预览分析结果，不执行文件移动、去背或同步
  --no-cutout        跳过增量 AI 去背（仍执行去重、归类与同步）
  --no-sync          跳过 sync_atlas.mjs 缩略图与双端数据同步
  --as-cover         单人立绘归档到指定角色时置于 variants[0] 封面位
  --creator <name>   指定画师署名（默认: 收件箱入库）
  --source <url>     指定原帖出处链接
  --label <text>     自定义立绘/场景标签`);
      process.exit(0);
    }
  }
  return opts;
}

function readJsonClean(filePath, fallback = null) {
  if (!fs.existsSync(filePath)) return fallback;
  return JSON.parse(fs.readFileSync(filePath, "utf8").replace(/^\uFEFF/, ""));
}

function loadThresholds() {
  const wl = readJsonClean(WATCHLIST_JSON, {});
  const t = wl?.policy?.dedupThresholds || {};
  return {
    dhashMaxHamming: t.dhashMaxHamming ?? 6,
    relaxedHamming: t.relaxedHamming ?? 10,
    relaxedL1Max: t.relaxedL1Max ?? 11.5,
    strictL1Max: t.strictL1Max ?? 6.5,
    strictL1MaxHamming: t.strictL1MaxHamming ?? 14,
  };
}

function walkImages(dir) {
  if (!fs.existsSync(dir)) return [];
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkImages(abs));
    } else if (entry.isFile()) {
      const ext = path.extname(entry.name).toLowerCase();
      if (IMAGE_EXTS.has(ext)) out.push(abs);
    }
  }
  return out.sort((a, b) => a.localeCompare(b));
}

async function computeFingerprint(filePath, inspectBorder = false) {
  const buf = fs.readFileSync(filePath);
  const md5 = crypto.createHash("md5").update(buf).digest("hex");
  const stat = fs.statSync(filePath);

  const img = sharp(buf, { failOn: "none" });
  const meta = await img.metadata();
  const width = meta.width || 0;
  const height = meta.height || 0;
  const hasAlpha = Boolean(meta.hasAlpha);

  // Flatten RGBA onto pure white before perceptual hashing so native-transparent PNGs
  // and white-background JPGs of the same drawing produce identical dHash & luma16!
  const flatWhite = sharp(buf, { failOn: "none" }).flatten({
    background: { r: 255, g: 255, b: 255 },
  });

  const raw98 = await flatWhite
    .clone()
    .resize(9, 8, { fit: "fill" })
    .grayscale()
    .raw()
    .toBuffer();

  let bits = 0n;
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      const left = raw98[y * 9 + x];
      const right = raw98[y * 9 + x + 1];
      bits = (bits << 1n) | (right > left ? 1n : 0n);
    }
  }
  const dhash = bits.toString(16).padStart(16, "0");

  const raw16 = await flatWhite
    .clone()
    .resize(16, 16, { fit: "fill" })
    .grayscale()
    .raw()
    .toBuffer();
  const luma16B64 = raw16.toString("base64");

  const result = {
    md5,
    dhash,
    luma16B64,
    width,
    height,
    hasAlpha,
    size: stat.size,
    mtimeMs: Math.round(stat.mtimeMs),
  };

  if (inspectBorder && width > 0 && height > 0) {
    // Inspect outer 2px border matching scripts/cutout_anime.py pure-white & native-alpha gates
    const rgbaBuf = await sharp(buf, { failOn: "none" })
      .ensureAlpha()
      .raw()
      .toBuffer();

    const bw = Math.max(1, Math.min(2, Math.floor(height / 10), Math.floor(width / 10)));
    let borderTotal = 0;
    let borderTransparent = 0;
    let borderWhite = 0;
    const whiteVals = [];

    for (let y = 0; y < height; y++) {
      const isRowBorder = y < bw || y >= height - bw;
      for (let x = 0; x < width; x++) {
        if (!isRowBorder && x >= bw && x < width - bw) continue;
        const idx = (y * width + x) * 4;
        const r = rgbaBuf[idx];
        const g = rgbaBuf[idx + 1];
        const b = rgbaBuf[idx + 2];
        const a = rgbaBuf[idx + 3];
        borderTotal++;
        if (a < 15) {
          borderTransparent++;
        } else if (a >= 200) {
          const cmin = Math.min(r, g, b);
          const cmax = Math.max(r, g, b);
          if (cmin >= 236 && cmax - cmin <= 15) {
            borderWhite++;
            whiteVals.push(r, g, b);
          }
        }
      }
    }

    const borderTransparentRatio = borderTotal ? borderTransparent / borderTotal : 0;
    const whiteRatio = borderTotal ? borderWhite / borderTotal : 0;
    let whiteStd = 99.0;
    if (whiteVals.length > 0) {
      let sum = 0;
      for (const v of whiteVals) sum += v;
      const mean = sum / whiteVals.length;
      let varSum = 0;
      for (const v of whiteVals) varSum += (v - mean) * (v - mean);
      whiteStd = Math.sqrt(varSum / whiteVals.length);
    }

    result.border = {
      borderTransparentRatio: Number(borderTransparentRatio.toFixed(4)),
      whiteRatio: Number(whiteRatio.toFixed(4)),
      whiteStd: Number(whiteStd.toFixed(2)),
      isNativeTransparent: hasAlpha && borderTransparentRatio >= 0.6,
      isPureWhiteBg: whiteRatio >= 0.85 && whiteStd <= 8.0,
    };
  }

  return result;
}

function hammingDistance(hexA, hexB) {
  let x = BigInt("0x" + hexA) ^ BigInt("0x" + hexB);
  let count = 0;
  while (x > 0n) {
    count += Number(x & 1n);
    x >>= 1n;
  }
  return count;
}

function lumaL1Diff(b64A, b64B) {
  const a = Buffer.from(b64A, "base64");
  const b = Buffer.from(b64B, "base64");
  const n = Math.min(a.length, b.length);
  if (n === 0) return 255;
  let sum = 0;
  for (let i = 0; i < n; i++) sum += Math.abs(a[i] - b[i]);
  return sum / n;
}

export async function buildOrLoadImageIndex(rebuild = false) {
  const cached = !rebuild ? readJsonClean(FINGERPRINTS_JSON, { files: {} }) : { files: {} };
  const prevFiles = cached?.files || {};
  const nextFiles = {};

  const imageFiles = walkImages(IMAGES_DIR)
    .map((abs) => path.relative(IMAGES_DIR, abs).split(path.sep).join("/"));

  let computed = 0;
  let reused = 0;
  for (const name of imageFiles) {
    const abs = path.join(IMAGES_DIR, name);
    const stat = fs.statSync(abs);
    const prev = prevFiles[name];
    if (
      prev &&
      prev.size === stat.size &&
      prev.mtimeMs === Math.round(stat.mtimeMs) &&
      prev.md5 &&
      prev.dhash &&
      prev.luma16B64
    ) {
      nextFiles[name] = prev;
      reused++;
    } else {
      nextFiles[name] = await computeFingerprint(abs, false);
      computed++;
    }
  }

  fs.writeFileSync(
    FINGERPRINTS_JSON,
    JSON.stringify(
      {
        schemaVersion: 1,
        updatedAt: new Date().toISOString(),
        totalImages: Object.keys(nextFiles).length,
        files: nextFiles,
      },
      null,
      2
    ) + "\n",
    "utf8"
  );

  console.log(
    `[INDEX] assets/images/ 指纹库就绪：共 ${Object.keys(nextFiles).length} 张（复用缓存 ${reused}，新计算 ${computed}）`
  );
  return nextFiles;
}

function findDuplicateMatch(fp, indexMap, thresholds) {
  let best = null;
  for (const [name, ref] of Object.entries(indexMap)) {
    if (fp.md5 === ref.md5) {
      return {
        isDup: true,
        reason: "MD5完全一致",
        matchFile: name,
        hamming: 0,
        l1: 0,
        ref,
      };
    }
    const hamming = hammingDistance(fp.dhash, ref.dhash);
    const l1 = lumaL1Diff(fp.luma16B64, ref.luma16B64);
    if (!best || hamming < best.hamming || (hamming === best.hamming && l1 < best.l1)) {
      best = { matchFile: name, hamming, l1, ref };
    }
  }

  if (!best) return { isDup: false, best: null };

  const isVisualDup =
    (best.hamming <= thresholds.dhashMaxHamming && best.l1 <= 18.0) ||
    (best.hamming <= thresholds.relaxedHamming && best.l1 <= thresholds.relaxedL1Max) ||
    (best.l1 <= thresholds.strictL1Max && best.hamming <= thresholds.strictL1MaxHamming);

  if (isVisualDup) {
    return {
      isDup: true,
      reason: `dHash视觉高度相似 (hamming=${best.hamming}, L1=${best.l1.toFixed(1)})`,
      matchFile: best.matchFile,
      hamming: best.hamming,
      l1: Number(best.l1.toFixed(2)),
      ref: best.ref,
    };
  }
  return { isDup: false, best };
}

function buildCharacterMatchers(data) {
  const matchers = [];
  for (const ch of data.characters || []) {
    const tokens = new Set();
    tokens.add(ch.id.toLowerCase());
    if (ch.name) {
      tokens.add(ch.name.toLowerCase());
      const stripped = ch.name.replace(/\s*娘$/, "").trim().toLowerCase();
      if (stripped.length >= 2) tokens.add(stripped);
    }
    for (const al of ch.aliases || []) {
      const norm = String(al).trim().toLowerCase();
      if (norm.length >= 2) tokens.add(norm);
    }
    matchers.push({ id: ch.id, name: ch.name, tokens: [...tokens] });
  }
  return matchers;
}

function detectCharactersFromHint(relPath, matchers) {
  const lower = relPath.toLowerCase();
  const asciiParts = lower
    .replace(/\.[^.]+$/, "")
    .split(/[^a-z0-9\u4e00-\u9fff]+/i)
    .filter(Boolean);
  const partSet = new Set(asciiParts);

  const matched = [];
  for (const m of matchers) {
    let hit = false;
    for (const tok of m.tokens) {
      const isAscii = /^[a-z0-9-]+$/.test(tok);
      if (isAscii) {
        if (partSet.has(tok) || (tok.length >= 4 && lower.includes(tok))) {
          hit = true;
          break;
        }
      } else if (tok.length >= 2 && lower.includes(tok)) {
        hit = true;
        break;
      }
    }
    if (hit) matched.push(m.id);
  }
  return matched;
}

function classifyCandidate(relPath, fp, matchedChars, opts) {
  const lower = relPath.toLowerCase();
  const aspect = fp.height > 0 ? fp.width / fp.height : 1;
  const b = fp.border || { isPureWhiteBg: false, isNativeTransparent: false, whiteRatio: 0, whiteStd: 99 };

  if (opts.groupMembers && opts.groupMembers.length > 0) {
    return {
      kind: "group-scene",
      kindLabel: "多人同框群像",
      cutoutEligible: false,
      members: opts.groupMembers,
      reason: "命令行指定 --group",
    };
  }
  if (opts.cpMembers && opts.cpMembers.length >= 2) {
    return {
      kind: "cp-two-shot",
      kindLabel: "双人 CP 同框",
      cutoutEligible: false,
      members: opts.cpMembers,
      reason: "命令行指定 --cp",
    };
  }

  const effectiveChars = opts.charId ? [opts.charId] : matchedChars;

  const isGroupKw = /(group|family|群像|合影|合照|全家福|贺图)/i.test(lower);
  const isCpKw = /(^|[^a-z])(cp|duo)([^a-z]|$)|(双人|同框|贴贴|捏脸)/i.test(lower);
  const isSheetKw = /(sheet|turnaround|三视图|设定|表情包)/i.test(lower);
  const isSceneKw = /(wallpaper|壁纸|scene|场景|poster|海报|cover|封面|杂志)/i.test(lower);

  if (isGroupKw || effectiveChars.length >= 3 || (aspect >= 1.85 && !isSheetKw)) {
    return {
      kind: "group-scene",
      kindLabel: "多人同框群像",
      cutoutEligible: false,
      members: effectiveChars,
      reason: isGroupKw ? "文件名命中群像关键词" : effectiveChars.length >= 3 ? "匹配到 3 位及以上角色" : `超宽横幅比例 (${aspect.toFixed(2)})`,
    };
  }

  if (isCpKw || effectiveChars.length === 2) {
    return {
      kind: "cp-two-shot",
      kindLabel: "双人 CP 同框",
      cutoutEligible: false,
      members: effectiveChars,
      reason: isCpKw ? "文件名命中双人/CP 关键词" : `匹配到 2 位角色 (${effectiveChars.join(" + ")})`,
    };
  }

  if (isSheetKw || (aspect >= 1.25 && b.isPureWhiteBg)) {
    return {
      kind: "solo-sheet",
      kindLabel: "单人三视图/设定图",
      cutoutEligible: false,
      members: effectiveChars,
      reason: isSheetKw ? "文件名命中三视图/设定关键词" : `横版白底比例 (${aspect.toFixed(2)})，疑似三视图`,
    };
  }

  if (!isSceneKw && aspect <= 1.05 && (b.isNativeTransparent || b.isPureWhiteBg)) {
    return {
      kind: "solo-portrait",
      kindLabel: "纯白底/透明单人立绘（可自动去背）",
      cutoutEligible: true,
      members: effectiveChars,
      reason: b.isNativeTransparent
        ? `原生透明通道单人竖图 (${fp.width}x${fp.height})`
        : `纯白底单人竖图 (w=${b.whiteRatio}, std=${b.whiteStd})`,
    };
  }

  return {
    kind: "solo-scene",
    kindLabel: "单人场景/带背景插画（保留原图）",
    cutoutEligible: false,
    members: effectiveChars,
    reason: `非纯白底或场景插画 (w=${b.whiteRatio}, aspect=${aspect.toFixed(2)})`,
  };
}

function sanitizeSlug(text) {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32);
}

function allocateUniqueFile(dir, baseStem, ext) {
  let candidate = `${baseStem}${ext}`;
  if (!fs.existsSync(path.join(dir, candidate))) return candidate;
  let n = 2;
  while (fs.existsSync(path.join(dir, `${baseStem}-${n}${ext}`))) n++;
  return `${baseStem}-${n}${ext}`;
}

function buildTargetName(cls, origFilePath, ext) {
  const origStem = path.parse(origFilePath).name;
  const cleanOrig = sanitizeSlug(origStem);
  const dateTag = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  let baseStem = "";

  if (cls.kind === "cp-two-shot") {
    const pair = cls.members.length >= 2 ? `${cls.members[0]}-${cls.members[1]}` : cleanOrig || `duo-${dateTag}`;
    baseStem = `cp-${pair}`;
  } else if (cls.kind === "group-scene") {
    const head = cls.members[0] || cleanOrig || `atlas-${dateTag}`;
    baseStem = `${head}-group`;
  } else if (cls.kind === "solo-sheet") {
    const head = cls.members[0] || cleanOrig || `inbox-${dateTag}`;
    baseStem = `${head}-sheet`;
  } else if (cls.kind === "solo-portrait") {
    const head = cls.members[0] || cleanOrig || `inbox-${dateTag}`;
    baseStem = cls.members.length === 1 ? `${head}-inbox` : `inbox-solo-${head}`;
  } else {
    const head = cls.members[0] || cleanOrig || `inbox-${dateTag}`;
    baseStem = cls.members.length === 1 ? `${head}-scene` : `inbox-scene-${head}`;
  }

  return allocateUniqueFile(IMAGES_DIR, baseStem, ext);
}

function moveFileSafe(src, dest) {
  try {
    fs.renameSync(src, dest);
  } catch (err) {
    if (err.code === "EXDEV") {
      fs.copyFileSync(src, dest);
      fs.unlinkSync(src);
    } else {
      throw err;
    }
  }
}

function writeDuplicateReport(duplicates, dryRun) {
  if (duplicates.length === 0) return null;
  fs.mkdirSync(INBOX_DUP_DIR, { recursive: true });
  const now = new Date();
  const stamp = now.toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const jsonPath = path.join(INBOX_DUP_DIR, "dedup_report_latest.json");
  const mdPath = path.join(INBOX_DUP_DIR, `dedup_report_${stamp}.md`);

  const payload = {
    generatedAt: now.toISOString(),
    dryRun,
    duplicateCount: duplicates.length,
    items: duplicates,
  };

  const lines = [
    "# 收件箱查重隔离报告",
    "",
    `- 生成时间：${now.toISOString()}`,
    `- 模式：${dryRun ? "Dry-Run 预览（未移动文件）" : "正式隔离（已移入 inbox_duplicates/）"}`,
    `- 命中重复数：${duplicates.length}`,
    "",
    "| 来源文件 | 隔离路径 | 命中存量图 | 判定依据 | 尺寸对比 |",
    "| --- | --- | --- | --- | --- |",
  ];
  for (const d of duplicates) {
    lines.push(
      `| ${d.sourceRel} | ${d.quarantinedRel} | assets/images/${d.matchFile} | ${d.reason} | ${d.newDims} vs ${d.existingDims} |`
    );
  }
  lines.push("");

  fs.writeFileSync(jsonPath, JSON.stringify(payload, null, 2) + "\n", "utf8");
  fs.writeFileSync(mdPath, lines.join("\n"), "utf8");
  return { jsonPath, mdPath };
}

function registerInAtlasData(data, entry, opts) {
  const charsById = new Map((data.characters || []).map((c) => [c.id, c]));
  const rel = `assets/images/${entry.targetName}`;
  const creator = opts.creator || "收件箱入库";
  const sourceUrl = opts.sourceUrl || "";
  const defaultLabels = {
    "solo-portrait": "单人立绘（收件箱入库）",
    "solo-scene": "场景插画（收件箱入库）",
    "solo-sheet": "三视图设定（收件箱入库）",
    "cp-two-shot": "双人同框插画（收件箱入库）",
    "group-scene": "多人同框群像（收件箱入库）",
  };
  const label = opts.label || defaultLabels[entry.cls.kind] || "收件箱入库立绘";

  const validMembers = entry.cls.members.filter((id) => charsById.has(id));
  if (validMembers.length === 0) {
    return { registered: false, mode: "pending-classification" };
  }

  if (entry.cls.kind === "cp-two-shot" && validMembers.length >= 2) {
    const a = charsById.get(validMembers[0]);
    const b = charsById.get(validMembers[1]);
    const cpId = `cp-${validMembers[0]}-${validMembers[1]}-${Date.now().toString(36).slice(-4)}`;
    data.couples.push({
      id: cpId,
      title: `${a.name} × ${b.name} 同框`,
      subtitle: `${a.name} × ${b.name}`,
      tag: "双人同框原画",
      members: [a.id, b.id],
      displayMode: "single-scene",
      images: [rel],
      description: `${a.name} 与 ${b.name} 的双人同框互动原画，通过收件箱查重流水线自动归档，保留完整原图不做去背。`,
      sourceLabel: sourceUrl ? "查看原帖出处" : "收件箱收录原画",
      sourceUrl: sourceUrl || "",
    });
    for (const id of [a.id, b.id]) {
      const ch = charsById.get(id);
      if (!ch.variants.some((v) => v.file === rel)) {
        ch.variants.push({ label, creator, file: rel, remoteUrl: "", sourceUrl });
      }
    }
    return { registered: true, mode: "couple-and-variants", coupleId: cpId, members: [a.id, b.id] };
  }

  if (entry.cls.kind === "group-scene") {
    const names = validMembers.map((id) => charsById.get(id).name);
    const cpId = `group-${validMembers[0]}-${Date.now().toString(36).slice(-4)}`;
    data.couples.push({
      id: cpId,
      title: `${names.slice(0, 3).join(" / ")} 同框群像`,
      subtitle: names.join(" × "),
      tag: "多人同框群像",
      members: validMembers,
      displayMode: "single-scene",
      images: [rel],
      description: `包含 ${names.join("、")} 的多人同框群像作品，通过收件箱查重流水线自动归档，保留完整原图不做去背。`,
      sourceLabel: sourceUrl ? "查看原帖出处" : "收件箱收录群像",
      sourceUrl: sourceUrl || "",
    });
    const primary = charsById.get(validMembers[0]);
    if (!primary.variants.some((v) => v.file === rel)) {
      primary.variants.push({ label, creator, file: rel, remoteUrl: "", sourceUrl });
    }
    return { registered: true, mode: "group-couple-and-variant", coupleId: cpId, members: validMembers };
  }

  // Single character variant
  const ch = charsById.get(validMembers[0]);
  const variant = { label, creator, file: rel, remoteUrl: "", sourceUrl };
  if (!ch.variants.some((v) => v.file === rel)) {
    if (opts.asCover) ch.variants.unshift(variant);
    else ch.variants.push(variant);
  }
  return { registered: true, mode: opts.asCover ? "character-cover" : "character-variant", charId: ch.id };
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  fs.mkdirSync(INBOX_RAW_DIR, { recursive: true });
  fs.mkdirSync(INBOX_DUP_DIR, { recursive: true });

  const thresholds = loadThresholds();
  const imageIndex = await buildOrLoadImageIndex(opts.rebuildIndex);

  if (opts.rebuildIndex) {
    console.log("[DONE] 指纹库重建完成。");
    return;
  }

  const inboxFiles = walkImages(INBOX_RAW_DIR);
  if (inboxFiles.length === 0) {
    console.log("[INBOX] inbox_raw/ 当前为空，没有待处理图片。可将新图拖入 inbox_raw/ 后重新运行 npm run ingest。");
    return;
  }

  console.log(`[INBOX] 扫描到 ${inboxFiles.length} 张待检测图片（模式: ${opts.dryRun ? "DRY-RUN" : "正式入库"}）...`);

  // Compute fingerprints for all inbox items first & sort largest pixel area first
  // so within-batch duplicates keep the highest-resolution copy
  const candidates = [];
  for (const abs of inboxFiles) {
    const rel = path.relative(INBOX_RAW_DIR, abs).split(path.sep).join("/");
    const fp = await computeFingerprint(abs, true);
    candidates.push({ abs, rel, fp, area: fp.width * fp.height });
  }
  candidates.sort((a, b) => b.area - a.area || b.fp.size - a.fp.size);

  const data = readJsonClean(DATA_JSON);
  const matchers = buildCharacterMatchers(data);

  const duplicates = [];
  const accepted = [];
  const pendingItems = readJsonClean(PENDING_JSON, { items: [] })?.items || [];
  const newlyRegisteredStems = [];
  const cutoutEligibleStems = [];
  let dataDirty = false;

  for (const cand of candidates) {
    const dupCheck = findDuplicateMatch(cand.fp, imageIndex, thresholds);
    if (dupCheck.isDup) {
      const ext = path.extname(cand.abs).toLowerCase();
      const origStem = path.parse(cand.abs).name;
      const dupName = allocateUniqueFile(INBOX_DUP_DIR, origStem, ext);
      const dupAbs = path.join(INBOX_DUP_DIR, dupName);
      if (!opts.dryRun) {
        moveFileSafe(cand.abs, dupAbs);
      }
      duplicates.push({
        sourceRel: `inbox_raw/${cand.rel}`,
        quarantinedRel: `inbox_duplicates/${dupName}`,
        matchFile: dupCheck.matchFile,
        reason: dupCheck.reason,
        hamming: dupCheck.hamming,
        l1: dupCheck.l1,
        newDims: `${cand.fp.width}x${cand.fp.height}`,
        existingDims: `${dupCheck.ref.width}x${dupCheck.ref.height}`,
      });
      console.log(`  [DUP 隔离] ${cand.rel} -> 疑似重复 ${dupCheck.matchFile} (${dupCheck.reason})`);
      continue;
    }

    const matchedChars = detectCharactersFromHint(cand.rel, matchers);
    const cls = classifyCandidate(cand.rel, cand.fp, matchedChars, opts);
    const ext = path.extname(cand.abs).toLowerCase();
    const targetName = buildTargetName(cls, cand.abs, ext);
    const targetAbs = path.join(IMAGES_DIR, targetName);
    const targetStem = path.parse(targetName).name;

    if (!opts.dryRun) {
      moveFileSafe(cand.abs, targetAbs);
    }

    // Add to active fingerprint index so subsequent inbox files deduplicate against it immediately
    imageIndex[targetName] = {
      md5: cand.fp.md5,
      dhash: cand.fp.dhash,
      luma16B64: cand.fp.luma16B64,
      width: cand.fp.width,
      height: cand.fp.height,
      hasAlpha: cand.fp.hasAlpha,
      size: cand.fp.size,
      mtimeMs: opts.dryRun ? cand.fp.mtimeMs : Math.round(fs.statSync(targetAbs).mtimeMs),
    };

    const entry = {
      sourceRel: `inbox_raw/${cand.rel}`,
      targetName,
      targetRel: `assets/images/${targetName}`,
      targetStem,
      dims: `${cand.fp.width}x${cand.fp.height}`,
      cls,
      border: cand.fp.border,
    };

    const reg = registerInAtlasData(data, entry, opts);
    entry.registration = reg;
    accepted.push(entry);

    if (reg.registered) {
      dataDirty = true;
      newlyRegisteredStems.push(targetStem);
      if (cls.cutoutEligible) cutoutEligibleStems.push(targetStem);
      console.log(
        `  [NEW 入库] ${cand.rel} -> ${entry.targetRel} | ${cls.kindLabel} | 已自动写入 characters.json (${reg.mode})`
      );
    } else {
      pendingItems.push({
        file: entry.targetRel,
        originalName: cand.rel,
        dims: entry.dims,
        suggestedKind: cls.kind,
        suggestedKindLabel: cls.kindLabel,
        cutoutEligible: cls.cutoutEligible,
        reason: cls.reason,
        ingestedAt: new Date().toISOString(),
      });
      console.log(
        `  [NEW 待归类] ${cand.rel} -> ${entry.targetRel} | 建议归类: ${cls.kindLabel} (${cls.reason}) | 已记入 data/inbox_pending.json`
      );
    }
  }

  // Write duplicate quarantine report
  const dupReport = writeDuplicateReport(duplicates, opts.dryRun);
  if (dupReport) {
    console.log(`[REPORT] 查重隔离报告已写入: ${path.relative(root, dupReport.mdPath)}`);
  }

  if (opts.dryRun) {
    console.log(
      `\n[DRY-RUN SUMMARY] 扫描 ${candidates.length} 张：可入库新图 ${accepted.length} 张，命中重复 ${duplicates.length} 张（未改动任何目录与数据）。`
    );
    return;
  }

  // Persist updated image fingerprint cache
  fs.writeFileSync(
    FINGERPRINTS_JSON,
    JSON.stringify(
      {
        schemaVersion: 1,
        updatedAt: new Date().toISOString(),
        totalImages: Object.keys(imageIndex).length,
        files: imageIndex,
      },
      null,
      2
    ) + "\n",
    "utf8"
  );

  // Persist pending classification list if any unmatched items exist
  if (pendingItems.length > 0) {
    fs.writeFileSync(
      PENDING_JSON,
      JSON.stringify({ updatedAt: new Date().toISOString(), items: pendingItems }, null, 2) + "\n",
      "utf8"
    );
  }

  // Save data/characters.json if any matched entries were registered
  if (dataDirty) {
    data.meta = data.meta || {};
    data.meta.updatedAt = new Date().toISOString().slice(0, 10);
    fs.writeFileSync(DATA_JSON, JSON.stringify(data, null, 2) + "\n", "utf8");
    console.log("[DATA] 已更新唯一真源 data/characters.json");
  }

  // Trigger incremental cutout ONLY for newly registered pure-white solo portraits, then sync_atlas.mjs
  let syncAlreadyRan = false;
  if (!opts.noCutout && cutoutEligibleStems.length > 0) {
    if (fs.existsSync(PYTHON_EXE) && fs.existsSync(CUTOUT_SCRIPT)) {
      console.log(
        `\n[CUTOUT] 正在对 ${cutoutEligibleStems.length} 张新增纯白底单人立绘执行增量去背门禁: ${cutoutEligibleStems.join(", ")}`
      );
      const cutArgs = [CUTOUT_SCRIPT, "--only", ...newlyRegisteredStems];
      const res = spawnSync(PYTHON_EXE, cutArgs, { cwd: root, stdio: "inherit" });
      if (res.status === 0) {
        syncAlreadyRan = true;
      } else {
        console.warn(`[WARN] 增量去背退出码 ${res.status}，将继续运行 sync_atlas.mjs 同步缩略图与数据。`);
      }
    } else {
      console.warn("[WARN] 未找到 .venv-cutout Python 环境，跳过增量去背，仅执行缩略图与数据同步。");
    }
  }

  if (!opts.noSync && dataDirty && !syncAlreadyRan) {
    console.log("\n[SYNC] 正在运行 scripts/sync_atlas.mjs 增量同步缩略图与双端数据...");
    const res = spawnSync(process.execPath, [SYNC_SCRIPT], { cwd: root, stdio: "inherit" });
    if (res.status !== 0) {
      throw new Error(`sync_atlas.mjs failed with exit code ${res.status}`);
    }
  }

  console.log("\n================ INBOX INGEST SUMMARY ================");
  console.log(`SCANNED    : ${candidates.length}`);
  console.log(`ACCEPTED   : ${accepted.length} (auto-registered=${newlyRegisteredStems.length}, pending=${accepted.length - newlyRegisteredStems.length})`);
  console.log(`CUTOUT NEW : ${cutoutEligibleStems.length} (strictly pure-white/native-alpha solo portraits only)`);
  console.log(`DUPLICATES : ${duplicates.length} (quarantined in inbox_duplicates/)`);

  const runSummary = {
    finishedAt: new Date().toISOString(),
    dryRun: opts.dryRun,
    scanned: candidates.length,
    acceptedCount: accepted.length,
    autoRegisteredCount: newlyRegisteredStems.length,
    pendingAddedCount: accepted.length - newlyRegisteredStems.length,
    cutoutNewCount: cutoutEligibleStems.length,
    duplicateCount: duplicates.length,
    accepted: accepted.map((e) => ({
      sourceRel: e.sourceRel,
      targetRel: e.targetRel,
      targetName: e.targetName,
      dims: e.dims,
      kind: e.cls.kind,
      kindLabel: e.cls.kindLabel,
      cutoutEligible: e.cls.cutoutEligible,
      registered: Boolean(e.registration?.registered),
      mode: e.registration?.mode || "pending-classification",
      charId: e.registration?.charId || null,
      members: e.registration?.members || e.cls.members || [],
    })),
    duplicates,
  };
  fs.writeFileSync(LAST_RUN_JSON, JSON.stringify(runSummary, null, 2) + "\n", "utf8");
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error("[INBOX ERROR]", err);
    process.exit(1);
  });
}
