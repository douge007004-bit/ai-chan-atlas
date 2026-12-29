import fs from "node:fs";
import { createHash } from "node:crypto";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { buildWebpAssets, walkImageFiles } from "./build_webp_assets.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");
const repo = path.join(root, ".atlas-publish", "repo");

const MAX_REPO_MB = 900;
const BATCH_SPLIT_THRESHOLD_BYTES = 80 * 1024 * 1024;
const BATCH_TARGET_BYTES = 68 * 1024 * 1024;
const LIVE_SITE_URL = "https://douge007004-bit.github.io/ai-chan-atlas/";
const REPO_URL = "https://github.com/douge007004-bit/ai-chan-atlas";

const args = new Set(process.argv.slice(2));
const DRY_RUN = args.has("--dry-run");
const COMMIT_ONLY = args.has("--commit-only");
const NO_PUSH = args.has("--no-push") || DRY_RUN || COMMIT_ONLY;

const GIT_AUTHOR = [
  "-c", "user.name=douge007004-bit",
  "-c", "user.email=343838255+douge007004-bit@users.noreply.github.com"
];

const CSP_META =
  '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'self\'; style-src \'self\' \'unsafe-inline\'; img-src \'self\' data:; frame-src https://player.bilibili.com; connect-src \'self\'; base-uri \'none\'; form-action \'none\'">';

const PUBLIC_MODULES = [
  "modules/shared-utils.js",
  "modules/taxonomy.js",
  "modules/artwork-gallery.js",
  "modules/artwork-library.js",
  "modules/lightbox-pro.js",
  "modules/compare.js",
  "modules/character-page.js",
  "modules/artist-timeline.js",
  "modules/relation-graph.js",
  "modules/home-curations.js",
  "modules/admin-workbench.js"
];

const CODE_COPY_LIST = [
  "LICENSE",
  "app.js",
  "styles.css",
  ...PUBLIC_MODULES,
  "cutout-check.css",
  "cutout-check.js",
  "package.json",
  "package-lock.json",
  "assets/icon.svg",
  "assets/placeholder.svg",
  "启动AI娘图谱.bat",
  "停止AI娘图谱.bat",
  "一键更新.bat",
  "scripts/local_server.mjs",
  "scripts/local_server.test.mjs",
  "scripts/run_tests.mjs",
  "scripts/atlas_regression.test.mjs",
  "scripts/watch_manual_cutouts.mjs",
  "scripts/ingest_inbox.mjs",
  "scripts/ingest_inbox.py",
  "scripts/cutout_anime.py",
  "scripts/cutout-check.template.html",
  "scripts/requirements-cutout.txt",
  "scripts/crop_memes.py",
  "scripts/cleanup_orphans.mjs",
  "scripts/taxonomy_engine.mjs",
  "scripts/sync_atlas.mjs",
  "scripts/sync_atlas.ps1",
  "scripts/check_atlas.mjs",
  "scripts/build_webp_assets.mjs",
  "scripts/build_webp_assets.test.mjs",
  "scripts/one_click_update.mjs"
];

const LEGACY_PUBLIC_REMOVE_LIST = [
  "同步到GitHub.bat",
  "MISSING.md",
  "MANUAL-IMAGES.md",
  "ASSETS.md",
  "SOURCES.md",
  "manual-images.js",
  "assets/UPSTREAM.tsv",
  "assets/SHA256SUMS",
  "data/local-media.js",
  "data/manual-images.json",
  "data/media-files.txt",
  "scripts/check.mjs",
  "scripts/publish_github.mjs",
  "scripts/sync_public.mjs",
  "scripts/public_catalog.mjs",
  "scripts/public_catalog.test.mjs"
];

const STATS_START_MARKER = "<!-- atlas-stats:start -->";
const STATS_END_MARKER = "<!-- atlas-stats:end -->";

