import http from "node:http";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { pipeline } from "node:stream/promises";
import { promisify } from "node:util";
import { gzip } from "node:zlib";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = fs.realpathSync.native(path.resolve(__dirname, ".."));
const MANUAL_DIR = path.join(ROOT, "assets", "cutouts-manual");
const INBOX_RAW_DIR = path.join(ROOT, "inbox_raw");
const INBOX_DUP_DIR = path.join(ROOT, "inbox_duplicates");
const DATA_JSON = path.join(ROOT, "data", "characters.json");
const OVERRIDES_JSON = path.join(ROOT, "data", "taxonomy_overrides.json");
const BACKUPS_DIR = path.join(ROOT, "data", "backups");
const PENDING_JSON = path.join(ROOT, "data", "inbox_pending.json");
const LAST_RUN_JSON = path.join(ROOT, "data", "inbox_last_run.json");
const WATCHLIST_JSON = path.join(ROOT, "data", "sources_watchlist.json");
const FINGERPRINTS_JSON = path.join(ROOT, "data", "image_fingerprints.json");
const DUP_REPORT_JSON = path.join(INBOX_DUP_DIR, "dedup_report_latest.json");

const SYNC_SCRIPT = path.join(ROOT, "scripts", "sync_atlas.mjs");
const CHECK_SCRIPT = path.join(ROOT, "scripts", "check_atlas.mjs");
const INGEST_SCRIPT = path.join(ROOT, "scripts", "ingest_inbox.mjs");
const CUTOUT_SCRIPT = path.join(ROOT, "scripts", "cutout_anime.py");
const PYTHON_EXE = path.join(ROOT, ".venv-cutout", process.platform === "win32" ? "Scripts/python.exe" : "bin/python");

const HOST = "127.0.0.1";
const PORT = Number(process.env.PORT || 8765);
// ATLAS_PREVIEW_ONLY=1 lets QA inspect a real atlas without a startup sync,
// filesystem watchers, directory creation or write APIs.
const READ_ONLY = process.env.ATLAS_PREVIEW_ONLY === "1";
const MAX_JSON_BODY_BYTES = 48 * 1024 * 1024;
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const SAFE_PNG_NAME_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,115}\.png$/;
const SAFE_BACKUP_NAME_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,120}\.json$/;
const IMAGE_EXTS = new Set([".png", ".jpg", ".jpeg", ".webp"]);

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8",
  ".woff2": "font/woff2",
  ".woff": "font/woff"
};

if (!READ_ONLY) {
  fs.mkdirSync(MANUAL_DIR, { recursive: true });
  fs.mkdirSync(INBOX_RAW_DIR, { recursive: true });
  fs.mkdirSync(INBOX_DUP_DIR, { recursive: true });
}

const startedAt = new Date().toISOString();
let lastSyncAt = null;
let lastSyncStatus = "idle";
let lastSyncError = null;
let lastSyncResult = {
  overwritten: [],
  refreshedThumbs: [],
  unmatched: [],
  output: ""
};

let lastIngestAt = null;
let lastIngestStatus = "idle";
let lastIngestError = null;
let lastIngestSummary = null;

function stamp() {
  return new Date().toLocaleTimeString("zh-CN", { hour12: false });
}

function readJsonClean(filePath, fallback = null) {
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8").replace(/^\uFEFF/, ""));
  } catch {
    return fallback;
  }
}

// Cache only the read-only views used by status polling. Mutating jobs always
// load a new object. Include ctime and inode to notice same-size replacements.
function fileVersion(stat) {
  return [stat.ino, stat.size, stat.mtimeNs, stat.ctimeNs].map(n => n.toString(36)).join("-");
}

const statusCache = new Map();
function readStatusJson(filePath) {
  const cached = statusCache.get(filePath);
  const stat = fs.statSync(filePath, { bigint: true, throwIfNoEntry: false });
  if (!stat) {
    statusCache.delete(filePath);
    return null;
  }
  const version = fileVersion(stat);
  if (cached?.version === version) return cached.data;
  const data = readJsonClean(filePath);
  if (data) statusCache.set(filePath, { version, data });
  return data;
}

function listFiles(dir) {
  try {
    return fs.readdirSync(dir, { withFileTypes: true });
  } catch (err) {
    if (!["ENOENT", "ENOTDIR", "EPERM", "EACCES"].includes(err.code)) throw err;
    return [];
  }
}

function listManualPngs() {
  return listFiles(MANUAL_DIR)
    .filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith(".png"))
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b));
}

function snapshotManualPngs() {
  const map = new Map();
  for (const entry of listFiles(MANUAL_DIR)) {
    if (!entry.isFile() || !entry.name.toLowerCase().endsWith(".png")) continue;
    try {
      const st = fs.statSync(path.join(MANUAL_DIR, entry.name));
      if (st.size > 0) {
        map.set(entry.name, `${st.size}:${Math.trunc(st.mtimeMs)}`);
      }
    } catch {
      // Ignore transient write errors
    }
  }
  return map;
}

function walkInboxImages(dir, baseDir = dir) {
  const list = [];
  for (const entry of listFiles(dir)) {
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      list.push(...walkInboxImages(abs, baseDir));
    } else if (entry.isFile()) {
      const ext = path.extname(entry.name).toLowerCase();
      if (!IMAGE_EXTS.has(ext) || entry.name.startsWith(".")) continue;
      try {
        const st = fs.statSync(abs);
        if (st.size > 0) {
          const rel = path.relative(baseDir, abs).split(path.sep).join("/");
          list.push({ rel, size: st.size, mtimeMs: Math.trunc(st.mtimeMs) });
        }
      } catch {
        // Ignore transient write errors
      }
    }
  }
  return list.sort((a, b) => a.rel.localeCompare(b.rel));
}

function snapshotInboxImages() {
  const map = new Map();
  for (const item of walkInboxImages(INBOX_RAW_DIR)) {
    map.set(item.rel, `${item.size}:${item.mtimeMs}`);
  }
  return map;
}

function parseSyncStdout(stdout) {
  const overwritten = [];
  let refreshedThumbs = [];
  let unmatched = [];

  for (const rawLine of stdout.split(/\r?\n/)) {
    const line = rawLine.trim();
    const overrideMatch = line.match(
      /^-\s+(assets\/cutouts-manual\/\S+)\s+->\s+(assets\/cutouts\/\S+)\s+\(thumb:\s+(assets\/thumbs\/\S+)\)$/
    );
    if (overrideMatch) {
      overwritten.push({
        manualFile: overrideMatch[1],
        cutoutFile: overrideMatch[2],
        thumbFile: overrideMatch[3]
      });
      continue;
    }
    if (line.startsWith("REFRESHED THUMBS:")) {
      const rest = line.slice("REFRESHED THUMBS:".length).trim();
      refreshedThumbs = rest ? rest.split(",").map((s) => s.trim()).filter(Boolean) : [];
      continue;
    }
    if (line.startsWith("MANUAL UNMATCHED WARNING:")) {
      const rest = line.slice("MANUAL UNMATCHED WARNING:".length).trim();
      unmatched = rest ? rest.split(",").map((s) => s.trim()).filter(Boolean) : [];
    }
  }

  return { overwritten, refreshedThumbs, unmatched, output: stdout.trim() };
}

function spawnCapture(cmd, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, {
      cwd: ROOT,
      stdio: ["ignore", "pipe", "pipe"]
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString("utf8");
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString("utf8");
    });
    child.on("error", reject);
    child.on("close", (code) => resolve({ code, stdout, stderr }));
  });
}

// Unified serialized queue for sync, inbox ingest, and pending resolution
let syncChain = Promise.resolve();

function enqueueJob(fn) {
  const job = syncChain.then(fn);
  syncChain = job.catch(() => {});
  return job;
}

function runSyncSerialized(triggerReason) {
  return enqueueJob(() => runSync(triggerReason));
}