function buildAtlasStatsTable(data) {
  const characters = data.characters || [];
  const allVariants = characters.flatMap(c => c.variants || []);
  const uniqArtCount = new Set(allVariants.map(v => v.file).filter(Boolean)).size;
  const uniqCutoutCount = new Set(allVariants.map(v => v.cutoutFile).filter(Boolean)).size;
  const lineageCount = new Set(characters.map(c => c.lineage).filter(Boolean)).size;
  const couplesCount = (data.couples || []).length;
  const memes = data.memes || [];
  const memeImagesCount = memes.flatMap(m => (Array.isArray(m.images) && m.images.length ? m.images : [m.file])).filter(Boolean).length;
  const derivativesCount = (data.derivatives || []).length;
  const realistic3dCount = (data.realistic3d || []).length;
  const comics = data.comics || [];
  const comicPagesCount = comics.reduce((sum, c) => sum + ((c.pages && c.pages.length) || 0), 0);
  const videosCount = (data.videos || []).length;

  return [
    STATS_START_MARKER,
    "| 分区 | 收录规模 | 说明 |",
    "| --- | --- | --- |",
    `| 角色图鉴 | **${characters.length}** 组角色 / **${uniqArtCount}** 张不同图片 | 共 ${allVariants.length} 条档案记录，覆盖 ${lineageCount} 个谱系，多角色共用图片在总数中只计一次 |`,
    `| 去背透明立绘 | **${uniqCutoutCount}** 张 | 角色档案使用的原生透明图与纯白底精修去背图，保留完整 Alpha 通道 |`,
    `| CP 互动 | **${couplesCount}** 组 | 热门双人同框、家族组合与社区联动档案 |`,
    `| 表情包 | **${memes.length}** 组 / **${memeImagesCount}** 张 | 支持按关联角色与关键词快速筛选 |`,
    `| AI 衍生文化 | **${derivativesCount}** 件 | 包括 FUMO 周边、桌宠、手办与角色空间 |`,
    `| 真人立体 | **${realistic3dCount}** 组 | 写实人像、Cosplay 与 3D 渲染作品 |`,
    `| 同人漫画 | **${comics.length}** 部 / **${comicPagesCount}** 页 | 支持分话阅读、键盘翻页与阅读进度记忆 |`,
    `| AI 娘视频 | **${videosCount}** 部 | 收录 ZipZipPipe 合集、番外与联合共创等精选 B 站视频，支持站内播放与按角色筛选 |`,
    STATS_END_MARKER
  ].join("\n");
}

function injectStatsTable(markdownText, statsBlock) {
  const startIdx = markdownText.indexOf(STATS_START_MARKER);
  const endIdx = markdownText.indexOf(STATS_END_MARKER);
  if (startIdx < 0 || endIdx < 0 || endIdx < startIdx) return markdownText;
  return (
    markdownText.slice(0, startIdx) +
    statsBlock +
    markdownText.slice(endIdx + STATS_END_MARKER.length)
  );
}

function toPosix(p) {
  return p.split(path.sep).join("/");
}

function mb(bytes) {
  return (bytes / (1024 * 1024)).toFixed(2);
}

function todayStr() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function readJsonClean(filePath) {
  return JSON.parse(fs.readFileSync(filePath, "utf8").replace(/^\uFEFF/, ""));
}

function runCmd(cwd, program, cmdArgs, options = {}) {
  const res = spawnSync(program, cmdArgs, {
    cwd,
    windowsHide: true,
    encoding: "utf8",
    stdio: options.inherit ? "inherit" : ["ignore", "pipe", "pipe"],
    maxBuffer: 32 * 1024 * 1024
  });
  if (res.error) throw res.error;
  if (!options.allowFail && res.status !== 0) {
    const detail = [res.stdout, res.stderr].filter(Boolean).join("\n").trim();
    throw new Error(`${program} ${cmdArgs[0] || ""} 执行失败（退出码 ${res.status}）${detail ? "\n" + detail : ""}`);
  }
  return res;
}

function git(cmdArgs, options = {}) {
  return runCmd(repo, "git", ["-c", "core.quotePath=false", ...cmdArgs], options);
}

function collectIndexedImages(data) {
  const refs = new Set();
  for (const c of data.characters || []) {
    for (const v of c.variants || []) {
      if (v.file) refs.add(v.file);
    }
  }
  for (const key of ["couples", "memes", "derivatives", "realistic3d", "videos"]) {
    for (const item of data[key] || []) {
      if (item.file) refs.add(item.file);
      for (const img of item.images || []) refs.add(img);
    }
  }
  for (const comic of data.comics || []) {
    if (comic.cover) refs.add(comic.cover);
    for (const page of comic.pages || []) {
      if (page.file) refs.add(page.file);
    }
  }
  return refs;
}

function buildCharMatchers(characters) {
  return (characters || []).map(c => {
    const tokens = new Set();
    const addToken = raw => {
      const t = String(raw || "").trim().toLowerCase();
      if (!t) return;
      tokens.add(t);
      const stripped = t.replace(/娘$/, "").trim();
      if (stripped.length >= 2) tokens.add(stripped);
    };
    addToken(c.id);
    addToken(c.name);
    for (const alias of c.aliases || []) addToken(alias);
    return { id: c.id, name: c.name, tokens: [...tokens] };
  });
}

function matchCharactersByFilename(relPath, matchers) {
  const lower = relPath.toLowerCase();
  const baseNoExt = path.posix.parse(lower).name;
  const parts = new Set(baseNoExt.split(/[^a-z0-9\u4e00-\u9fff]+/i).filter(Boolean));
  const hits = [];
  for (const m of matchers) {
    for (const tok of m.tokens) {
      const isAscii = /^[a-z0-9-]+$/.test(tok);
      if (isAscii) {
        if (parts.has(tok) || (tok.length >= 4 && baseNoExt.includes(tok))) {
          hits.push(m);
          break;
        }
      } else if (tok.length >= 2 && baseNoExt.includes(tok)) {
        hits.push(m);
        break;
      }
    }
  }
  return hits;
}