// Admin jobs already hold the queue. Enqueuing another job inside one would deadlock it.
async function runSync(triggerReason) {
  console.log(`[${stamp()}] Running sync_atlas.mjs (${triggerReason})...`);
  try {
    const { code, stdout, stderr } = await spawnCapture(process.execPath, [SYNC_SCRIPT]);
    lastSyncAt = new Date().toISOString();
    if (code === 0) {
      lastSyncStatus = "ok";
      lastSyncError = null;
      lastSyncResult = parseSyncStdout(stdout);
      if (stdout.trim()) console.log(stdout.trim());
      return {
        syncedAt: lastSyncAt,
        manualFiles: listManualPngs(),
        ...lastSyncResult
      };
    }
    const msg = (stderr || stdout || `sync_atlas.mjs exited with code ${code}`).trim();
    lastSyncStatus = "error";
    lastSyncError = msg;
    console.error(`[${stamp()}] sync_atlas.mjs failed: ${msg}`);
    throw new Error(msg);
  } catch (err) {
    lastSyncAt = new Date().toISOString();
    lastSyncStatus = "error";
    lastSyncError = err.message;
    throw err;
  }
}

async function runIngest(triggerReason) {
  console.log(`[${stamp()}] Running ingest_inbox.mjs (${triggerReason})...`);
  try {
    const { code, stdout, stderr } = await spawnCapture(process.execPath, [INGEST_SCRIPT]);
    lastIngestAt = new Date().toISOString();
    if (stdout.trim()) console.log(stdout.trim());
    if (code === 0) {
      lastIngestStatus = "ok";
      lastIngestError = null;
      const summary = readJsonClean(LAST_RUN_JSON, null);
      lastIngestSummary = summary;
      if (summary && summary.autoRegisteredCount > 0) {
        lastSyncAt = lastIngestAt;
        lastSyncStatus = "ok";
      }
      return {
        ingestedAt: lastIngestAt,
        summary,
        output: stdout.trim()
      };
    }
    const msg = (stderr || stdout || `ingest_inbox.mjs exited with code ${code}`).trim();
    lastIngestStatus = "error";
    lastIngestError = msg;
    console.error(`[${stamp()}] ingest_inbox.mjs failed: ${msg}`);
    throw new Error(msg);
  } catch (err) {
    lastIngestAt = new Date().toISOString();
    lastIngestStatus = "error";
    lastIngestError = err.message;
    throw err;
  }
}

// 1) Integrated manual cutouts folder watcher
let lastSnapshot = snapshotManualPngs();
let debounceTimer = null;

function checkWatcherChanges() {
  const next = snapshotManualPngs();
  const changed = [];
  for (const [name, sig] of next.entries()) {
    if (lastSnapshot.get(name) !== sig) {
      changed.push(name);
    }
  }
  lastSnapshot = next;
  if (changed.length > 0) {
    runSyncSerialized(`watcher:${changed.join(",")}`).catch(() => {});
  }
}

function scheduleWatcherCheck() {
  if (debounceTimer) clearTimeout(debounceTimer);
  debounceTimer = setTimeout(() => {
    debounceTimer = null;
    checkWatcherChanges();
  }, 600);
}

function watchFolder(folder, onChange) {
  function warn(err) {
    console.warn(`[${stamp()}] fs.watch(${path.basename(folder)}) unavailable, using polling fallback:`, err.message);
  }
  try {
    fs.watch(folder, onChange).on("error", warn);
  } catch (err) {
    warn(err);
  }
}

function watchManualCutouts() {
  watchFolder(MANUAL_DIR, (_eventType, filename) => {
    if (!filename || filename.toLowerCase().endsWith(".png")) {
      scheduleWatcherCheck();
    }
  });
  setInterval(() => {
    if (debounceTimer) return;
    const next = snapshotManualPngs();
    for (const [name, sig] of next.entries()) {
      if (lastSnapshot.get(name) !== sig) {
        scheduleWatcherCheck();
        break;
      }
    }
  }, 1500);
}

// 2) Integrated inbox_raw/ real-time watcher with write-stability debounce
let inboxJobs = 0;
let inboxPendingSnapshot = new Map();
let inboxDebounceTimer = null;

// Include file staging in the same queue as ingestion. A long-running scan
// must neither consume the next upload nor queue itself again on each poll.
function enqueueInboxJob(fn) {
  inboxJobs++;
  clearTimeout(inboxDebounceTimer);
  inboxDebounceTimer = null;
  return enqueueJob(fn).finally(() => {
    if (--inboxJobs > 0) return;
    inboxPendingSnapshot = snapshotInboxImages();
    // A corrupt file should not spin up another worker every second. New file
    // events still reset the timer immediately via watchRawInbox.
    if (inboxPendingSnapshot.size) scheduleInboxCheck(lastIngestStatus === "error" ? 15000 : 1100);
  });
}

function snapshotsEqual(a, b) {
  if (a.size !== b.size) return false;
  for (const [k, v] of a.entries()) {
    if (b.get(k) !== v) return false;
  }
  return true;
}

function scheduleInboxCheck(delayMs = 1100) {
  if (inboxJobs) return;
  if (inboxDebounceTimer) clearTimeout(inboxDebounceTimer);
  inboxDebounceTimer = setTimeout(() => {
    inboxDebounceTimer = null;
    if (inboxJobs) return;
    const current = snapshotInboxImages();
    if (current.size === 0) {
      inboxPendingSnapshot = new Map();
      return;
    }
    // Wait until file sizes and mtimes stabilize across two consecutive checks
    if (!snapshotsEqual(current, inboxPendingSnapshot)) {
      inboxPendingSnapshot = current;
      scheduleInboxCheck(900);
      return;
    }
    const files = Array.from(current.keys());
    inboxPendingSnapshot = new Map();
    const reason = `inbox-watcher:${files.slice(0, 3).join(",")}${files.length > 3 ? `+${files.length - 3}` : ""}`;
    enqueueInboxJob(() => runIngest(reason)).catch(() => {});
  }, delayMs);
}

function watchRawInbox() {
  watchFolder(INBOX_RAW_DIR, (_eventType, filename) => {
    if (inboxJobs) return;
    if (!filename || IMAGE_EXTS.has(path.extname(filename).toLowerCase())) {
      scheduleInboxCheck(1100);
    }
  });
  setInterval(() => {
    if (inboxJobs || inboxDebounceTimer) return;
    const current = snapshotInboxImages();
    if (current.size > 0) {
      inboxPendingSnapshot = current;
      scheduleInboxCheck(900);
    }
  }, 2000);
}

function isLoopbackRequest(req) {
  const addr = req.socket?.remoteAddress || "";
  if (addr !== "127.0.0.1" && addr !== "::1" && addr !== "::ffff:127.0.0.1") {
    return false;
  }
  const host = req.headers.host?.toLowerCase();
  const port = req.socket.localPort;
  const suffix = port === 80 ? "" : `:${port}`;
  return host === `127.0.0.1${suffix}` || host === `localhost${suffix}`;
}

function sendJson(res, statusCode, payload) {
  const body = Buffer.from(JSON.stringify(payload), "utf8");
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": body.length,
    "Cache-Control": "no-store, no-cache, must-revalidate"
  });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    const tooLarge = () => {
      chunks.length = 0;
      req.resume();
      reject(Object.assign(new Error("请求超过 48 MiB，请减少本次上传的图片数量或大小"), { statusCode: 413 }));
    };
    if (Number(req.headers["content-length"]) > MAX_JSON_BODY_BYTES) {
      tooLarge();
      return;
    }

    req.on("data", (chunk) => {
      if (total > MAX_JSON_BODY_BYTES) return;
      total += chunk.length;
      if (total > MAX_JSON_BODY_BYTES) {
        tooLarge();
        return;
      }
      chunks.push(chunk);
    });

    req.on("end", () => {
      if (total > MAX_JSON_BODY_BYTES) return;
      if (total === 0) {
        resolve({});
        return;
      }
      try {
        const data = JSON.parse(Buffer.concat(chunks).toString("utf8"));
        if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error();
        resolve(data);
      } catch {
        reject(Object.assign(new Error("Invalid JSON body"), { statusCode: 400 }));
      }
    });

    req.on("error", (err) => reject(err));
  });
}

function validateSafePngFilename(rawName) {
  if (typeof rawName !== "string") return null;
  const trimmed = rawName.trim();
  if (!trimmed || trimmed.includes("/") || trimmed.includes("\\") || trimmed.includes("..")) {
    return null;
  }
  if (!SAFE_PNG_NAME_RE.test(trimmed)) {
    return null;
  }
  return trimmed;
}

function decodePngBase64(rawInput) {
  if (typeof rawInput !== "string" || !rawInput.trim()) {
    return null;
  }
  const cleaned = rawInput
    .trim()
    .replace(/^data:image\/png;base64,/i, "")
    .replace(/\s+/g, "");
  if (!cleaned) return null;
  const buf = Buffer.from(cleaned, "base64");
  if (buf.length < 32 || !buf.subarray(0, 8).equals(PNG_MAGIC)) {
    return null;
  }
  return buf;
}