function stripRemoteUrl(node) {
  if (Array.isArray(node)) return node.map(stripRemoteUrl);
  if (node && typeof node === "object") {
    const out = {};
    for (const [k, v] of Object.entries(node)) {
      if (k === "remoteUrl") continue;
      out[k] = stripRemoteUrl(v);
    }
    return out;
  }
  return node;
}

function registerNewLocalImages(data, unindexedRelPaths) {
  if (!unindexedRelPaths.length) return [];
  const matchers = buildCharMatchers(data.characters);
  const charsById = new Map((data.characters || []).map(c => [c.id, c]));
  const existingCoupleIds = new Set((data.couples || []).map(x => x.id));
  const existingDerivIds = new Set((data.derivatives || []).map(x => x.id));
  const added = [];

  for (const rel of unindexedRelPaths) {
    const stem = path.posix.parse(rel).name;
    const matched = matchCharactersByFilename(rel, matchers);

    if (matched.length === 1 && charsById.has(matched[0].id)) {
      const ch = charsById.get(matched[0].id);
      ch.variants = ch.variants || [];
      ch.variants.push({
        label: `新增立绘 · ${stem}`,
        creator: "本地新增",
        file: rel,
        sourceUrl: ""
      });
      added.push({ file: rel, target: `角色 ${ch.name}` });
    } else if (matched.length >= 2) {
      data.couples = data.couples || [];
      const memberIds = matched.map(m => m.id);
      const memberNames = matched.map(m => m.name);
      let cpId = `cp-auto-${memberIds.slice(0, 2).join("-")}-${stem.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 24) || "new"}`;
      let seq = 2;
      while (existingCoupleIds.has(cpId)) cpId = `${cpId}-${seq++}`;
      existingCoupleIds.add(cpId);
      data.couples.push({
        id: cpId,
        title: `${memberNames.slice(0, 3).join(" × ")} 同框`,
        subtitle: memberNames.join(" × "),
        tag: memberIds.length >= 3 ? "多人同框群像" : "双人同框原画",
        members: memberIds,
        displayMode: "single-scene",
        images: [rel],
        description: `${memberNames.join("、")} 的本地新增同框作品。`,
        sourceLabel: "本地原图",
        sourceUrl: ""
      });
      added.push({ file: rel, target: `CP 互动 ${memberNames.join(" × ")}` });
    } else {
      data.derivatives = data.derivatives || [];
      const slug = stem.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 32) || "img";
      let id = `local-new-${slug}`;
      let seq = 2;
      while (existingDerivIds.has(id)) id = `local-new-${slug}-${seq++}`;
      existingDerivIds.add(id);
      data.derivatives.push({
        id,
        title: stem,
        styleType: "新增收录",
        creator: "本地新增",
        characters: [],
        file: rel,
        caption: "通过一键更新脚本自动收录的本地新增衍生作品。",
        sourceLabel: "本地原图",
        sourceUrl: ""
      });
      added.push({ file: rel, target: "AI 衍生文化 · 新增收录" });
    }
  }

  if (added.length > 0 && data.meta) {
    data.meta.updatedAt = todayStr();
  }
  return added;
}