function sanitizeUploadImageFilename(rawName) {
  if (typeof rawName !== "string") return null;
  const base = path.basename(rawName.trim());
  if (!base || base.includes("..")) return null;
  const ext = path.extname(base).toLowerCase();
  if (!IMAGE_EXTS.has(ext)) return null;
  const rawStem = path.parse(base).name;
  // Keep ASCII, CJK, underscores, hyphens, spaces; strip unsafe path characters
  const safeStem = rawStem
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, "_")
    .replace(/\s+/g, "_")
    .replace(/^\.+/, "")
    .slice(0, 80);
  if (!safeStem) return null;
  return `${safeStem}${ext}`;
}

function detectImageMagic(buf) {
  if (!buf || buf.length < 16) return null;
  if (buf.subarray(0, 8).equals(PNG_MAGIC)) return ".png";
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return ".jpg";
  if (
    buf.subarray(0, 4).toString("ascii") === "RIFF" &&
    buf.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return ".webp";
  }
  return null;
}

function decodeAnyImageBase64(rawInput) {
  if (typeof rawInput !== "string" || !rawInput.trim()) return null;
  const cleaned = rawInput
    .trim()
    .replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/i, "")
    .replace(/\s+/g, "");
  if (!cleaned) return null;
  const buf = Buffer.from(cleaned, "base64");
  const magicExt = detectImageMagic(buf);
  if (!magicExt) return null;
  return { buf, magicExt };
}

function allocateUniqueInDir(dir, filename) {
  const parsed = path.parse(filename);
  let candidate = `${parsed.name}${parsed.ext}`;
  if (!fs.existsSync(path.join(dir, candidate))) return candidate;
  let n = 2;
  while (fs.existsSync(path.join(dir, `${parsed.name}_${n}${parsed.ext}`))) n++;
  return `${parsed.name}_${n}${parsed.ext}`;
}

function pendingImagePath(file) {
  if (typeof file !== "string" || !/^assets\/images\/[^/\\:\0]+$/.test(file)) return null;
  if (!IMAGE_EXTS.has(path.extname(file).toLowerCase())) return null;
  return path.join(ROOT, file);
}

function loadPendingItems() {
  const raw = readStatusJson(PENDING_JSON);
  const items = Array.isArray(raw?.items) ? raw.items : [];
  return items.filter((item) => {
    const abs = pendingImagePath(item?.file);
    return abs && fs.lstatSync(abs, { throwIfNoEntry: false })?.isFile();
  });
}

function loadDuplicateItems() {
  const report = readStatusJson(DUP_REPORT_JSON);
  const reportItems = Array.isArray(report?.items) ? report.items : [];
  const remaining = new Set(listFiles(INBOX_DUP_DIR)
    .filter(entry => entry.isFile() && IMAGE_EXTS.has(path.extname(entry.name).toLowerCase()))
    .map(entry => entry.name));
  const out = [];

  for (const item of reportItems) {
    if (!item || typeof item.quarantinedRel !== "string") continue;
    const base = path.basename(item.quarantinedRel);
    if (!remaining.delete(base)) continue;
    const matchPath = pendingImagePath(`assets/images/${item.matchFile}`);
    out.push({
      ...item,
      quarantinedFile: base,
      quarantinedUrl: `inbox_duplicates/${encodeURIComponent(base)}`,
      matchUrl: matchPath && fs.existsSync(matchPath) ? `assets/images/${encodeURIComponent(item.matchFile)}` : ""
    });
  }

  for (const name of remaining) {
    out.push({
      sourceRel: `inbox_duplicates/${name}`,
      quarantinedRel: `inbox_duplicates/${name}`,
      quarantinedFile: name,
      quarantinedUrl: `inbox_duplicates/${encodeURIComponent(name)}`,
      matchFile: "",
      matchUrl: "",
      reason: "历史隔离重复图",
      hamming: null,
      l1: null,
      newDims: "",
      existingDims: ""
    });
  }
  return out;
}

function buildInboxStatus() {
  const pending = loadPendingItems();
  const duplicates = loadDuplicateItems();
  const data = readStatusJson(DATA_JSON) || {};
  const watchlist = readStatusJson(WATCHLIST_JSON);
  const characters = (data.characters || []).map((c) => ({
    id: c.id,
    name: c.name,
    aliases: c.aliases || [],
    category: c.category || "",
    variantCount: (c.variants || []).length
  }));
  const inboxRawFiles = walkInboxImages(INBOX_RAW_DIR).map((f) => f.rel);
  const watchlistSummary = watchlist
    ? {
        updatedAt: watchlist.updatedAt || "",
        sourcesCount: (watchlist.sources || []).length,
        sources: (watchlist.sources || []).map((s) => ({
          id: s.id,
          type: s.type,
          name: s.name,
          url: s.url,
          lastCheckedAt: s.lastCheckedAt || "",
          lastSeenArtworkId: s.lastSeenArtworkId || null,
          lastSeenFileCount: s.lastSeenFileCount || null,
          enabled: s.enabled !== false
        })),
        targetedGapQueue: watchlist.targetedGapQueue || [],
        ledgerCounts: {
          pixiv: Object.keys(watchlist.processedLedger?.pixivArtworks || {}).length,
          bilibili: Object.keys(watchlist.processedLedger?.bilibiliOpus || {}).length,
          other: (watchlist.processedLedger?.otherUrls || []).length
        }
      }
    : null;

  return {
    pending,
    pendingCount: pending.length,
    duplicates,
    duplicateCount: duplicates.length,
    inboxRawFiles,
    inboxRawCount: inboxRawFiles.length,
    characters,
    characterCount: characters.length,
    coupleCount: (data.couples || []).length,
    watchlist: watchlistSummary,
    lastIngestAt,
    lastIngestStatus,
    lastIngestError,
    lastIngestSummary: readStatusJson(LAST_RUN_JSON) || lastIngestSummary
  };
}

function resolvePendingSerialized(payload) {
  return enqueueJob(async () => {
    const rawFile = typeof payload.file === "string" ? payload.file.trim() : "";
    const mode = typeof payload.mode === "string" ? payload.mode.trim() : "";
    const absFile = pendingImagePath(rawFile);
    if (!absFile) {
      throw Object.assign(new Error("非法文件路径：必须位于 assets/images/ 下"), { statusCode: 400 });
    }
    const baseName = path.basename(rawFile);
    if (!fs.lstatSync(absFile, { throwIfNoEntry: false })?.isFile()) {
      throw Object.assign(new Error(`待认领图片不存在：${rawFile}`), { statusCode: 404 });
    }

    const pendingRaw = readJsonClean(PENDING_JSON, { items: [] });
    const pendingItems = Array.isArray(pendingRaw?.items) ? pendingRaw.items : [];
    const matchedPending = pendingItems.find((it) => it?.file === rawFile);
    if (!matchedPending) {
      throw Object.assign(new Error("这张图片不在待认领列表中，请刷新收件箱"), { statusCode: 409 });
    }
    const remainingPending = pendingItems.filter((it) => it?.file !== rawFile);

    if (mode === "discard") {
      fs.unlinkSync(absFile);
      fs.writeFileSync(
        PENDING_JSON,
        JSON.stringify({ updatedAt: new Date().toISOString(), items: remainingPending }, null, 2) + "\n",
        "utf8"
      );
      // Remove from fingerprint cache cleanly
      const fpData = readJsonClean(FINGERPRINTS_JSON, null);
      if (fpData?.files && fpData.files[baseName]) {
        delete fpData.files[baseName];
        fpData.totalImages = Object.keys(fpData.files).length;
        fpData.updatedAt = new Date().toISOString();
        fs.writeFileSync(FINGERPRINTS_JSON, JSON.stringify(fpData, null, 2) + "\n", "utf8");
      }
      return {
        resolved: { file: `assets/images/${baseName}`, mode: "discard" },
        cutoutRan: false,
        syncedAt: new Date().toISOString(),
        status: buildInboxStatus()
      };
    }

    if (!["cover", "variant", "cp", "group"].includes(mode)) {
      throw Object.assign(new Error("无效的归类类型，仅支持 cover / variant / cp / group / discard"), {
        statusCode: 400
      });
    }

    const data = readJsonClean(DATA_JSON, null);
    if (!data || !Array.isArray(data.characters)) {
      throw Object.assign(new Error("无法读取 data/characters.json"), { statusCode: 500 });
    }
    const charsById = new Map(data.characters.map((c) => [c.id, c]));

    const creator = typeof payload.creator === "string" && payload.creator.trim() ? payload.creator.trim() : "网页收件箱认领";
    const sourceUrl = typeof payload.sourceUrl === "string" ? payload.sourceUrl.trim() : "";
    if (sourceUrl) {
      try {
        if (!["http:", "https:"].includes(new URL(sourceUrl).protocol)) throw new Error();
      } catch {
        throw Object.assign(new Error("原帖链接请填写完整的 HTTP 或 HTTPS 地址"), { statusCode: 400 });
      }
    }
    const note = typeof payload.note === "string" ? payload.note.trim() : "";
    const customLabel = typeof payload.label === "string" ? payload.label.trim() : "";
    const relFile = `assets/images/${baseName}`;
    const stem = path.parse(baseName).name;

    let resolvedInfo = null;
    let shouldCutout = false;

    if (mode === "cover" || mode === "variant") {
      const charId = typeof payload.charId === "string" ? payload.charId.trim() : "";
      const ch = charsById.get(charId);
      if (!ch) {
        throw Object.assign(new Error(`未找到角色 ID：${charId}`), { statusCode: 400 });
      }
      const defaultLbl =
        mode === "cover"
          ? "单人主立绘"
          : matchedPending?.suggestedKind === "solo-sheet"
            ? "三视图设定"
            : matchedPending?.suggestedKind === "solo-scene"
              ? "场景插画"
              : "单人差分立绘";
      const finalLabel = customLabel || (note ? `${defaultLbl} · ${note}` : defaultLbl);
      const variantObj = {
        label: finalLabel,
        creator,
        file: relFile,
        remoteUrl: "",
        sourceUrl
      };
      ch.variants = (ch.variants || []).filter((v) => v.file !== relFile);
      if (mode === "cover") {
        ch.variants.unshift(variantObj);
      } else {
        ch.variants.push(variantObj);
      }
      shouldCutout = Boolean(matchedPending?.cutoutEligible);
      resolvedInfo = { file: relFile, mode, charId: ch.id, charName: ch.name, label: finalLabel };
    } else {
      const rawMembers = Array.isArray(payload.members) ? payload.members : [];
      const validMembers = [...new Set(rawMembers.map((m) => String(m).trim()).filter((id) => charsById.has(id)))];
      if (mode === "cp" && validMembers.length < 2) {
        throw Object.assign(new Error("双人 CP 同框至少需要选择 2 位已有角色"), { statusCode: 400 });
      }
      if (mode === "group" && validMembers.length < 1) {
        throw Object.assign(new Error("多人合照至少需要关联 1 位核心出镜角色"), { statusCode: 400 });
      }
      const memberNames = validMembers.map((id) => charsById.get(id).name);
      const isCp = mode === "cp";
      const cpId = `${isCp ? "cp" : "group"}-${validMembers[0]}-${Date.now().toString(36).slice(-4)}`;
      const title =
        customLabel ||
        (isCp ? `${memberNames[0]} × ${memberNames[1]} 同框` : `${memberNames.slice(0, 3).join(" / ")} 同框群像`);
      const subtitle = memberNames.join(" × ");
      const desc =
        note ||
        `${memberNames.join("、")} 的${isCp ? "双人 CP 同框" : "多人同框群像"}插画，通过网页收件箱认领归档，保留完整原图不做去背。`;

      data.couples = data.couples || [];
      data.couples.push({
        id: cpId,
        title,
        subtitle,
        tag: isCp ? "双人同框原画" : "多人同框群像",
        members: validMembers,
        displayMode: "single-scene",
        images: [relFile],
        description: desc,
        sourceLabel: sourceUrl ? "查看原帖出处" : "网页收件箱归档",
        sourceUrl
      });

      const variantLabel = `${isCp ? "双人同框" : "多人同框群像"} ${title}`;
      const attachTargets = isCp ? validMembers.slice(0, 2) : validMembers.slice(0, 1);
      for (const id of attachTargets) {
        const ch = charsById.get(id);
        if (!(ch.variants || []).some((v) => v.file === relFile)) {
          ch.variants.push({
            label: variantLabel,
            creator,
            file: relFile,
            remoteUrl: "",
            sourceUrl
          });
        }
      }
      shouldCutout = false;
      resolvedInfo = { file: relFile, mode, coupleId: cpId, members: validMembers, title };
    }

    data.meta = data.meta || {};
    data.meta.updatedAt = new Date().toISOString().slice(0, 10);
    fs.writeFileSync(DATA_JSON, JSON.stringify(data, null, 2) + "\n", "utf8");
    fs.writeFileSync(
      PENDING_JSON,
      JSON.stringify({ updatedAt: new Date().toISOString(), items: remainingPending }, null, 2) + "\n",
      "utf8"
    );

    let cutoutRan = false;
    let syncDone = false;
    if (shouldCutout && fs.existsSync(PYTHON_EXE) && fs.existsSync(CUTOUT_SCRIPT)) {
      console.log(`[${stamp()}] Running incremental cutout_anime.py --only ${stem} ...`);
      const cutRes = await spawnCapture(PYTHON_EXE, [CUTOUT_SCRIPT, "--only", stem]);
      if (cutRes.stdout.trim()) console.log(cutRes.stdout.trim());
      if (cutRes.code === 0) {
        cutoutRan = true;
        syncDone = true;
        lastSyncAt = new Date().toISOString();
        lastSyncStatus = "ok";
        lastSyncError = null;
      } else {
        console.warn(`[${stamp()}] cutout_anime.py exited with ${cutRes.code}, falling back to sync_atlas.mjs`);
      }
    }

    if (!syncDone) {
      console.log(`[${stamp()}] Running sync_atlas.mjs (resolve-pending:${baseName})...`);
      const syncRes = await spawnCapture(process.execPath, [SYNC_SCRIPT]);
      lastSyncAt = new Date().toISOString();
      if (syncRes.code !== 0) {
        const msg = (syncRes.stderr || syncRes.stdout || `sync_atlas.mjs exited with ${syncRes.code}`).trim();
        lastSyncStatus = "error";
        lastSyncError = msg;
        throw new Error(msg);
      }
      lastSyncStatus = "ok";
      lastSyncError = null;
      lastSyncResult = parseSyncStdout(syncRes.stdout);
      if (syncRes.stdout.trim()) console.log(syncRes.stdout.trim());
    }

    return {
      resolved: resolvedInfo,
      cutoutRan,
      syncedAt: lastSyncAt,
      status: buildInboxStatus()
    };
  });
}

function readOverridesSafe() {
  const base = readJsonClean(OVERRIDES_JSON, null);
  return {
    schemaVersion: 1,
    description: base?.description || "人工确认的分类、多维标签、角色形态树与画师资料覆盖账本。",
    works: base?.works && typeof base.works === "object" ? base.works : {},
    formTrees: base?.formTrees && typeof base.formTrees === "object" ? base.formTrees : {},
    characters: base?.characters && typeof base.characters === "object" ? base.characters : {},
    artists: base?.artists && typeof base.artists === "object" ? base.artists : {}
  };
}

function writeJsonAtomic(filePath, obj) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(obj, null, 2) + "\n", "utf8");
  fs.renameSync(tmp, filePath);
}

function createAutoBackup(tag = "auto") {
  fs.mkdirSync(BACKUPS_DIR, { recursive: true });
  const now = new Date();
  const ts = now.toISOString().replace(/[:.]/g, "-").replace("T", "_").slice(0, 23);
  const safeTag = String(tag || "auto").replace(/[^A-Za-z0-9_-]+/g, "-").slice(0, 32) || "auto";
  const name = `snapshot-${ts}-${safeTag}.json`;
  const targetAbs = path.join(BACKUPS_DIR, name);
  const snapshot = {
    schemaVersion: 1,
    createdAt: now.toISOString(),
    reason: tag,
    charactersData: readJsonClean(DATA_JSON, {}),
    taxonomyOverrides: readOverridesSafe()
  };
  writeJsonAtomic(targetAbs, snapshot);

  // Keep the most recent 30 automatic snapshots (never deleting pre-upgrade baseline backups).
  const autoFiles = fs.readdirSync(BACKUPS_DIR, { withFileTypes: true })
    .filter(e => e.isFile() && /^snapshot-.*\.json$/.test(e.name))
    .map(e => ({ name: e.name, mtime: fs.statSync(path.join(BACKUPS_DIR, e.name)).mtimeMs }))
    .sort((a, b) => b.mtime - a.mtime);
  for (const old of autoFiles.slice(30)) {
    try { fs.unlinkSync(path.join(BACKUPS_DIR, old.name)); } catch {}
  }
  return { filename: name, createdAt: snapshot.createdAt, reason: tag };
}