function scanPendingChanges() {
  const imagesDir = path.join(root, "assets", "images");
  const cutoutsDir = path.join(root, "assets", "cutouts");
  const webpRoot = path.join(repo, "assets_webp");

  const localImages = walkImageFiles(imagesDir);
  const localCutouts = walkImageFiles(cutoutsDir);
  const data = readJsonClean(path.join(root, "data", "characters.json"));
  const indexed = collectIndexedImages(data);

  const unindexedImages = [];
  const needWebpImages = [];
  const expectedWebpRel = new Set();
  const cutoutStemSet = new Set(localCutouts.map(abs => path.parse(abs).name.toLowerCase()));
  const seenThumbs = new Set();

  for (const abs of localImages) {
    const relFromRoot = toPosix(path.relative(root, abs));
    if (!indexed.has(relFromRoot)) unindexedImages.push(relFromRoot);

    const relFromImages = toPosix(path.relative(imagesDir, abs));
    const parsed = path.posix.parse(relFromImages);
    const webpRel = parsed.dir ? `${parsed.dir}/${parsed.name}.webp` : `${parsed.name}.webp`;
    expectedWebpRel.add(`images/${webpRel}`);
    const thumbKey = parsed.name.toLowerCase();
    if (!seenThumbs.has(thumbKey)) {
      seenThumbs.add(thumbKey);
      expectedWebpRel.add(`thumbs/${parsed.name}.webp`);
    }
    const webpAbs = path.join(webpRoot, "images", webpRel.replace(/\//g, path.sep));
    const srcStat = fs.statSync(abs);
    if (!fs.existsSync(webpAbs) || fs.statSync(webpAbs).size < 128 || fs.statSync(webpAbs).mtimeMs < srcStat.mtimeMs) {
      needWebpImages.push(relFromRoot);
    }
  }

  const needWebpCutouts = [];
  for (const abs of localCutouts) {
    const stem = path.parse(abs).name;
    expectedWebpRel.add(`cutouts/${stem}.webp`);
    if (!cutoutStemSet.has(stem.toLowerCase()) || !seenThumbs.has(stem.toLowerCase())) {
      seenThumbs.add(stem.toLowerCase());
      expectedWebpRel.add(`thumbs/${stem}.webp`);
    }
    const webpAbs = path.join(webpRoot, "cutouts", `${stem}.webp`);
    const srcStat = fs.statSync(abs);
    if (!fs.existsSync(webpAbs) || fs.statSync(webpAbs).size < 128 || fs.statSync(webpAbs).mtimeMs < srcStat.mtimeMs) {
      needWebpCutouts.push(toPosix(path.relative(root, abs)));
    }
  }

  const orphanWebpFiles = [];
  for (const sub of ["images", "thumbs", "cutouts"]) {
    const subRoot = path.join(webpRoot, sub);
    if (!fs.existsSync(subRoot)) continue;
    for (const fileAbs of walkImageFiles(subRoot)) {
      const rel = toPosix(path.relative(webpRoot, fileAbs));
      if (!expectedWebpRel.has(rel)) orphanWebpFiles.push(rel);
    }
  }

  const inboxDir = path.join(root, "inbox_raw");
  const inboxFiles = fs.existsSync(inboxDir) ? walkImageFiles(inboxDir) : [];

  return {
    totalLocalImages: localImages.length,
    totalLocalCutouts: localCutouts.length,
    unindexedImages,
    needWebpImages,
    needWebpCutouts,
    orphanWebpFiles,
    inboxCount: inboxFiles.length
  };
}

// Cache each published asset by its final bytes (including sanitized data).
// Keep stable file names so older bookmarks and file:// previews still work.
function versionAssets(html) {
  // Localhost and file previews of this bundle also contain only WebP assets.
  html = html.replace("<head>", '<head>\n  <meta name="atlas-assets" content="webp">');
  return html.replace(/(src|href)="(app\.js|styles\.css|data\/characters\.js|modules\/[a-z0-9._-]+\.(?:js|css)|cutout-check\.(?:css|js))(?:\?v=[\w-]+)?"/g,
    (_, attr, file) => {
      const hash = createHash("sha256").update(fs.readFileSync(path.join(repo, file))).digest("hex");
      return `${attr}="${file}?v=${hash.slice(0, 16)}"`;
    });
}

function syncPublicRepoFiles() {
  for (const rel of LEGACY_PUBLIC_REMOVE_LIST) {
    const obsolete = path.join(repo, rel);
    if (fs.existsSync(obsolete)) {
      fs.rmSync(obsolete, { force: true });
    }
  }

  for (const rel of CODE_COPY_LIST) {
    const src = path.join(root, rel);
    if (!fs.existsSync(src)) continue;
    const dst = path.join(repo, rel);
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    const text = fs.readFileSync(src, "utf8").replaceAll("\r\n", "\n");
    fs.writeFileSync(dst, rel.endsWith(".bat") ? text.replaceAll("\n", "\r\n") : text, "utf8");
  }

  // index.html with CSP
  const localIndex = fs.readFileSync(path.join(root, "index.html"), "utf8").replaceAll("\r\n", "\n");
  const repoIndex = localIndex.includes("<!-- atlas-edition -->")
    ? localIndex.replace("<!-- atlas-edition -->", CSP_META)
    : localIndex;

  // Sanitized characters.json & characters.js (strip remoteUrl)
  const localChars = readJsonClean(path.join(root, "data", "characters.json"));
  const pubChars = stripRemoteUrl(localChars);
  const pubCharsJson = JSON.stringify(pubChars, null, 2) + "\n";
  fs.writeFileSync(path.join(repo, "data", "characters.json"), pubCharsJson, "utf8");
  fs.writeFileSync(path.join(repo, "data", "characters.js"), `window.ATLAS_DATA = ${pubCharsJson.trimEnd()};\n`, "utf8");
  fs.writeFileSync(path.join(repo, "index.html"), versionAssets(repoIndex), "utf8");

  // Refresh live statistics block in local README.md & README.public.md -> public repo README.md
  const statsTable = buildAtlasStatsTable(localChars);
  const localReadmePath = path.join(root, "README.md");
  if (fs.existsSync(localReadmePath)) {
    const origLocalReadme = fs.readFileSync(localReadmePath, "utf8").replaceAll("\r\n", "\n");
    const updatedLocalReadme = injectStatsTable(origLocalReadme, statsTable);
    if (updatedLocalReadme !== origLocalReadme) {
      fs.writeFileSync(localReadmePath, updatedLocalReadme, "utf8");
    }
  }
  const publicReadmeSrcPath = path.join(root, "README.public.md");
  if (fs.existsSync(publicReadmeSrcPath)) {
    const origPubReadme = fs.readFileSync(publicReadmeSrcPath, "utf8").replaceAll("\r\n", "\n");
    const updatedPubReadme = injectStatsTable(origPubReadme, statsTable);
    if (updatedPubReadme !== origPubReadme) {
      fs.writeFileSync(publicReadmeSrcPath, updatedPubReadme, "utf8");
    }
    fs.writeFileSync(path.join(repo, "README.md"), updatedPubReadme, "utf8");
  }

  // cutouts.json & cutout_qa.json (with counts) & cutout-check.html
  const cutoutsRaw = fs.readFileSync(path.join(root, "data", "cutouts.json"), "utf8").replaceAll("\r\n", "\n");
  fs.writeFileSync(path.join(repo, "data", "cutouts.json"), cutoutsRaw, "utf8");

  const qa = readJsonClean(path.join(root, "data", "cutout_qa.json"));
  const records = Array.isArray(qa.records) ? qa.records : [];
  const failed = Array.isArray(qa.failed) ? qa.failed : [];
  const skipped = Array.isArray(qa.skipped) ? qa.skipped : [];
  // Pages has no local API. Mirror the offline workbench's manual overrides
  // in the public snapshot without changing the local extraction report.
  const manualDir = path.join(root, "assets", "cutouts-manual");
  if (fs.existsSync(manualDir)) {
    const manual = new Set(fs.readdirSync(manualDir, { withFileTypes: true })
      .filter(e => e.isFile() && /\.png$/i.test(e.name)).map(e => e.name.toLowerCase()));
    for (const row of records) {
      if (manual.has(path.basename(row.cutout).toLowerCase())) row.method = "manual";
    }
  }
  qa.counts = {
    total: records.length,
    birefnet: records.filter(r => r.method && r.method.startsWith("birefnet")).length,
    native: records.filter(r => r.method === "native-rgba").length,
    manual: records.filter(r => r.method === "manual").length,
    failed: failed.length,
    skipped: skipped.length
  };
  fs.writeFileSync(path.join(repo, "data", "cutout_qa.json"), JSON.stringify(qa, null, 2) + "\n", "utf8");

  const tpl = fs.readFileSync(path.join(root, "scripts", "cutout-check.template.html"), "utf8")
    .replaceAll("\r\n", "\n")
    .replace('href="favicon.ico"', 'href="assets/icon.svg"');
  fs.writeFileSync(path.join(repo, "scripts", "cutout-check.template.html"), tpl, "utf8");
  const marker = "/*__QA_PAYLOAD__*/{}";
  if (tpl.split(marker).length === 2) {
    fs.writeFileSync(
      path.join(repo, "cutout-check.html"),
      versionAssets(tpl).replace(marker, () => JSON.stringify(qa).replaceAll("<", "\\u003c")),
      "utf8"
    );
  }

  // Deterministic public .gitignore: allow reviewed public code/data/assets_webp, block raw originals
  const giPath = path.join(repo, ".gitignore");
  const allowFiles = [
    ...CODE_COPY_LIST,
    "README.md",
    "index.html",
    "cutout-check.html",
    "data/characters.json",
    "data/characters.js",
    "data/cutouts.json",
    "data/cutout_qa.json"
  ].sort((a, b) => a.localeCompare(b));
  const giContent = [
    "# Only explicitly reviewed release files belong in the public tree.",
    "*",
    "!/assets/",
    "!/modules/",
    "!/scripts/",
    "!/data/",
    "!/.gitattributes",
    "!/.gitignore",
    ...allowFiles.map(rel => `!/${rel}`),
    "",
    "# Keep original high-res assets local only (never tracked in Git)",
    "/assets/images/",
    "/assets/cutouts/",
    "/assets/thumbs/",
    "/assets/cutouts-manual/",
    "",
    "# Allow optimized WebP assets for GitHub Pages",
    "!/assets_webp/",
    "!/assets_webp/**/",
    "!/assets_webp/**/*.webp",
    ""
  ].join("\n");
  fs.writeFileSync(giPath, giContent, "utf8");

  // Syntax & full data/WebP integrity verification on the public repository
  for (const jsFile of ["app.js", "cutout-check.js", ...PUBLIC_MODULES.filter(f => f.endsWith(".js"))]) {
    runCmd(repo, process.execPath, ["--check", jsFile]);
  }
  runCmd(repo, process.execPath, ["scripts/check_atlas.mjs"]);
}

function measurePublicRepoSize() {
  const tracked = git(["ls-files"]).stdout.replace(/\r?\n+$/, "").split(/\r?\n/).filter(Boolean);
  const statusOut = git(["status", "--porcelain", "-uall"]).stdout.replace(/\r?\n+$/, "");
  const statusLines = statusOut ? statusOut.split(/\r?\n/).filter(Boolean) : [];
  const untracked = statusLines
    .filter(l => l.startsWith("?? "))
    .map(l => l.slice(3).replace(/^"|"$/g, ""));

  const allFiles = new Set([...tracked, ...untracked]);
  const leakedRaw = [...allFiles].filter(f => /^assets\/(images|cutouts|thumbs)\//.test(f));
  let totalBytes = 0;
  for (const rel of allFiles) {
    const abs = path.join(repo, rel);
    if (fs.existsSync(abs) && fs.statSync(abs).isFile()) {
      totalBytes += fs.statSync(abs).size;
    }
  }
  return {
    fileCount: allFiles.size,
    totalBytes,
    totalMB: totalBytes / (1024 * 1024),
    leakedRaw,
    statusLines
  };
}

function parsePorcelainPaths(statusLines) {
  const paths = [];
  for (const line of statusLines) {
    if (!line || line.length < 4) continue;
    let filePath = line.slice(3);
    if (filePath.includes(" -> ")) filePath = filePath.split(" -> ").pop();
    filePath = filePath.replace(/^"|"$/g, "").trim();
    if (filePath) paths.push(filePath);
  }
  return [...new Set(paths)];
}

function commitChangesInBatches(statusLines, addedCount) {
  const changedPaths = parsePorcelainPaths(statusLines);
  if (!changedPaths.length) return [];

  const totalBytes = changedPaths.reduce((sum, rel) => {
    const abs = path.join(repo, rel);
    return sum + (fs.existsSync(abs) && fs.statSync(abs).isFile() ? fs.statSync(abs).size : 0);
  }, 0);

  const commits = [];
  const stageAndCommit = (files, msg) => {
    for (let i = 0; i < files.length; i += 100) {
      git(["add", "-A", "--", ...files.slice(i, i + 100)]);
    }
    const staged = git(["diff", "--cached", "--name-only"]).stdout.trim();
    if (!staged) return;
    git([...GIT_AUTHOR, "commit", "-m", msg]);
    commits.push({
      sha: git(["rev-parse", "HEAD"]).stdout.trim(),
      shortSha: git(["rev-parse", "--short", "HEAD"]).stdout.trim(),
      msg
    });
  };

  if (totalBytes <= BATCH_SPLIT_THRESHOLD_BYTES) {
    const msg = addedCount > 0
      ? `sync: 增量新增 ${addedCount} 张图片并同步本地与线上索引`
      : "sync: 更新网站代码、WebP 资源与线上索引";
    stageAndCommit(changedPaths, msg);
    return commits;
  }

  // Large update: commit code/data first, then split WebP assets into ~68 MB batches
  const nonWebp = changedPaths.filter(p => !p.startsWith("assets_webp/"));
  const webpFiles = changedPaths.filter(p => p.startsWith("assets_webp/")).sort();

  const batches = [];
  let cur = [...nonWebp];
  let curBytes = cur.reduce((s, rel) => {
    const abs = path.join(repo, rel);
    return s + (fs.existsSync(abs) && fs.statSync(abs).isFile() ? fs.statSync(abs).size : 0);
  }, 0);

  for (const rel of webpFiles) {
    const abs = path.join(repo, rel);
    const sz = fs.existsSync(abs) ? fs.statSync(abs).size : 0;
    if (cur.length > 0 && curBytes + sz > BATCH_TARGET_BYTES) {
      batches.push(cur);
      cur = [];
      curBytes = 0;
    }
    cur.push(rel);
    curBytes += sz;
  }
  if (cur.length > 0) batches.push(cur);

  batches.forEach((files, idx) => {
    const msg = addedCount > 0
      ? `sync: 增量新增 ${addedCount} 张图片（第 ${idx + 1}/${batches.length} 批）`
      : `sync: 同步 WebP 资源与索引（第 ${idx + 1}/${batches.length} 批）`;
    stageAndCommit(files, msg);
  });
  return commits;
}

function pushCommitsToGithub() {
  // Fetch remote head to ensure fast-forward push
  git(["fetch", "--quiet", "origin", "main"]);
  const remoteHead = git(["rev-parse", "origin/main"]).stdout.trim();
  const localHead = git(["rev-parse", "HEAD"]).stdout.trim();

  if (remoteHead === localHead) {
    return { pushed: false, upToDate: true, head: localHead, pushedCount: 0 };
  }

  // Ensure origin/main is an ancestor of local HEAD
  const ancestorCheck = git(["merge-base", "--is-ancestor", remoteHead, localHead], { allowFail: true });
  if (ancestorCheck.status !== 0) {
    throw new Error("GitHub 远端 main 分支存在本地没有的新提交，为避免覆盖已停止推送，请先核对远端变更。");
  }

  const pendingShas = git(["rev-list", "--reverse", `${remoteHead}..${localHead}`])
    .stdout.trim().split(/\r?\n/).filter(Boolean);

  for (let i = 0; i < pendingShas.length; i++) {
    const sha = pendingShas[i];
    const isLast = i === pendingShas.length - 1;
    const refspec = isLast ? "main" : `${sha}:refs/heads/main`;
    console.log(`  正在推送第 ${i + 1}/${pendingShas.length} 批（${sha.slice(0, 7)}）...`);
    let ok = false;
    let lastErr = "";
    for (let attempt = 1; attempt <= 3; attempt++) {
      const res = git(["-c", "http.postBuffer=524288000", "push", "--progress", "origin", refspec], { allowFail: true });
      if (res.status === 0) {
        ok = true;
        break;
      }
      lastErr = (res.stderr || res.stdout || "").trim();
      console.log(`  第 ${attempt} 次推送失败，正在重试...`);
    }
    if (!ok) {
      throw new Error(`第 ${i + 1}/${pendingShas.length} 批推送失败（连续尝试 3 次）：\n${lastErr}`);
    }
  }

  // Verify remote HEAD matches local HEAD
  const verifiedRemote = git(["ls-remote", "origin", "refs/heads/main"]).stdout.trim().split(/\s+/)[0];
  if (verifiedRemote !== localHead) {
    throw new Error(`推送后核对不一致：本地为 ${localHead.slice(0, 7)}，远端为 ${(verifiedRemote || "未知").slice(0, 7)}`);
  }

  return { pushed: true, upToDate: false, head: localHead, pushedCount: pendingShas.length };
}

async function main() {
  console.log("================================================");
  console.log("  AI 娘图谱 · 本地与线上同时一键更新");
  console.log("================================================");
  if (DRY_RUN) console.log("当前模式：只读演练（--dry-run，不修改文件、不推送）");
  else if (NO_PUSH) console.log("当前模式：本地同步与检查（--no-push，不执行 Git 提交和推送）");
  console.log("");

  if (!fs.existsSync(path.join(repo, ".git"))) {
    throw new Error("未找到发布仓库目录 .atlas-publish/repo，请先确认项目目录完整。");
  }

  // Step 1: Scan local originals (read-only)
  console.log("[1/5] 正在扫描本地原图目录（只读，绝不修改或删除原图）...");
  const scan = scanPendingChanges();
  console.log(`  本地原图：${scan.totalLocalImages} 张 | 去背图：${scan.totalLocalCutouts} 张`);
  console.log(`  待入库新图：${scan.unindexedImages.length} 张 | 待转 WebP 正图：${scan.needWebpImages.length} 张 | 待转去背图：${scan.needWebpCutouts.length} 张 | 待清理孤儿 WebP：${scan.orphanWebpFiles.length} 个`);
  if (scan.inboxCount > 0) {
    console.log(`  提示：inbox_raw 目录中还有 ${scan.inboxCount} 张待处理图片，如需查重入库可打开网页端「收件箱 / 待认领」。`);
  }

  // Step 2: Register unindexed local images & run local sync_atlas.mjs
  let autoRegistered = [];
  if (!DRY_RUN) {
    console.log("");
    console.log("[2/5] 正在更新本地网站数据索引与本地缩略图...");
    if (scan.unindexedImages.length > 0) {
      const localData = readJsonClean(path.join(root, "data", "characters.json"));
      autoRegistered = registerNewLocalImages(localData, scan.unindexedImages);
      if (autoRegistered.length > 0) {
        fs.writeFileSync(path.join(root, "data", "characters.json"), JSON.stringify(localData, null, 2) + "\n", "utf8");
        for (const item of autoRegistered) {
          console.log(`  + 自动收录：${item.file} -> ${item.target}`);
        }
      }
    }
    runCmd(root, process.execPath, ["scripts/sync_atlas.mjs"], { inherit: false });
    console.log("  本地索引 data/characters.json 与 data/characters.js 已同步完成。");
  } else {
    console.log("");
    console.log("[2/5] 演练模式：跳过本地索引写入。");
  }

  // Step 3: Incremental WebP conversion & online catalog sync
  let webpRes = null;
  if (!DRY_RUN) {
    console.log("");
    console.log("[3/5] 正在增量转换新增/改动图片为线上 WebP（已转换的自动跳过）...");
    webpRes = await buildWebpAssets({
      srcRoot: root,
      outRoot: path.join(repo, "assets_webp"),
      concurrency: 4,
      force: false,
      log: msg => console.log("  " + msg)
    });
    const orphanNote = webpRes.removedOrphans.length > 0 ? `，清理孤儿 ${webpRes.removedOrphans.length} 个` : "";
    console.log(
      `  WebP 增量完成：新转换 ${webpRes.totalConverted} 个（正图 ${webpRes.images.converted}、去背 ${webpRes.cutouts.converted}、缩略图 ${webpRes.thumbs.converted}），跳过 ${webpRes.totalSkipped} 个${orphanNote}，当前总大小 ${mb(webpRes.totalOutBytes)} MB。`
    );
    syncPublicRepoFiles();
    console.log("  线上索引、README、质检页与前端代码已同步并通过元数据校验。");
  } else {
    console.log("");
    console.log("[3/5] 演练模式：跳过 WebP 转换与线上文件写入。");
  }

  // Step 4: Safety check on online repo size (< 900 MB) and zero raw assets
  console.log("");
  console.log(`[4/5] 正在检查线上仓库总大小与原图隔离安全（上限 ${MAX_REPO_MB} MB）...`);
  const sizeCheck = measurePublicRepoSize();
  console.log(`  线上仓库文件总数：${sizeCheck.fileCount} 个 | 总大小：${sizeCheck.totalMB.toFixed(2)} MB / ${MAX_REPO_MB} MB`);
  if (sizeCheck.leakedRaw.length > 0) {
    throw new Error(`安全拦截：检测到 ${sizeCheck.leakedRaw.length} 个原图文件被列入 Git 追踪，已停止推送！示例：${sizeCheck.leakedRaw[0]}`);
  }
  if (sizeCheck.totalMB > MAX_REPO_MB) {
    throw new Error(`安全拦截：线上仓库总大小 ${sizeCheck.totalMB.toFixed(2)} MB 已超过 ${MAX_REPO_MB} MB 安全上限（GitHub Pages 上限 1 GB），已停止推送！`);
  }
  console.log("  安全检查通过：零原图泄漏，体积处于安全范围内。");

  // Step 5: Git add, commit, push
  console.log("");
  let pushSummary = "已跳过推送（测试模式）";
  let latestHead = git(["rev-parse", "--short", "HEAD"]).stdout.trim();
  let newCommits = [];

  if (!DRY_RUN && (COMMIT_ONLY || !NO_PUSH)) {
    console.log(COMMIT_ONLY ? "[5/5] 正在生成本地提交（--commit-only，暂不推送）..." : "[5/5] 正在提交并推送到 GitHub...");
    const addedImageCount = Math.max(autoRegistered.length, webpRes ? webpRes.images.converted : 0);
    newCommits = commitChangesInBatches(sizeCheck.statusLines, addedImageCount);
    if (newCommits.length > 0) {
      console.log(`  已生成 ${newCommits.length} 个本地提交：${newCommits.map(c => c.shortSha).join(", ")}`);
    }
    if (!NO_PUSH) {
      const pushRes = pushCommitsToGithub();
      latestHead = pushRes.head.slice(0, 7);
      if (pushRes.upToDate) {
        pushSummary = "无需推送（本地与 GitHub 已完全一致）";
      } else {
        pushSummary = `推送成功（共推送 ${pushRes.pushedCount} 个提交，最新提交 ${latestHead}）`;
      }
    } else {
      latestHead = git(["rev-parse", "--short", "HEAD"]).stdout.trim();
      const aheadCount = git(["rev-list", "--count", "origin/main..HEAD"], { allowFail: true }).stdout.trim() || "0";
      pushSummary = `已在本地提交，等待确认后推送（本地领先远端 ${aheadCount} 个提交，最新提交 ${latestHead}）`;
    }
  } else {
    const pendingFiles = parsePorcelainPaths(sizeCheck.statusLines).length;
    const aheadCount = git(["rev-list", "--count", "origin/main..HEAD"], { allowFail: true }).stdout.trim() || "0";
    console.log(`[5/5] 已按参数跳过推送（当前待提交改动 ${pendingFiles} 个文件，本地领先远端 ${aheadCount} 个提交）。`);
  }

  // Final Chinese summary
  const newlyAddedTotal = Math.max(
    autoRegistered.length,
    webpRes ? webpRes.images.converted : scan.needWebpImages.length
  );
  console.log("");
  console.log("================================================");
  console.log("  更新完成汇总");
  console.log("================================================");
  console.log(`  本地原图总数：${scan.totalLocalImages} 张原图、${scan.totalLocalCutouts} 张去背图（全部原样保留）`);
  console.log(`  本次新增/改动图片：${newlyAddedTotal} 张（自动入库 ${autoRegistered.length} 张）`);
  if (webpRes) {
    console.log(`  增量转换 WebP：新转 ${webpRes.totalConverted} 个，跳过 ${webpRes.totalSkipped} 个，线上图库 ${mb(webpRes.totalOutBytes)} MB`);
  }
  console.log(`  线上仓库总大小：${sizeCheck.totalMB.toFixed(2)} MB / ${MAX_REPO_MB} MB（安全）`);
  console.log(`  GitHub 推送结果：${pushSummary}`);
  console.log(`  线上网站地址：${LIVE_SITE_URL}`);
  console.log(`  GitHub 仓库：${REPO_URL}/commit/${latestHead}`);
  console.log("================================================");
}

main().catch(err => {
  console.error("");
  console.error("================================================");
  console.error("  更新未能完成，请查看以下原因：");
  console.error("================================================");
  console.error("  " + (err?.message || String(err)));
  console.error("");
  console.error("  提示：你的本地原图未被修改或删除，排查原因后可再次双击「一键更新.bat」重试。");
  console.error("================================================");
  process.exitCode = 1;
});