function listBackups() {
  if (!fs.existsSync(BACKUPS_DIR)) return [];
  return fs.readdirSync(BACKUPS_DIR, { withFileTypes: true })
    .filter(e => e.isFile() && SAFE_BACKUP_NAME_RE.test(e.name))
    .map(e => {
      const abs = path.join(BACKUPS_DIR, e.name);
      const st = fs.statSync(abs);
      let reason = "";
      let kind = "legacy";
      try {
        const parsed = readJsonClean(abs, null);
        if (parsed && parsed.charactersData) {
          kind = "snapshot";
          reason = parsed.reason || "";
        } else if (parsed && Array.isArray(parsed.characters)) {
          kind = "characters-only";
          reason = "纯角色数据备份";
        }
      } catch {}
      return {
        filename: e.name,
        bytes: st.size,
        modifiedAt: st.mtime.toISOString(),
        kind,
        reason
      };
    })
    .sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt));
}

function invalidEdit(message, statusCode = 400) {
  throw Object.assign(new Error(message), { statusCode });
}

const TAG_KEYS = ["source", "form", "outfit", "festival", "composition", "framing", "background", "style", "usage"];
const ART_TYPES = "base early model alternate outfit festive chibi turnaround reference costume scene wallpaper poster closeup duo family group tribute".split(" ");

function validateWorkFields(body) {
  if (body.artType && !ART_TYPES.includes(body.artType)) invalidEdit("不支持的作品分类");
  if (body.reviewStatus && !["needs_review", "verified", "inferred"].includes(body.reviewStatus)) invalidEdit("不支持的核实状态");
  if (body.creator !== undefined && (typeof body.creator !== "string" || !body.creator.trim() || body.creator.length > 300)) invalidEdit("请填写有效署名");
  if (body.sourceUrl && !/^https?:\/\/[^\s]+$/i.test(body.sourceUrl)) invalidEdit("出处需填写 http 或 https 链接");
  if (body.publishedAt) {
    const day = body.publishedAt;
    const parsed = new Date(day + "T00:00:00Z");
    if (!/^\d{4}-\d\d-\d\d$/.test(day) || !Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== day) {
      invalidEdit("请填写有效发布日期，未知请留空");
    }
  }
}

function validateTagValues(key, values) {
  if (!TAG_KEYS.includes(key) || !Array.isArray(values) ||
      values.some(v => typeof v !== "string" || !v.trim() || v.length > 40 || /[|:,，]/.test(v))) {
    invalidEdit("请检查标签维度和标签内容");
  }
  const tags = [...new Set(values.map(v => v.trim()))];
  if (key === "composition" && tags.filter(t => ["单人", "双人", "多人"].includes(t)).length > 1) {
    invalidEdit("人数标签只能选一种，请用覆盖模式修改构图");
  }
  return tags;
}

function buildBatchEdit(data, overrides, body) {
  validateWorkFields(body);
  const ids = new Set(Array.isArray(body.workIds) ? body.workIds : []);
  if (!Array.isArray(body.workIds) || !ids.size) invalidEdit("请至少选择一件作品");
  const byId = new Map();
  for (const c of data.characters) for (const v of c.variants || []) {
    if (v.workId && !byId.has(v.workId)) byId.set(v.workId, v);
  }
  const dim = body.dimension;
  const mode = body.mode || "add";
  if (!["add", "remove", "set"].includes(mode)) invalidEdit("不支持的标签操作");
  const values = dim ? validateTagValues(dim, body.values) : [];
  if (dim && !values.length) invalidEdit("请填写标签值");
  if (!dim && body.values?.length) invalidEdit("请选择标签维度");
  const changes = [];
  const patches = new Map();
  for (const wid of ids) {
    const v = byId.get(wid);
    if (!v) invalidEdit("作品列表已变更，请刷新工作台", 409);
    const prev = overrides.works[wid] || {};
    const next = { ...prev, reviewStatus: prev.reviewStatus || v.reviewStatus || "inferred" };
    const fields = {};
    for (const key of ["creator", "artType", "reviewStatus"]) {
      const requested = body[key]?.trim();
      if (requested && requested !== v[key]) {
        fields[key] = [v[key] || "", requested];
        next[key] = requested;
      }
    }
    if (dim) {
      const before = v.tags?.[dim] || [];
      const after = validateTagValues(dim, mode === "add" ? [...before, ...values]
        : mode === "remove" ? before.filter(t => !values.includes(t)) : values);
      if (JSON.stringify(before) !== JSON.stringify(after)) {
        fields[dim] = [before.join("、"), after.join("、")];
        next.tags = { ...prev.tags, [dim]: after };
      }
    }
    if (Object.keys(fields).length) {
      changes.push({ workId: wid, label: v.label, fields });
      patches.set(wid, next);
    }
  }
  const revision = createHash("sha256").update(JSON.stringify([changes, [...patches]])).digest("hex");
  return { changes, patches, revision };
}

async function saveWorkOverrides(overrides, reason) {
  const backup = createAutoBackup(reason);
  const before = fs.existsSync(OVERRIDES_JSON) ? fs.readFileSync(OVERRIDES_JSON) : null;
  writeJsonAtomic(OVERRIDES_JSON, overrides);
  try {
    const sync = await runSync("api:admin:" + reason);
    return { backup, sync };
  } catch (error) {
    if (before) fs.writeFileSync(OVERRIDES_JSON, before);
    else fs.unlinkSync(OVERRIDES_JSON);
    throw error;
  }
}

function buildMissingDataStats(data) {
  const chars = data?.characters || [];
  const missingAppearance = [];
  const missingPersonality = [];
  const missingCutout = [];
  const missingSourceWorks = [];
  const needsReviewWorks = [];
  const seenWork = new Set();

  for (const c of chars) {
    if (!c.appearance || !String(c.appearance).trim()) missingAppearance.push({ id: c.id, name: c.name });
    if (!c.personality || !String(c.personality).trim()) missingPersonality.push({ id: c.id, name: c.name });
    if (!(c.variants || []).some(v => v.cutoutFile)) missingCutout.push({ id: c.id, name: c.name, count: (c.variants || []).length });
    for (const v of c.variants || []) {
      const wid = v.workId || v.file;
      if (seenWork.has(wid)) continue;
      seenWork.add(wid);
      if (!v.sourceUrl && !/(站长自制|本站)/.test(v.creator || "")) {
        missingSourceWorks.push({ workId: wid, charId: c.id, charName: c.name, label: v.label, creator: v.creator || "" });
      }
      if (v.reviewStatus === "needs_review") {
        needsReviewWorks.push({ workId: wid, charId: c.id, charName: c.name, label: v.label, artType: v.artType, reason: v.reviewReason || "" });
      }
    }
  }
  return {
    totalCharacters: chars.length,
    totalUniqueWorks: seenWork.size,
    missingAppearance,
    missingPersonality,
    missingCutout,
    missingSourceWorks,
    needsReviewWorks
  };
}

function buildAdminOverview() {
  const data = readJsonClean(DATA_JSON, { characters: [], couples: [] });
  const overrides = readOverridesSafe();
  return {
    data,
    overrides,
    backups: listBackups(),
    missing: buildMissingDataStats(data),
    duplicates: loadDuplicateItems()
  };
}

async function handleApi(req, res, pathname) {
  const origin = req.headers.origin;
  if (origin && origin !== `http://${req.headers.host.toLowerCase()}`) {
    sendJson(res, 403, { ok: false, error: "Localhost access only" });
    return;
  }

  if (READ_ONLY && req.method !== "GET") {
    sendJson(res, 403, { ok: false, error: "当前为只读预览，未启用写入和自动同步" });
    return;
  }

  if (pathname === "/api/health" && req.method === "GET") {
    const manualFiles = listManualPngs();
    const pendingCount = loadPendingItems().length;
    const duplicateCount = loadDuplicateItems().length;
    const inboxRawCount = walkInboxImages(INBOX_RAW_DIR).length;
    sendJson(res, 200, {
      ok: true,
      service: "ai-girls-atlas-local",
      readOnly: READ_ONLY,
      host: HOST,
      port: req.socket.localPort,
      pid: process.pid,
      startedAt,
      lastSyncAt,
      lastSyncStatus,
      lastSyncError,
      manualFiles,
      manualCount: manualFiles.length,
      inboxRawCount,
      pendingCount,
      duplicateCount,
      lastIngestAt,
      lastIngestStatus
    });
    return;
  }

  if (pathname === "/api/sync" && req.method === "POST") {
    try {
      const result = await runSyncSerialized("api:sync");
      lastSnapshot = snapshotManualPngs();
      sendJson(res, 200, {
        ok: true,
        ...result
      });
    } catch (err) {
      sendJson(res, 500, { ok: false, error: err.message });
    }
    return;
  }

  if (pathname === "/api/save-manual-cutout" && req.method === "POST") {
    try {
      const body = await readJsonBody(req);
      const filename = validateSafePngFilename(body.filename);
      if (!filename) {
        sendJson(res, 400, {
          ok: false,
          error: "非法文件名：仅允许普通 .png 文件名且禁止路径穿越"
        });
        return;
      }

      const rawBase64 = body.pngBase64 ?? body.dataUrl ?? body.data;
      const pngBuffer = decodePngBase64(rawBase64);
      if (!pngBuffer) {
        sendJson(res, 400, {
          ok: false,
          error: "无效的 PNG base64 数据"
        });
        return;
      }

      const targetAbs = path.resolve(MANUAL_DIR, filename);
      if (path.dirname(targetAbs) !== MANUAL_DIR) {
        sendJson(res, 400, { ok: false, error: "非法写入目标路径" });
        return;
      }

      const tmpAbs = path.join(MANUAL_DIR, `.${filename}.${process.pid}.${Date.now()}.tmp`);
      fs.writeFileSync(tmpAbs, pngBuffer);
      fs.renameSync(tmpAbs, targetAbs);

      lastSnapshot = snapshotManualPngs();

      const syncRes = await runSyncSerialized(`api:save:${filename}`);
      const stem = path.parse(filename).name;
      sendJson(res, 200, {
        ok: true,
        filename,
        savedPath: `assets/cutouts-manual/${filename}`,
        cutoutFile: `assets/cutouts/${filename}`,
        thumbFile: `assets/thumbs/${stem}.webp`,
        bytes: pngBuffer.length,
        ...syncRes
      });
    } catch (err) {
      const code = err.statusCode || 500;
      sendJson(res, code, { ok: false, error: err.message });
    }
    return;
  }

  if (pathname === "/api/inbox/status" && req.method === "GET") {
    try {
      sendJson(res, 200, {
        ok: true,
        ...buildInboxStatus()
      });
    } catch (err) {
      sendJson(res, 500, { ok: false, error: err.message });
    }
    return;
  }

  if (pathname === "/api/inbox/upload" && req.method === "POST") {
    try {
      const body = await readJsonBody(req);
      const rawFiles = Array.isArray(body.files)
        ? body.files
        : body.filename
          ? [{ filename: body.filename, dataUrl: body.dataUrl ?? body.base64 ?? body.data }]
          : [];

      if (rawFiles.length === 0) {
        sendJson(res, 400, { ok: false, error: "请提供至少一张图片文件" });
        return;
      }

      const uploaded = [];
      const rejected = [];
      const ingest = await enqueueInboxJob(async () => {
        for (const item of rawFiles) {
          const safeName = sanitizeUploadImageFilename(item?.filename);
          if (!safeName) {
            rejected.push({ filename: String(item?.filename || ""), error: "不支持的文件名或扩展名（仅支持 png/jpg/jpeg/webp）" });
            continue;
          }
          const decoded = decodeAnyImageBase64(item?.dataUrl ?? item?.base64 ?? item?.data);
          if (!decoded) {
            rejected.push({ filename: safeName, error: "无效的图片数据或魔数校验失败" });
            continue;
          }
          const finalName = allocateUniqueInDir(INBOX_RAW_DIR, safeName);
          const targetAbs = path.resolve(INBOX_RAW_DIR, finalName);
          if (path.dirname(targetAbs) !== INBOX_RAW_DIR) {
            rejected.push({ filename: safeName, error: "非法写入路径" });
            continue;
          }
          const tmpAbs = path.join(INBOX_RAW_DIR, `.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 7)}.tmp`);
          await fs.promises.writeFile(tmpAbs, decoded.buf);
          await fs.promises.rename(tmpAbs, targetAbs);
          uploaded.push({ filename: finalName, bytes: decoded.buf.length });
        }
        if (!uploaded.length) return null;
        return runIngest(`api:upload:${uploaded.length}`);
      });

      if (!ingest) {
        sendJson(res, 400, { ok: false, error: rejected[0]?.error || "没有有效图片可上传", rejected });
        return;
      }

      sendJson(res, 200, {
        ok: true,
        uploaded,
        rejected,
        ingest,
        status: buildInboxStatus()
      });
    } catch (err) {
      const code = err.statusCode || 500;
      sendJson(res, code, { ok: false, error: err.message });
    }
    return;
  }

  if (pathname === "/api/inbox/resolve-pending" && req.method === "POST") {
    try {
      const body = await readJsonBody(req);
      const result = await resolvePendingSerialized(body);
      sendJson(res, 200, {
        ok: true,
        ...result
      });
    } catch (err) {
      const code = err.statusCode || 500;
      sendJson(res, code, { ok: false, error: err.message });
    }
    return;
  }

  if (pathname === "/api/inbox/clear-duplicates" && req.method === "POST") {
    try {
      const result = await enqueueJob(async () => {
        let deletedCount = 0;
        if (fs.existsSync(INBOX_DUP_DIR)) {
          for (const entry of fs.readdirSync(INBOX_DUP_DIR, { withFileTypes: true })) {
            if (!entry.isFile()) continue;
            const targetAbs = path.resolve(INBOX_DUP_DIR, entry.name);
            if (path.dirname(targetAbs) !== INBOX_DUP_DIR) continue;
            fs.unlinkSync(targetAbs);
            deletedCount++;
          }
        }
        return {
          deletedCount,
          status: buildInboxStatus()
        };
      });
      sendJson(res, 200, {
        ok: true,
        ...result
      });
    } catch (err) {
      sendJson(res, 500, { ok: false, error: err.message });
    }
    return;
  }

  // ---- Local-only Admin Workbench API (/api/admin/*) ----

  if (pathname === "/api/admin/overview" && req.method === "GET") {
    try {
      sendJson(res, 200, { ok: true, ...buildAdminOverview() });
    } catch (err) {
      sendJson(res, 500, { ok: false, error: err.message });
    }
    return;
  }

  if (pathname === "/api/admin/save-character" && req.method === "POST") {
    try {
      const body = await readJsonBody(req);
      const charId = String(body.id || "").trim();
      if (!charId) return sendJson(res, 400, { ok: false, error: "缺少角色 ID" });

      const result = await enqueueJob(async () => {
        const data = readJsonClean(DATA_JSON, null);
        const target = data?.characters?.find(c => c.id === charId);
        if (!target) throw Object.assign(new Error(`未找到角色：${charId}`), { statusCode: 404 });

        const backup = createAutoBackup(`char-${charId}`);
        const overrides = readOverridesSafe();
        const editableFields = [
          "name", "model", "developer", "creator", "category", "lineage",
          "archetype", "accent", "summary", "appearance", "personality",
          "comparison", "attribution", "designSource"
        ];
        const charPatch = { ...(overrides.characters[charId] || {}) };
        for (const f of editableFields) {
          if (body[f] !== undefined) {
            const val = String(body[f]).trim();
            if (val || ["comparison", "designSource", "attribution"].includes(f)) {
              if (val) {
                target[f] = val;
                charPatch[f] = val;
              } else {
                delete target[f];
                delete charPatch[f];
              }
            }
          }
        }
        if (Array.isArray(body.aliases)) {
          const cleanAliases = body.aliases.map(s => String(s).trim()).filter(Boolean);
          target.aliases = cleanAliases;
          charPatch.aliases = cleanAliases;
        }
        overrides.characters[charId] = charPatch;

        // Optional explicit default portrait via independent defaultWorkId (never reorder variants array!)
        if (body.defaultWorkId !== undefined) {
          const nextDefaultId = String(body.defaultWorkId || "").trim();
          if (!nextDefaultId) {
            delete target.defaultWorkId;
            delete charPatch.defaultWorkId;
          } else {
            const matched = (target.variants || []).find(v => (v.workId || v.file) === nextDefaultId);
            if (!matched) {
              throw Object.assign(new Error(`默认立绘 workId 不属于当前角色：${nextDefaultId}`), { statusCode: 400 });
            }
            const stableId = matched.workId || matched.file;
            target.defaultWorkId = stableId;
            charPatch.defaultWorkId = stableId;
          }
        }

        // Optional manual formTree override (locked against automatic overwrites)
        if (body.formTree !== undefined) {
          if (body.formTree === null) {
            delete overrides.formTrees[charId];
            delete target.formTree;
          } else if (typeof body.formTree === "object") {
            const lockedTree = { ...body.formTree, source: "manual" };
            overrides.formTrees[charId] = lockedTree;
            target.formTree = lockedTree;
          }
        }

        writeJsonAtomic(OVERRIDES_JSON, overrides);
        writeJsonAtomic(DATA_JSON, data);
        const sync = await runSync(`api:admin:char:${charId}`);
        return { backup, sync, overview: buildAdminOverview() };
      });
      sendJson(res, 200, { ok: true, ...result });
    } catch (err) {
      sendJson(res, err.statusCode || 500, { ok: false, error: err.message });
    }
    return;
  }

  if (pathname === "/api/admin/save-work" && req.method === "POST") {
    try {
      const body = await readJsonBody(req);
      const workId = String(body.workId || "").trim();
      if (!workId) return sendJson(res, 400, { ok: false, error: "缺少作品 workId" });

      const result = await enqueueJob(async () => {
        const data = readJsonClean(DATA_JSON);
        const work = data.characters.flatMap(c => c.variants || []).find(v => v.workId === workId);
        if (!work) invalidEdit("作品已变更，请刷新工作台", 409);
        validateWorkFields(body);
        const overrides = readOverridesSafe();
        const prev = overrides.works[workId] || {};
        const next = { ...prev };
        for (const f of ["label", "creator", "artType", "sourceUrl", "license", "publishedAt", "designNote", "reviewStatus", "reviewReason"]) {
          if (body[f] !== undefined) next[f] = String(body[f]).trim();
        }
        if ((next.designNote ?? work.designNote) && !(next.sourceUrl ?? work.sourceUrl)) {
          invalidEdit("画师说明需要原帖链接");
        }
        if (body.tags && typeof body.tags === "object") {
          next.tags = { ...prev.tags };
          for (const [key, values] of Object.entries(body.tags)) next.tags[key] = validateTagValues(key, values);
        }
        next.reviewStatus = next.reviewStatus || work.reviewStatus || "inferred";
        next.updatedAt = new Date().toISOString();
        overrides.works[workId] = next;

        const { backup, sync } = await saveWorkOverrides(overrides, "work-" + workId);
        return { backup, sync, overview: buildAdminOverview() };
      });
      sendJson(res, 200, { ok: true, ...result });
    } catch (err) {
      sendJson(res, err.statusCode || 500, { ok: false, error: err.message });
    }
    return;
  }

  if (["/api/admin/preview-batch", "/api/admin/batch-tags"].includes(pathname) && req.method === "POST") {
    try {
      const body = await readJsonBody(req);
      const result = await enqueueJob(async () => {
        const overrides = readOverridesSafe();
        const { changes, patches, revision } = buildBatchEdit(readJsonClean(DATA_JSON), overrides, body);
        if (pathname.endsWith("/preview-batch")) return { changes, revision };
        if (body.revision !== revision) invalidEdit("预览已失效，请刷新并重新核对差异", 409);
        if (!changes.length) invalidEdit("未检测到改动");
        const updatedAt = new Date().toISOString();
        for (const [wid, patch] of patches) overrides.works[wid] = { ...patch, updatedAt };
        const saved = await saveWorkOverrides(overrides, "batch-" + patches.size);
        return { updatedCount: patches.size, ...saved, overview: buildAdminOverview() };
      });
      sendJson(res, 200, { ok: true, ...result });
    } catch (err) {
      sendJson(res, err.statusCode || 500, { ok: false, error: err.message });
    }
    return;
  }

  if (pathname === "/api/admin/save-artist" && req.method === "POST") {
    try {
      const body = await readJsonBody(req);
      const name = String(body.name || "").trim();
      if (!name) return sendJson(res, 400, { ok: false, error: "缺少画师名称" });

      const result = await enqueueJob(async () => {
        const backup = createAutoBackup("artist");
        const overrides = readOverridesSafe();
        overrides.artists[name] = {
          role: String(body.role || "").trim(),
          bio: String(body.bio || "").trim(),
          license: String(body.license || "").trim(),
          links: Array.isArray(body.links)
            ? body.links
                .filter(l => l && /^https?:\/\//i.test(String(l.url || "").trim()))
                .map(l => ({ label: String(l.label || "原始主页").trim(), url: String(l.url).trim() }))
            : []
        };
        writeJsonAtomic(OVERRIDES_JSON, overrides);
        const sync = await runSync(`api:admin:artist:${name}`);
        return { backup, sync, overview: buildAdminOverview() };
      });
      sendJson(res, 200, { ok: true, ...result });
    } catch (err) {
      sendJson(res, err.statusCode || 500, { ok: false, error: err.message });
    }
    return;
  }

  if (pathname === "/api/admin/save-relation" && req.method === "POST") {
    try {
      const body = await readJsonBody(req);
      const coupleId = String(body.id || "").trim();
      if (!coupleId) return sendJson(res, 400, { ok: false, error: "缺少关联组合 ID" });

      const result = await enqueueJob(async () => {
        const data = readJsonClean(DATA_JSON, null);
        const target = data?.couples?.find(cp => cp.id === coupleId);
        if (!target) throw Object.assign(new Error(`未找到组合：${coupleId}`), { statusCode: 404 });
        const validIds = new Set((data.characters || []).map(c => c.id));
        const members = Array.isArray(body.members)
          ? [...new Set(body.members.map(s => String(s).trim()).filter(id => validIds.has(id)))]
          : target.members;
        if (!members.length) throw Object.assign(new Error("关联组合至少需包含一位有效角色"), { statusCode: 400 });

        const backup = createAutoBackup(`relation-${coupleId}`);
        target.members = members;
        if (body.title !== undefined && String(body.title).trim()) target.title = String(body.title).trim();
        if (body.subtitle !== undefined) target.subtitle = String(body.subtitle).trim();
        if (body.tag !== undefined) target.tag = String(body.tag).trim();
        if (body.creator !== undefined) target.creator = String(body.creator).trim();
        if (body.description !== undefined) target.description = String(body.description).trim();
        if (body.sourceUrl !== undefined) target.sourceUrl = String(body.sourceUrl).trim();

        writeJsonAtomic(DATA_JSON, data);
        const sync = await runSync(`api:admin:relation:${coupleId}`);
        return { backup, sync, overview: buildAdminOverview() };
      });
      sendJson(res, 200, { ok: true, ...result });
    } catch (err) {
      sendJson(res, err.statusCode || 500, { ok: false, error: err.message });
    }
    return;
  }

  if (pathname === "/api/admin/backup" && req.method === "POST") {
    try {
      const body = await readJsonBody(req);
      const reason = String(body?.reason || "manual").trim() || "manual";
      const result = await enqueueJob(async () => {
        const backup = createAutoBackup(reason);
        return { backup, backups: listBackups() };
      });
      sendJson(res, 200, { ok: true, ...result });
    } catch (err) {
      sendJson(res, err.statusCode || 500, { ok: false, error: err.message });
    }
    return;
  }

  if (pathname === "/api/admin/restore" && req.method === "POST") {
    try {
      const body = await readJsonBody(req);
      const filename = String(body?.filename || "").trim();
      if (!SAFE_BACKUP_NAME_RE.test(filename)) {
        return sendJson(res, 400, { ok: false, error: "非法备份文件名" });
      }
      const targetAbs = path.resolve(BACKUPS_DIR, filename);
      if (path.dirname(targetAbs) !== BACKUPS_DIR || !fs.existsSync(targetAbs)) {
        return sendJson(res, 404, { ok: false, error: "指定备份文件不存在" });
      }

      const result = await enqueueJob(async () => {
        const snapshot = readJsonClean(targetAbs, null);
        if (!snapshot) throw Object.assign(new Error("备份文件损坏或无法解析"), { statusCode: 400 });
        const safetyBackup = createAutoBackup("pre-restore");
        if (snapshot.charactersData && Array.isArray(snapshot.charactersData.characters)) {
          writeJsonAtomic(DATA_JSON, snapshot.charactersData);
          if (snapshot.taxonomyOverrides) writeJsonAtomic(OVERRIDES_JSON, snapshot.taxonomyOverrides);
        } else if (Array.isArray(snapshot.characters)) {
          writeJsonAtomic(DATA_JSON, snapshot);
        } else {
          throw Object.assign(new Error("备份文件缺少有效的角色数据"), { statusCode: 400 });
        }
        const sync = await runSync(`api:admin:restore:${filename}`);
        return { restoredFrom: filename, safetyBackup, sync, overview: buildAdminOverview() };
      });
      sendJson(res, 200, { ok: true, ...result });
    } catch (err) {
      sendJson(res, err.statusCode || 500, { ok: false, error: err.message });
    }
    return;
  }

  if (pathname === "/api/admin/integrity-check" && req.method === "POST") {
    try {
      const resRun = await spawnCapture(process.execPath, [CHECK_SCRIPT]);
      sendJson(res, 200, {
        ok: resRun.code === 0,
        exitCode: resRun.code,
        stdout: resRun.stdout.trim(),
        stderr: resRun.stderr.trim(),
        checkedAt: new Date().toISOString()
      });
    } catch (err) {
      sendJson(res, 500, { ok: false, error: err.message });
    }
    return;
  }

  sendJson(res, 404, { ok: false, error: "API endpoint not found" });
}

const gzipAsync = promisify(gzip);
const compressedFiles = new Map();

function acceptsGzip(header = "") {
  let wildcard = false;
  for (const encoding of header.toLowerCase().split(",")) {
    const [name, quality] = encoding.trim().split(/\s*;\s*q\s*=\s*/);
    const allowed = quality === undefined || Number(quality) > 0;
    if (name === "gzip") return allowed;
    if (name === "*") wildcard = allowed;
  }
  return wildcard;
}

// Share one in-flight compression per version, even across cache-busting URLs.
// Only small text files enter this bounded cache, never the image library.
function compressedFile(filename, version) {
  const cached = compressedFiles.get(filename);
  if (cached?.version === version) return cached.body;
  if (!cached && compressedFiles.size >= 16) compressedFiles.delete(compressedFiles.keys().next().value);
  const body = fs.promises.readFile(filename)
    .then(bytes => gzipAsync(bytes, { level: 4 }))
    .catch(err => {
      if (compressedFiles.get(filename)?.body === body) compressedFiles.delete(filename);
      throw err;
    });
  compressedFiles.set(filename, { version, body });
  return body;
}

function isPublicPath(relative, ext) {
  if (!Object.hasOwn(MIME_TYPES, ext) || /[\\:\0]/.test(relative)) return false;
  const parts = relative.split("/");
  if (parts.some(part => !part || part.startsWith(".") || /[. ]$/.test(part))) return false;
  if (parts.length === 1 || parts[0] === "assets" || parts[0] === "assets_webp") return true;
  if (parts.length !== 2) return false;
  if (parts[0] === "modules") return ext === ".js" || ext === ".css";
  if (parts[0] === "data") return ext === ".json" || parts[1] === "characters.js";
  return parts[0] === "inbox_duplicates" && IMAGE_EXTS.has(ext);
}

function sendError(res, status) {
  res.writeHead(status, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" });
  res.end(http.STATUS_CODES[status]);
}

async function handleStatic(req, res, pathname) {
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.setHeader("Allow", "GET, HEAD");
    return sendError(res, 405);
  }
  let relative;
  try {
    relative = decodeURIComponent(pathname).replace(/^\/+/, "") || "index.html";
  } catch {
    return sendError(res, 400);
  }
  const ext = path.extname(relative).toLowerCase();
  if (!isPublicPath(relative, ext)) return sendError(res, 403);

  const filename = path.join(ROOT, relative);
  const real = await fs.promises.realpath(filename);
  // Reject symlinks and directory junctions, including those inside assets/.
  if (path.relative(filename, real) !== "") return sendError(res, 403);
  const stat = await fs.promises.stat(real, { bigint: true });
  if (!stat.isFile()) return sendError(res, 404);

  const version = fileVersion(stat);
  const size = Number(stat.size);
  const compressible = size >= 1024 && size <= 2 * 1024 * 1024 &&
    /\.(?:html|css|m?js|json|svg|txt)$/.test(ext);
  const headers = {
    "Content-Type": MIME_TYPES[ext],
    "Cache-Control": "private, no-cache",
    "Last-Modified": stat.mtime.toUTCString(),
    ETag: 'W/"' + version + '"'
  };
  if (compressible) headers.Vary = "Accept-Encoding";

  // If-None-Match takes precedence over dates, which lose sub-second changes.
  const tags = req.headers["if-none-match"];
  const unchanged = tags !== undefined
    ? tags.split(",").some(raw => {
        const tag = raw.trim();
        return tag === "*" || tag === headers.ETag || tag === headers.ETag.slice(2);
      })
    : Date.parse(headers["Last-Modified"]) <= Date.parse(req.headers["if-modified-since"]);
  if (unchanged) {
    res.writeHead(304, headers);
    return res.end();
  }

  let bytes;
  if (compressible && acceptsGzip(req.headers["accept-encoding"])) {
    bytes = await compressedFile(real, version);
    headers["Content-Encoding"] = "gzip";
  }
  headers["Content-Length"] = bytes?.length ?? size;
  res.writeHead(200, headers);
  if (req.method === "HEAD") return res.end();
  if (bytes) return res.end(bytes);

  // pipeline closes the source on cancellation, e.g. while switching images.
  await pipeline(fs.createReadStream(real), res);
}

const server = http.createServer(async (req, res) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
  if (!isLoopbackRequest(req)) return sendError(res, 403);

  let pathname;
  try {
    pathname = new URL(req.url || "/", "http://" + req.headers.host).pathname;
  } catch {
    return sendError(res, 400);
  }

  const api = pathname.startsWith("/api/");
  try {
    if (api) await handleApi(req, res, pathname);
    else await handleStatic(req, res, pathname);
  } catch (err) {
    if (res.destroyed) return;
    if (res.headersSent) return res.destroy();
    if (api) return sendJson(res, 500, { ok: false, error: err.message });
    if (["ENOENT", "ENOTDIR"].includes(err.code)) return sendError(res, 404);
    if (["EACCES", "EPERM", "ELOOP"].includes(err.code)) return sendError(res, 403);
    console.error("Static file error:", err.message);
    sendError(res, 500);
  }
});

server.on("error", (err) => {
  if (err.code === "EADDRINUSE") {
    console.error(`[${stamp()}] Port ${PORT} on ${HOST} is already in use.`);
  } else {
    console.error(`[${stamp()}] Server error:`, err);
  }
  process.exit(1);
});

server.listen(PORT, HOST, () => {
  const url = `http://${HOST}:${server.address().port}/`;
  console.log(`[${stamp()}] AI Girls Atlas local server running at ${url}`);
  console.log(`[${stamp()}] Cutout workbench: ${url}cutout-check.html`);
  if (READ_ONLY) {
    console.log(`[${stamp()}] Read-only preview. Watchers, sync and write APIs disabled.`);
    return;
  }
  watchManualCutouts();
  watchRawInbox();
  console.log(`[${stamp()}] Watching manual cutouts: ${MANUAL_DIR}`);
  console.log(`[${stamp()}] Watching raw inbox: ${INBOX_RAW_DIR}`);
  if (lastSnapshot.size > 0) {
    runSyncSerialized(`startup:${Array.from(lastSnapshot.keys()).join(",")}`).catch(() => {});
  }
  const initialInbox = snapshotInboxImages();
  if (initialInbox.size > 0) {
    inboxPendingSnapshot = initialInbox;
    scheduleInboxCheck(1000);
  }
});
