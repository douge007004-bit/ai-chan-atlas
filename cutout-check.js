"use strict";

let activeMethod = "all";
let query = "";
let zoomBg = "bg-black";
let activeTool = "pan";
let currentScale = 1.0;
let activeRecord = null;
let origPixels = null;
let canEdit = false;
let isSaving = false;
let editorTrigger = null;
let undoStack = [];
let undoBytes = 0;
let editRevision = 0;
let exportedRevision = 0;
let nextRevision = 0;
let isDrawing = false;
let isPanning = false;
let panStart = { x: 0, y: 0, sl: 0, st: 0 };
let lastPt = null;
let serverOnline = false;
let lastSyncAt = null;
let isBusy = false;
let toastTimer = null;
const imageVersions = Object.create(null);
const manualSet = new Set(
  QA_DATA.records
    .filter(r => r.method === "manual")
    .map(r => r.cutout.split("/").pop().toLowerCase())
);

const summary = document.getElementById("summary");
const serverStatus = document.getElementById("serverStatus");
const serverStatusText = document.getElementById("serverStatusText");
const manualSyncBtn = document.getElementById("manualSyncBtn");
const inboxToggleBtn = document.getElementById("inboxToggleBtn");
const inboxBadge = document.getElementById("inboxBadge");
const inboxPanel = document.getElementById("inboxPanel");
const inboxPanelMeta = document.getElementById("inboxPanelMeta");
const inboxRefreshBtn = document.getElementById("inboxRefreshBtn");
const inboxCloseBtn = document.getElementById("inboxCloseBtn");
const inboxDropZone = document.getElementById("inboxDropZone");
const dropZoneTitle = document.getElementById("dropZoneTitle");
const inboxFileInput = document.getElementById("inboxFileInput");
const uploadResultFeed = document.getElementById("uploadResultFeed");
const pendingHeading = document.getElementById("pendingHeading");
const pendingListEl = document.getElementById("pendingList");
const duplicateHeading = document.getElementById("duplicateHeading");
const duplicateListEl = document.getElementById("duplicateList");
const clearDupBtn = document.getElementById("clearDupBtn");
const watchlistSummaryTitle = document.getElementById("watchlistSummaryTitle");
const watchlistContent = document.getElementById("watchlistContent");
const filterUnlockedBtn = document.getElementById("filterUnlockedBtn");
const filterManualBtn = document.getElementById("filterManualBtn");
const saveManualBtn = document.getElementById("saveManualBtn");
const toastEl = document.getElementById("toast");

let inboxState = null;
let inboxUploading = false;
let healthChecking = false;
let healthInitialized = false;
let serverReadOnly = false;
let inboxRequest = 0;
const searchInput = document.getElementById("search");
const resultCount = document.getElementById("resultCount");
const emptyState = document.getElementById("emptyState");
const failedBox = document.getElementById("failedBox");
const downloadBtn = document.getElementById("downloadBtn");
const closeBtn = document.getElementById("zoomClose");
const variantByCutout = new Map();
const cardByRecord = new WeakMap();

function indexVariants(data) {
  variantByCutout.clear();
  for (const character of data?.characters || []) {
    for (const variant of character.variants || []) {
      if (variant.cutoutFile) variantByCutout.set(variant.cutoutFile, variant);
    }
  }
}

const webpBundle = Boolean(document.querySelector('meta[name="atlas-assets"][content="webp"]'));

function isLocalAssetEnv() {
  if (webpBundle) return false;
  const proto = window.location.protocol;
  const host = (window.location.hostname || "").toLowerCase();
  return (
    proto === "file:" ||
    host === "" ||
    host === "localhost" ||
    host === "127.0.0.1" ||
    host === "::1" ||
    host === "[::1]"
  );
}

function toWebpAsset(src) {
  if (typeof src !== "string") return null;
  const match = /^assets\/(images|thumbs|cutouts)\/(.+)\.(png|jpe?g|webp|gif|bmp)$/i.exec(src);
  if (!match) return null;
  return `assets_webp/${match[1]}/${match[2]}.webp`;
}

// The editor must only receive a full-resolution cutout, never a thumbnail or source background.
function applyImageFallback(img, variant, preferThumb = false, onFailure = null) {
  const localEnv = isLocalAssetEnv();
  const rawChain = [
    preferThumb && variant.thumbFile,
    variant.cutoutFile,
    variant.file
  ].filter(Boolean);
  const chain = [];
  const seen = new Set();
  for (const rawSrc of rawChain) {
    const webpSrc = toWebpAsset(rawSrc);
    const candidates = localEnv
      ? [rawSrc, webpSrc]
      : [webpSrc || rawSrc];
    for (const candidate of candidates) {
      if (candidate && !seen.has(candidate)) {
        seen.add(candidate);
        chain.push(candidate);
      }
    }
  }
  const version = imageVersions[(variant.cutoutFile || "").split("/").pop()];
  img.hidden = false;
  img.referrerPolicy = "no-referrer";
  img.decoding = "async";
  img.onerror = () => {
    if (chain.length) {
      const src = chain.shift().split("/").map(encodeURIComponent).join("/");
      img.src = version ? src + "?v=" + version : src;
      return;
    }
    img.onerror = null;
    img.removeAttribute("src");
    img.hidden = true;
    if (onFailure) onFailure();
  };
  img.onerror();
}

function selectSegment(id, key, value) {
  document.querySelectorAll("#" + id + " button").forEach(btn => {
    const selected = btn.dataset[key] === value;
    btn.classList.toggle("active", selected);
    btn.setAttribute("aria-pressed", String(selected));
  });
}

function getCutoutFilename(r) {
  return (r.cutout || "").split("/").pop();
}

function isManualLocked(r) {
  return r.method === "manual" || manualSet.has(getCutoutFilename(r).toLowerCase());
}

// A saved manual override supersedes the method recorded at initial extraction.
function displayedMethod(r) {
  if (isManualLocked(r)) return "manual";
  return r.method === "native-rgba" ? "native-rgba" : "birefnet";
}

function formatLocalTime(isoStr) {
  if (!isoStr) return "";
  const dt = new Date(isoStr);
  if (Number.isNaN(dt.getTime())) return "";
  return dt.toLocaleTimeString("zh-CN", { hour12: false });
}

function showToast(msg, type = "info", duration = 3600) {
  toastEl.textContent = msg;
  toastEl.className = `toast is-visible${type === "success" ? " is-success" : type === "error" ? " is-error" : ""}`;
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastEl.classList.remove("is-visible");
  }, duration);
}

function updateSummaryAndCounts() {
  const records = Array.isArray(QA_DATA.records) ? QA_DATA.records : [];
  const failed = Array.isArray(QA_DATA.failed) ? QA_DATA.failed : [];
  const skipped = Array.isArray(QA_DATA.skipped) ? QA_DATA.skipped : [];
  const counts = { manual: 0, "native-rgba": 0, birefnet: 0 };
  for (const r of records) counts[displayedMethod(r)]++;
  const manualCnt = counts.manual;
  const unlockedCnt = records.length - manualCnt;
  summary.textContent = `共 ${records.length} 张 · 原生透明 ${counts["native-rgba"]} · 自动去背 ${counts.birefnet} · 手动精修 ${manualCnt} · 排除 ${skipped.length} · 未通过 ${failed.length}`;
  filterUnlockedBtn.textContent = `未锁定 ${unlockedCnt}`;
  filterManualBtn.textContent = `已精修 ${manualCnt}`;
  failedBox.hidden = !failed.length;
  failedBox.innerHTML = failedBox.hidden ? "" : "<strong>未通过 Alpha 门禁，已回退原图</strong><ul>" +
    failed.map(f => `<li>${escapeHtml(f.file)}（${escapeHtml(f.label)}） ${escapeHtml(f.reasons.join("；"))}</li>`).join("") +
    "</ul>";
}

function updateServiceUI() {
  const canWrite = serverOnline && !serverReadOnly;
  serverStatus.className = "status-pill " + (serverOnline ? "is-online" : "is-offline");
  if (serverOnline) {
    const synced = lastSyncAt ? ` · 上次同步 ${formatLocalTime(lastSyncAt)}` : "";
    serverStatusText.textContent = (serverReadOnly ? "本地只读预览" : "本地服务在线") + synced;
    serverStatus.title = serverReadOnly ? "预览模式只支持查看和下载" : "正在监听精修目录和收件箱";
  } else {
    serverStatusText.textContent = "离线模式 · 仅可下载";
    serverStatus.title = "双击 启动AI娘图谱.bat 并打开本地服务后即可保存并同步";
  }
  manualSyncBtn.disabled = !canWrite || isBusy;
  inboxToggleBtn.disabled = !serverOnline && inboxPanel.hidden;
  if (adminWorkbench) adminWorkbench.updateAvailability();
  inboxRefreshBtn.disabled = !serverOnline || inboxUploading;
  inboxDropZone.setAttribute("aria-disabled", String(!canWrite || inboxUploading));
  inboxFileInput.disabled = !canWrite || inboxUploading;
  saveManualBtn.disabled = !canWrite || isBusy || !canEdit;
  saveManualBtn.title = canWrite ? "写入 assets/cutouts-manual/ 并刷新缩略图与图谱数据" : "请通过本地服务保存，或使用「下载 PNG」";
  downloadBtn.disabled = !activeRecord || !canvas.width;
  document.querySelectorAll("#toolSwitch button:not([data-tool=pan])").forEach(b => b.disabled = !canEdit || isSaving);
  closeBtn.disabled = isSaving;
  updateHistoryButtons();
}

function applyManualFilesFromServer(files) {
  if (!Array.isArray(files)) return;
  manualSet.clear();
  QA_DATA.records.forEach(r => {
    if (r.method === "manual") {
      manualSet.add(getCutoutFilename(r).toLowerCase());
    }
  });
  files.forEach(name => {
    if (typeof name === "string" && name.toLowerCase().endsWith(".png")) {
      manualSet.add(name.toLowerCase());
    }
  });
}

async function checkLocalServerHealth() {
  if ((document.hidden && healthInitialized) || healthChecking || isBusy || inboxUploading) return;
  healthChecking = true;
  healthInitialized = true;
  try {
    const res = await fetch("/api/health", { cache: "no-store", signal: AbortSignal.timeout(5000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (!data?.ok) throw new Error("health check failed");
    if (isBusy || inboxUploading) return;
    const syncChanged = (serverOnline || lastSyncAt) && data.lastSyncAt && lastSyncAt !== data.lastSyncAt;
    const locks = [...manualSet].sort().join("\n");
    serverOnline = true;
    serverReadOnly = !!data.readOnly;
    lastSyncAt = data.lastSyncAt || lastSyncAt;
    updateInboxBadge((data.pendingCount || 0) + (data.duplicateCount || 0));
    applyManualFilesFromServer(data.manualFiles);
    updateServiceUI();
    if (syncChanged) {
      for (const name of data.manualFiles || []) imageVersions[name] = Date.now();
      await refreshQaDataFromServer();
    } else if (locks !== [...manualSet].sort().join("\n")) {
      updateSummaryAndCounts();
      render();
    }
    if (!inboxPanel.hidden && inboxState && !inboxUploading &&
        ["lastIngestAt", "pendingCount", "duplicateCount"].some(k => inboxState[k] !== data[k])) {
      await fetchInboxStatus(true);
    }
  } catch {
    serverOnline = false;
    updateServiceUI();
  } finally {
    healthChecking = false;
  }
}

const grid = document.getElementById("grid");
const zoom = document.getElementById("zoom");
const zoomViewport = document.getElementById("zoomViewport");
const canvas = document.getElementById("editCanvas");
const ctx = canvas.getContext("2d", { willReadFrequently: true });
const zoomCap = document.getElementById("zoomCap");
const wandParam = document.getElementById("wandParam");
const brushParam = document.getElementById("brushParam");
const wandTol = document.getElementById("wandTol");
const wandTolVal = document.getElementById("wandTolVal");
const brushSize = document.getElementById("brushSize");
const brushSizeVal = document.getElementById("brushSizeVal");
const scaleBadge = document.getElementById("scaleBadge");
const undoBtn = document.getElementById("undoBtn");
const resetEditBtn = document.getElementById("resetEditBtn");

function updateHistoryButtons() {
  undoBtn.disabled = isSaving || isDrawing || !undoStack.length;
  resetEditBtn.disabled = isSaving || isDrawing || !editRevision;
}

// Store only the touched 128px tiles, once per stroke. A single 6144×8192
// full-frame snapshot costs 192 MiB, so never keep 25 full frames.
const tileSize = 128;
const historyBudget = 96 * 1024 * 1024;
function clearHistory() {
  undoStack = [];
  undoBytes = 0;
  editRevision = exportedRevision = 0;
  updateHistoryButtons();
}

function beginEdit() {
  undoStack.push({ previous: editRevision, tiles: new Map(), bytes: 0 });
  editRevision = ++nextRevision;
  updateHistoryButtons();
}

function snapshotArea(x, y, width, height) {
  const action = undoStack.at(-1);
  for (let top = y - y % tileSize; top < y + height; top += tileSize) {
    for (let left = x - x % tileSize; left < x + width; left += tileSize) {
      const key = top * canvas.width + left;
      if (action.tiles.has(key)) continue;
      const pixels = ctx.getImageData(left, top,
        Math.min(tileSize, canvas.width - left), Math.min(tileSize, canvas.height - top));
      action.tiles.set(key, { pixels, left, top });
      action.bytes += pixels.data.byteLength;
      undoBytes += pixels.data.byteLength;
    }
  }
  while (undoStack.length > 1 && (undoBytes > historyBudget || undoStack.length > 25)) {
    undoBytes -= undoStack.shift().bytes;
  }
}

function doUndo() {
  if (undoBtn.disabled) return;
  const prev = undoStack.pop();
  for (const tile of prev.tiles.values()) ctx.putImageData(tile.pixels, tile.left, tile.top);
  undoBytes -= prev.bytes;
  editRevision = prev.previous;
  updateHistoryButtons();
}

const zoomRange = document.getElementById("zoomRange");
const zoomOut = document.getElementById("zoomOut");
const zoomIn = document.getElementById("zoomIn");
const minScale = Number(zoomRange.min) / 100;
const maxScale = Number(zoomRange.max) / 100;
let fitToViewport = true;

function setScale(scale, anchor, fit = false) {
  if (!canvas.width) return;
  fitToViewport = fit;
  const viewport = zoomViewport.getBoundingClientRect();
  const px = anchor?.clientX ?? viewport.left + viewport.width / 2;
  const py = anchor?.clientY ?? viewport.top + viewport.height / 2;
  const before = canvas.getBoundingClientRect();
  currentScale = Math.max(minScale, Math.min(maxScale, scale));
  applyCanvasView();
  if (before.width && before.height) {
    const after = canvas.getBoundingClientRect();
    // Keep the inspected hairline under the pointer while zooming.
    zoomViewport.scrollLeft += after.left + (px - before.left) * after.width / before.width - px;
    zoomViewport.scrollTop += after.top + (py - before.top) * after.height / before.height - py;
  }
}

zoomRange.addEventListener("input", () => setScale(zoomRange.valueAsNumber / 100));
zoomOut.addEventListener("click", () => setScale((Math.round(currentScale * 100) - 5) / 100));
zoomIn.addEventListener("click", () => setScale((Math.round(currentScale * 100) + 5) / 100));

function computeFitScale() {
  if (!canvas.width || !canvas.height) return 1;
  const vw = Math.max(1, zoomViewport.clientWidth - 36);
  const vh = Math.max(1, zoomViewport.clientHeight - 36);
  return Math.max(minScale, Math.min(1, vw / canvas.width, vh / canvas.height));
}

function fitCanvas() {
  setScale(computeFitScale(), null, true);
}

new ResizeObserver(() => {
  if (!canvas.width || zoom.hidden) return;
  if (fitToViewport) fitCanvas();
  else applyCanvasView();
}).observe(zoomViewport);

function applyCanvasView() {
  const isMag = canvas.width * currentScale > zoomViewport.clientWidth - 32 ||
    canvas.height * currentScale > zoomViewport.clientHeight - 32;
  zoomViewport.className = `zoom-viewport ${zoomBg} tool-${activeTool}${isMag ? " is-magnified" : ""}${isPanning ? " is-dragging" : ""}`;
  canvas.style.width = Math.round(canvas.width * currentScale) + "px";
  canvas.style.height = Math.round(canvas.height * currentScale) + "px";
  zoomRange.value = Math.round(currentScale * 100);
  scaleBadge.textContent = zoomRange.value + "%";
  zoomOut.disabled = currentScale <= minScale;
  zoomIn.disabled = currentScale >= maxScale;
  wandParam.hidden = activeTool !== "wand";
  brushParam.hidden = !(activeTool === "eraser" || activeTool === "restore");
  selectSegment("toolSwitch", "tool", activeTool);
  selectSegment("zoomBgSwitch", "zbg", zoomBg);
}

function getCanvasPoint(e) {
  const rect = canvas.getBoundingClientRect();
  const x = Math.floor(((e.clientX - rect.left) / rect.width) * canvas.width);
  const y = Math.floor(((e.clientY - rect.top) / rect.height) * canvas.height);
  return {
    x: Math.max(0, Math.min(canvas.width - 1, x)),
    y: Math.max(0, Math.min(canvas.height - 1, y))
  };
}

function magicWandErase(startX, startY, tolerance) {
  const w = canvas.width, h = canvas.height;
  const imgData = ctx.getImageData(0, 0, w, h);
  const d = imgData.data;
  const sIdx = (startY * w + startX) * 4;
  if (d[sIdx + 3] < 8) return;

  const refR = d[sIdx], refG = d[sIdx + 1], refB = d[sIdx + 2];
  const tolSq = tolerance * tolerance * 3;
  // Flood fill with one state byte per pixel. Grow the frontier only when needed.
  const mask = new Uint8Array(w * h);
  let stack = new Int32Array(4096);
  let count = 0;
  let minX = startX, maxX = startX, minY = startY, maxY = startY;
  function visit(p) {
    if (mask[p]) return;
    const i = p * 4;
    const dr = d[i] - refR, dg = d[i + 1] - refG, db = d[i + 2] - refB;
    if (d[i + 3] < 8 || dr * dr + dg * dg + db * db > tolSq) {
      mask[p] = 1;
      return;
    }
    mask[p] = 2;
    if (count === stack.length) {
      const bigger = new Int32Array(stack.length * 2);
      bigger.set(stack);
      stack = bigger;
    }
    stack[count++] = p;
  }
  visit(startY * w + startX);
  while (count) {
    const p = stack[--count];
    const x = p % w, y = (p - x) / w;
    minX = Math.min(x, minX);
    maxX = Math.max(x, maxX);
    minY = Math.min(y, minY);
    maxY = Math.max(y, maxY);
    if (x > 0) visit(p - 1);
    if (x < w - 1) visit(p + 1);
    if (y > 0) visit(p - w);
    if (y < h - 1) visit(p + w);
  }
  minX = Math.max(0, minX - 1);
  minY = Math.max(0, minY - 1);
  maxX = Math.min(w - 1, maxX + 1);
  maxY = Math.min(h - 1, maxY + 1);
  const bw = maxX - minX + 1, bh = maxY - minY + 1;
  beginEdit();
  snapshotArea(minX, minY, bw, bh);
  // Each rejected neighbor touches the selection. Feather it only once.
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const p = y * w + x;
      if (mask[p] === 2) d[p * 4 + 3] = 0;
      else if (mask[p] === 1 && x && y && x < w - 1 && y < h - 1) {
        d[p * 4 + 3] = Math.round(d[p * 4 + 3] * 0.55);
      }
    }
  }
  ctx.putImageData(imgData, 0, 0, minX, minY, bw, bh);
}

function applySoftBrush(x0, y0, x1, y1, radius, mode) {
  if (!origPixels) return;
  const w = canvas.width, h = canvas.height;
  const minX = Math.max(0, Math.floor(Math.min(x0, x1) - radius - 1));
  const maxX = Math.min(w - 1, Math.ceil(Math.max(x0, x1) + radius + 1));
  const minY = Math.max(0, Math.floor(Math.min(y0, y1) - radius - 1));
  const maxY = Math.min(h - 1, Math.ceil(Math.max(y0, y1) + radius + 1));
  const bw = maxX - minX + 1;
  const bh = maxY - minY + 1;
  if (bw <= 0 || bh <= 0) return;

  snapshotArea(minX, minY, bw, bh);
  const patch = ctx.getImageData(minX, minY, bw, bh);
  const pd = patch.data;
  const od = origPixels.data;

  const distSteps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / Math.max(1, radius * 0.25)));
  for (let s = 0; s <= distSteps; s++) {
    const t = distSteps === 0 ? 0 : s / distSteps;
    const cx = x0 + (x1 - x0) * t;
    const cy = y0 + (y1 - y0) * t;

    const sx0 = Math.max(minX, Math.floor(cx - radius));
    const sx1 = Math.min(maxX, Math.ceil(cx + radius));
    const sy0 = Math.max(minY, Math.floor(cy - radius));
    const sy1 = Math.min(maxY, Math.ceil(cy + radius));

    for (let py = sy0; py <= sy1; py++) {
      for (let px = sx0; px <= sx1; px++) {
        const dist = Math.hypot(px - cx, py - cy);
        if (dist > radius) continue;
        // Smooth radial falloff
        const falloff = Math.pow(1 - dist / radius, 1.4);
        const pIdx = ((py - minY) * bw + (px - minX)) * 4;
        if (mode === "eraser") {
          const keep = Math.max(0, 1 - falloff * 0.72);
          pd[pIdx + 3] = Math.round(pd[pIdx + 3] * keep);
        } else if (mode === "restore") {
          const oIdx = (py * w + px) * 4;
          const mix = Math.min(1, falloff * 0.85);
          pd[pIdx] = Math.round(pd[pIdx] * (1 - mix) + od[oIdx] * mix);
          pd[pIdx + 1] = Math.round(pd[pIdx + 1] * (1 - mix) + od[oIdx + 1] * mix);
          pd[pIdx + 2] = Math.round(pd[pIdx + 2] * (1 - mix) + od[oIdx + 2] * mix);
          pd[pIdx + 3] = Math.round(pd[pIdx + 3] * (1 - mix) + od[oIdx + 3] * mix);
        }
      }
    }
  }
  ctx.putImageData(patch, minX, minY);
}

function openEditor(r, trigger) {
  if (activeRecord) return;
  activeRecord = r;
  editorTrigger = trigger;
  activeTool = "pan";
  zoomBg = document.body.className;
  document.querySelector("header").inert = true;
  document.querySelector("main").inert = true;
  document.body.style.overflow = "hidden";
  zoom.hidden = false;
  canvas.width = canvas.height = 0;
  zoomCap.textContent = `正在载入高清去背图 · ${r.character}`;
  applyCanvasView();
  updateServiceUI();
  closeBtn.focus();
  const filename = getCutoutFilename(r);
  const img = new Image();
  img.onload = () => {
    if (activeRecord !== r || editorTrigger !== trigger || activeImage !== img) return;
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    ctx.drawImage(img, 0, 0);
    const meta = `${r.character} · ${r.label} · ${filename} · ${canvas.width} × ${canvas.height}`;
    try {
      // Some browsers allow local file previews but prevent reading canvas pixels.
      ctx.getImageData(0, 0, 1, 1);
      canEdit = true;
      const lockText = isManualLocked(r) ? "已手动精修" : r.method;
      zoomCap.textContent = `${meta} · ${lockText} · 滚轮缩放，拖动平移`;
    } catch {
      zoomCap.textContent = `${meta} · 当前浏览器只支持预览，请通过本地服务点修`;
    }
    fitCanvas();
    updateServiceUI();
  };
  activeImage = img;
  applyImageFallback(img, { cutoutFile: r.cutout }, false, () => {
    if (activeImage !== img) return;
    closeEditor();
    showToast(`无法加载 ${filename}，请检查去背图文件`, "error");
  });
}

let activeImage = null;
function closeEditor() {
  if (isSaving || zoom.hidden) return;
  if (editRevision && editRevision !== exportedRevision &&
      !window.confirm("本次修改尚未保存，放弃修改并关闭吗？")) return;
  zoom.hidden = true;
  document.querySelector("header").inert = false;
  document.querySelector("main").inert = false;
  document.body.style.overflow = "";
  const record = activeRecord;
  activeRecord = activeImage = origPixels = lastPt = null;
  isDrawing = isPanning = canEdit = false;
  canvas.width = canvas.height = 0;
  clearHistory();
  updateServiceUI();
  const target = editorTrigger?.isConnected ? editorTrigger : cardByRecord.get(record)?.card.querySelector(".stage");
  if (target?.isConnected && !target.closest("[hidden]")) target.focus({ preventScroll: true });
  else searchInput.focus({ preventScroll: true });
  editorTrigger = null;
}

function createCard(r, locked, version) {
  const filename = getCutoutFilename(r);
  const card = document.createElement("article");
  card.className = locked ? "card is-manual" : "card";
  const stage = document.createElement("button");
  stage.type = "button";
  stage.className = "stage";
  stage.setAttribute("aria-haspopup", "dialog");
  stage.setAttribute("aria-label", `高清预览与点修 · ${r.character} · ${r.label}`);

  const badge = document.createElement("span");
  if (locked) {
    badge.className = "card-badge is-manual";
    badge.textContent = "已精修 · 锁定";
  } else if (r.method === "native-rgba") {
    badge.className = "card-badge is-native";
    badge.textContent = "原生透明";
  } else {
    badge.className = "card-badge is-auto";
    badge.textContent = "自动去背";
  }

  const img = document.createElement("img");
  img.dataset.cutoutFile = filename;
  img.alt = `${r.character} ${r.label}`;
  img.loading = "lazy";
  applyImageFallback(img, variantByCutout.get(r.cutout) || { cutoutFile: r.cutout }, true);
  stage.append(badge, img);
  stage.addEventListener("click", () => openEditor(r, stage));

  const info = document.createElement("div");
  info.className = "info";
  const islBadge = r.cleaned_islands ? `<span>清理白洞 ${Number(r.cleaned_islands)}</span>` : "";
  info.innerHTML = `
    <p class="info-title">${escapeHtml(r.character)} · ${escapeHtml(r.label)}</p>
    <p class="info-file" title="${escapeHtml(r.cutout)} · ${escapeHtml(r.method)}">${escapeHtml(filename)}</p>
    <div class="metrics">
      <span>透明 ${(r.transparent_ratio*100).toFixed(1)}%</span>
      <span>边框 ${(r.border_transparent_ratio*100).toFixed(1)}%</span>
      <span>主体 ${(r.opaque_subject_ratio*100).toFixed(1)}%</span>
      ${islBadge}
    </div>
  `;
  card.append(stage, info);
  const cached = { card, locked, version };
  cardByRecord.set(r, cached);
  return cached;
}

function render() {
  const terms = query.trim().toLowerCase().split(/\s+/);
  let matches = 0;
  let next = grid.firstElementChild;
  for (const r of QA_DATA.records) {
    const method = displayedMethod(r);
    const locked = method === "manual";
    const version = imageVersions[getCutoutFilename(r)];
    let cached = cardByRecord.get(r);
    if (!cached || cached.locked !== locked || cached.version !== version) {
      const old = cached?.card;
      cached = createCard(r, locked, version);
      if (next === old) next = old.nextElementSibling;
      old?.remove();
    }
    const variant = variantByCutout.get(r.cutout);
    const status = locked ? "manual 手动精修 已精修" :
      `${r.method} 未锁定 ${method === "birefnet" ? "自动去背" : "原生透明"}`;
    const searchable = `${r.character} ${r.label} ${r.file} ${r.cutout} ${variant?.label || ""} ${status}`.toLowerCase();
    const visible = (activeMethod === "all" || activeMethod === method ||
      (activeMethod === "unlocked" && !locked)) && terms.every(term => searchable.includes(term));
    if (visible) matches++;
    cached.card.hidden = !visible;
    // Preserve card identity and loaded images when filters change.
    if (next !== cached.card) grid.insertBefore(cached.card, next);
    next = cached.card.nextElementSibling;
  }
  while (next) {
    const stale = next;
    next = stale.nextElementSibling;
    stale.remove();
  }
  emptyState.hidden = matches > 0;
  resultCount.textContent = `${matches} / ${QA_DATA.records.length} 张`;
}

canvas.addEventListener("pointerdown", e => {
  if (!e.isPrimary || e.button !== 0 || !canEdit || isSaving || activeTool === "pan") return;
  if (!origPixels) origPixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const pt = getCanvasPoint(e);
  if (activeTool === "wand") {
    magicWandErase(pt.x, pt.y, Number(wandTol.value));
  } else {
    isDrawing = true;
    beginEdit();
    canvas.setPointerCapture(e.pointerId);
    lastPt = pt;
    applySoftBrush(pt.x, pt.y, pt.x, pt.y, Number(brushSize.value) / 2, activeTool);
  }
});

canvas.addEventListener("pointermove", e => {
  if (!isDrawing || !lastPt || !e.isPrimary) return;
  const pt = getCanvasPoint(e);
  applySoftBrush(lastPt.x, lastPt.y, pt.x, pt.y, Number(brushSize.value) / 2, activeTool);
  lastPt = pt;
});

canvas.addEventListener("lostpointercapture", () => {
  isDrawing = false;
  lastPt = null;
  updateHistoryButtons();
});

zoomViewport.addEventListener("pointerdown", e => {
  if (activeTool !== "pan" || !e.isPrimary || e.button !== 0) return;
  isPanning = true;
  zoomViewport.setPointerCapture(e.pointerId);
  panStart = { x: e.clientX, y: e.clientY, sl: zoomViewport.scrollLeft, st: zoomViewport.scrollTop };
  applyCanvasView();
});
zoomViewport.addEventListener("pointermove", e => {
  if (!isPanning || !e.isPrimary) return;
  zoomViewport.scrollLeft = panStart.sl - (e.clientX - panStart.x);
  zoomViewport.scrollTop = panStart.st - (e.clientY - panStart.y);
});
zoomViewport.addEventListener("lostpointercapture", () => {
  if (!isPanning) return;
  isPanning = false;
  applyCanvasView();
});

zoomViewport.addEventListener("wheel", e => {
  e.preventDefault();
  if (!isDrawing) setScale(currentScale * (e.deltaY < 0 ? 1.18 : 1 / 1.18), e);
}, { passive: false });

document.querySelectorAll("#bgSwitch button").forEach(btn => {
  btn.addEventListener("click", () => {
    document.body.className = btn.dataset.bg;
    selectSegment("bgSwitch", "bg", btn.dataset.bg);
  });
});

document.querySelectorAll("#methodFilter button").forEach(btn => {
  btn.addEventListener("click", () => {
    activeMethod = btn.dataset.method;
    selectSegment("methodFilter", "method", activeMethod);
    render();
  });
});

document.querySelectorAll("#toolSwitch button").forEach(btn => {
  btn.addEventListener("click", () => { activeTool = btn.dataset.tool; applyCanvasView(); });
});
document.querySelectorAll("#zoomBgSwitch button").forEach(btn => {
  btn.addEventListener("click", () => { zoomBg = btn.dataset.zbg; applyCanvasView(); });
});

wandTol.addEventListener("input", () => { wandTolVal.textContent = wandTol.value; });
brushSize.addEventListener("input", () => { brushSizeVal.textContent = brushSize.value + "px"; });
document.getElementById("fitBtn").addEventListener("click", fitCanvas);
undoBtn.addEventListener("click", doUndo);
resetEditBtn.addEventListener("click", () => {
  if (!origPixels) return;
  beginEdit();
  snapshotArea(0, 0, canvas.width, canvas.height);
  ctx.putImageData(origPixels, 0, 0);
  editRevision = 0;
  updateHistoryButtons();
});

function canvasPng() {
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error("无法导出 PNG，请检查可用内存")), "image/png");
  });
}

downloadBtn.addEventListener("click", async () => {
  if (!activeRecord || !canvas.width) return;
  const record = activeRecord;
  const revision = editRevision;
  try {
    const a = document.createElement("a");
    const url = canEdit ? URL.createObjectURL(await canvasPng()) : record.cutout;
    a.href = url;
    a.download = getCutoutFilename(record);
    document.body.appendChild(a);
    a.click();
    a.remove();
    if (url.startsWith("blob:")) setTimeout(() => URL.revokeObjectURL(url), 30000);
    if (activeRecord === record) exportedRevision = revision;
  } catch (err) {
    showToast(err.message, "error");
  }
});

manualSyncBtn.addEventListener("click", async () => {
  if (!serverOnline || isBusy) return;
  isBusy = true;
  const prevText = manualSyncBtn.textContent;
  manualSyncBtn.textContent = "同步中...";
  updateServiceUI();
  try {
    const res = await fetch("/api/sync", { method: "POST" });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      throw new Error(data.error || `HTTP ${res.status}`);
    }
    lastSyncAt = data.syncedAt || new Date().toISOString();
    applyManualFilesFromServer(data.manualFiles);
    const ts = Date.now();
    (data.overwritten || []).forEach(item => {
      const fname = (item.cutoutFile || "").split("/").pop();
      if (fname) imageVersions[fname] = ts;
    });
    updateSummaryAndCounts();
    render();
    const overCnt = (data.overwritten || []).length;
    const thumbCnt = (data.refreshedThumbs || []).length;
    showToast(
      overCnt > 0
        ? `同步完成：覆盖 ${overCnt} 张精修图，刷新 ${thumbCnt} 张缩略图`
        : `同步完成：当前已锁定 ${manualSet.size} 张，无新增变更`,
      "success"
    );
  } catch (err) {
    showToast(`手动同步失败：${err.message}`, "error", 5000);
  } finally {
    isBusy = false;
    manualSyncBtn.textContent = prevText;
    updateServiceUI();
  }
});

saveManualBtn.addEventListener("click", async () => {
  if (!activeRecord || !canEdit || !serverOnline || isBusy || isDrawing || serverReadOnly) return;
  const filename = getCutoutFilename(activeRecord);
  isSaving = isBusy = true;
  const prevText = saveManualBtn.textContent;
  saveManualBtn.textContent = "正在保存";
  updateServiceUI();
  try {
    const blob = await canvasPng();
    if (blob.size >= maxFileBytes) throw new Error("PNG 超出上传限制，请下载后放入 assets/cutouts-manual/");
    const dataUrl = await readFileAsDataUrl(blob);
    const res = await fetch("/api/save-manual-cutout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ filename, pngBase64: dataUrl })
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      throw new Error(data.error || `HTTP ${res.status}`);
    }
    lastSyncAt = data.syncedAt || new Date().toISOString();
    applyManualFilesFromServer(data.manualFiles);
    manualSet.add(filename.toLowerCase());
    const ts = Date.now();
    imageVersions[filename] = ts;
    origPixels = null;
    clearHistory();
    updateSummaryAndCounts();
    render();

    const isl = activeRecord.cleaned_islands ? ` · 清理封闭白洞 ${activeRecord.cleaned_islands} 处` : "";
    zoomCap.textContent = `${activeRecord.character} · ${activeRecord.label}（${filename}）｜ 已手动精修（manual 锁定）${isl} ｜ 已于 ${formatLocalTime(lastSyncAt)} 保存并同步`;
    showToast(`已保存 ${filename} 到 manual 并完成覆盖与缩略图刷新`, "success", 4200);
  } catch (err) {
    showToast(`保存同步失败：${err.message}`, "error", 5200);
  } finally {
    isSaving = isBusy = false;
    saveManualBtn.textContent = prevText;
    updateServiceUI();
  }
});

searchInput.addEventListener("input", () => { query = searchInput.value; render(); });
document.getElementById("clearSearch").addEventListener("click", () => {
  searchInput.value = query = "";
  document.querySelector("#methodFilter [data-method=all]").click();
  searchInput.focus();
});
closeBtn.addEventListener("click", closeEditor);
zoom.addEventListener("click", e => { if (e.target === zoom) closeEditor(); });
window.addEventListener("beforeunload", e => {
  if (!isSaving && (!editRevision || exportedRevision === editRevision)) return;
  e.preventDefault();
  e.returnValue = true;
});
window.addEventListener("keydown", e => {
  if (e.isComposing) return;
  if (zoom.hidden) {
    if (e.key === "/" && !e.ctrlKey && !e.metaKey && !e.altKey && !e.target.matches("input, select, textarea")) {
      e.preventDefault();
      searchInput.focus();
      searchInput.select();
    }
    return;
  }
  if (e.key === "Escape") closeEditor();
  else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
    e.preventDefault();
    doUndo();
  }
});

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function updateInboxBadge(total) {
  const n = Number(total) || 0;
  inboxBadge.textContent = String(n);
  inboxBadge.hidden = n <= 0;
}

let qaRequest = 0;
async function refreshQaDataFromServer() {
  const request = ++qaRequest;
  try {
    const [fresh, atlas] = await Promise.all(["cutout_qa", "characters"].map(async name => {
      const res = await fetch("./data/" + name + ".json", { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    }));
    if (request !== qaRequest || !Array.isArray(fresh?.records)) return;
    (await window.atlasMediaReady)?.(atlas, fresh);
    indexVariants(atlas);
    const current = new Map(QA_DATA.records.map(r => [r.cutout, r]));
    QA_DATA.records = fresh.records.map(r => {
      const existing = current.get(r.cutout);
      return existing && JSON.stringify(existing) === JSON.stringify(r) ? existing : r;
    });
    QA_DATA.failed = fresh.failed || [];
    QA_DATA.skipped = fresh.skipped || [];
    updateSummaryAndCounts();
    render();
  } catch {
    // Non-fatal fallback
  }
}

function applyInboxState(state) {
  ++inboxRequest;
  inboxState = state;
  updateInboxBadge((state.pendingCount || 0) + (state.duplicateCount || 0));
  renderInboxPanel();
}

async function fetchInboxStatus(silent = false) {
  if (!serverOnline || inboxUploading) return;
  const request = ++inboxRequest;
  try {
    const res = await fetch("/api/inbox/status", { cache: "no-store" });
    const data = await res.json();
    if (!res.ok || !data.ok) throw new Error(data.error || `HTTP ${res.status}`);
    if (request === inboxRequest) applyInboxState(data);
  } catch (err) {
    if (!silent && request === inboxRequest) showToast(`读取收件箱状态失败：${err.message}`, "error");
  }
}

function renderUploadFeed(ingestSummary, uploadedList, rejected) {
  const rows = rejected.map(item => `<div class="upload-item is-dup"><strong>未上传 · ${escapeHtml(item.filename)}</strong><span>${escapeHtml(item.error)}</span></div>`);
  (ingestSummary.accepted || []).forEach(it => {
    if (it.registered) {
      rows.push(`<div class="upload-item is-ok"><span><strong>入库成功</strong> · ${escapeHtml(it.sourceRel)} → ${escapeHtml(it.targetRel)}（${escapeHtml(it.kindLabel)}）</span><span>${it.cutoutEligible ? "已触发增量去背" : "保留原图"}</span></div>`);
    } else {
      rows.push(`<div class="upload-item is-pending"><span><strong>移入待认领</strong> · ${escapeHtml(it.sourceRel)} → ${escapeHtml(it.targetRel)}（建议：${escapeHtml(it.kindLabel)}）</span><span>请在下方选择角色确认</span></div>`);
    }
  });
  (ingestSummary.duplicates || []).forEach(d => {
    rows.push(`<div class="upload-item is-dup"><span><strong>命中重复拦截</strong> · ${escapeHtml(d.sourceRel)} ≈ ${escapeHtml(d.matchFile)}</span><span>${escapeHtml(d.reason)}</span></div>`);
  });
  if (rows.length === 0 && uploadedList && uploadedList.length > 0) {
    rows.push(`<div class="upload-item"><span>已处理 ${uploadedList.length} 张上传文件</span><span>完成</span></div>`);
  }
  uploadResultFeed.innerHTML = rows.join("");
  uploadResultFeed.hidden = rows.length === 0;
}

function renderInboxPanel() {
  if (!inboxState) return;
  const st = inboxState;
  const ingestTime = st.lastIngestAt ? ` · 最近扫描 ${formatLocalTime(st.lastIngestAt)}` : "";
  inboxPanelMeta.textContent =
    `当前图谱 ${st.characterCount} 组角色 · ${st.coupleCount} 组 CP/群像 · 待认领 ${st.pendingCount} 张 · 拦截重复 ${st.duplicateCount} 张${ingestTime}`;

  // 1) Pending list
  pendingHeading.textContent = `待认领队列 (${st.pendingCount})`;
  if (!st.pending || st.pending.length === 0) {
    pendingListEl.innerHTML = `<div class="inbox-empty">当前没有待认领图片。文件名含角色线索的图片会自动归档，未识别角色的新图会在此排队供你一键认领。</div>`;
  } else {
    // Keep unsent edits, selected members and focus when other items are claimed.
    let wrap = pendingListEl.querySelector(".pending-grid");
    if (!wrap) {
      wrap = document.createElement("div");
      wrap.className = "pending-grid";
      pendingListEl.replaceChildren(wrap);
    }
    const retained = new Set(st.pending.map(item => item.file));
    const pendingCards = new Map();
    for (const card of [...wrap.children]) {
      if (retained.has(card.dataset.file)) pendingCards.set(card.dataset.file, card);
      else card.remove();
    }
    st.pending.forEach(item => {
      if (pendingCards.has(item.file)) return;
      const card = document.createElement("article");
      card.className = "pending-card";
      card.dataset.file = item.file;

      const defaultMode =
        item.suggestedKind === "cp-two-shot" ? "cp"
        : item.suggestedKind === "group-scene" ? "group"
        : "variant";

      const selectedMembers = [];
      const chars = st.characters || [];

      card.innerHTML = `
        <div class="pending-preview">
          <span class="pending-tag${item.cutoutEligible ? " is-cutout" : ""}">${item.cutoutEligible ? "纯白底单人 · 认领后自动去背" : escapeHtml(item.suggestedKindLabel || "保留原图不去背")}</span>
          <img alt="${escapeHtml(item.originalName || item.file)}" loading="lazy">
        </div>
        <div class="pending-body">
          <p class="pending-file">${escapeHtml(item.file)}</p>
          <p class="pending-sub">原文件名：${escapeHtml(item.originalName || "-")} ｜ 尺寸：${escapeHtml(item.dims || "-")} ｜ ${escapeHtml(item.reason || "")}</p>
          <div class="pending-form-row">
            <label>归类方式</label>
            <select class="pending-select js-mode">
              <option value="variant"${defaultMode === "variant" ? " selected" : ""}>单人变体差分立绘</option>
              <option value="cover">单人主立绘（置顶为封面）</option>
              <option value="cp"${defaultMode === "cp" ? " selected" : ""}>双人 CP 同框（整图不去背）</option>
              <option value="group"${defaultMode === "group" ? " selected" : ""}>多人合照群像（整图不去背）</option>
            </select>
          </div>
          <div class="pending-form-row">
            <label class="js-char-label">选择归属角色（可输入名称或别名筛选）</label>
            <input type="search" class="pending-input js-char-filter" placeholder="输入角色名、别名或 ID 筛选...">
            <div style="display:flex;gap:6px;">
              <select class="pending-select js-char-select"></select>
              <button type="button" class="action-btn js-add-member" hidden style="height:32px;padding:0 10px;font-size:12px;">+ 添加成员</button>
            </div>
            <div class="pending-member-chips js-member-chips" hidden></div>
          </div>
          <div class="pending-form-row">
            <label>标签或标题 / 备注（可选）</label>
            <input type="text" class="pending-input js-label" placeholder="例如：夏日皮肤 / 摸鱼双人同框">
          </div>
          <div class="pending-form-row">
            <label>画师署名与出处链接（可选）</label>
            <div style="display:grid;grid-template-columns:1fr 1.4fr;gap:6px;">
              <input type="text" class="pending-input js-creator" placeholder="画师署名" value="网页收件箱认领">
              <input type="text" class="pending-input js-source" placeholder="原帖 URL（可选）">
            </div>
          </div>
          <div class="pending-actions">
            <button type="button" class="btn-primary-sm js-confirm">确认入库并同步</button>
            <button type="button" class="btn-danger-sm js-discard">放弃删除</button>
          </div>
        </div>
      `;

      applyImageFallback(card.querySelector("img"), {file: item.file});
      const modeSel = card.querySelector(".js-mode");
      const charLabel = card.querySelector(".js-char-label");
      const filterInput = card.querySelector(".js-char-filter");
      const charSel = card.querySelector(".js-char-select");
      const addMemberBtn = card.querySelector(".js-add-member");
      const chipsBox = card.querySelector(".js-member-chips");
      const labelInput = card.querySelector(".js-label");
      const creatorInput = card.querySelector(".js-creator");
      const sourceInput = card.querySelector(".js-source");
      const confirmBtn = card.querySelector(".js-confirm");
      const discardBtn = card.querySelector(".js-discard");

      confirmBtn.disabled = discardBtn.disabled = serverReadOnly;
      modeSel.setAttribute("aria-label", "归类方式");
      filterInput.setAttribute("aria-label", "筛选角色名、别名或 ID");
      charSel.setAttribute("aria-label", "选择归属角色");
      labelInput.setAttribute("aria-label", "标签或标题");
      creatorInput.setAttribute("aria-label", "画师署名");
      sourceInput.setAttribute("aria-label", "原帖 URL");

      function fillCharOptions(keyword = "") {
        const kw = keyword.trim().toLowerCase();
        const currentVal = charSel.value;
        const filtered = chars.filter(c => {
          if (!kw) return true;
          const hay = `${c.id} ${c.name} ${(c.aliases || []).join(" ")}`.toLowerCase();
          return hay.includes(kw);
        });
        charSel.innerHTML = `<option value="">${filtered.length ? "请选择角色" : "没有匹配角色"}</option>` +
          filtered.map(c => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.name)} (${escapeHtml(c.id)})</option>`).join("");
        if (currentVal && filtered.some(c => c.id === currentVal)) charSel.value = currentVal;
        else if (kw && filtered.length === 1) charSel.value = filtered[0].id;
      }

      function renderMemberChips() {
        chipsBox.innerHTML = selectedMembers
          .map(id => {
            const c = chars.find(x => x.id === id);
            return `<span class="member-chip">${escapeHtml(c ? c.name : id)}<button type="button" data-remove="${escapeHtml(id)}" title="移除">×</button></span>`;
          })
          .join("");
        chipsBox.querySelectorAll("button[data-remove]").forEach(btn => {
          btn.addEventListener("click", () => {
            const idx = selectedMembers.indexOf(btn.dataset.remove);
            if (idx >= 0) selectedMembers.splice(idx, 1);
            renderMemberChips();
          });
        });
      }

      function syncModeUI() {
        const m = modeSel.value;
        const isMulti = m === "cp" || m === "group";
        addMemberBtn.hidden = !isMulti;
        chipsBox.hidden = !isMulti;
        charLabel.textContent = isMulti
          ? (m === "cp" ? "选择双人 CP 成员（点击「+ 添加成员」选 2 位）" : "选择群像出镜角色（点击「+ 添加成员」可多选）")
          : "选择归属角色（可输入名称或别名筛选）";
      }

      fillCharOptions("");
      syncModeUI();

      filterInput.addEventListener("input", () => fillCharOptions(filterInput.value));
      modeSel.addEventListener("change", syncModeUI);
      addMemberBtn.addEventListener("click", () => {
        const id = charSel.value;
        if (!id) return showToast("请先选择角色");
        if (modeSel.value === "cp" && selectedMembers.length >= 2) {
          return showToast("双人 CP 只能选择两位角色，多人请切换到群像");
        }
        if (!selectedMembers.includes(id)) {
          selectedMembers.push(id);
          renderMemberChips();
          filterInput.value = "";
          charSel.value = "";
          fillCharOptions();
          filterInput.focus();
        }
      });

      confirmBtn.addEventListener("click", async () => {
        const m = modeSel.value;
        const payload = {
          file: item.file,
          mode: m,
          label: labelInput.value.trim(),
          creator: creatorInput.value.trim(),
          sourceUrl: sourceInput.value.trim()
        };
        if (payload.sourceUrl && !isHttpUrl(payload.sourceUrl)) {
          showToast("原帖链接需为 HTTP 或 HTTPS 地址", "error");
          sourceInput.focus();
          return;
        }
        if (m === "cover" || m === "variant") {
          if (!charSel.value) {
            showToast("请先选择归属角色", "error");
            return;
          }
          payload.charId = charSel.value;
        } else {
          const members = [...selectedMembers];
          if (m === "cp" && members.length !== 2) {
            showToast("请通过「+ 添加成员」选定两位出镜角色", "error");
            return;
          }
          if (members.length < 1) {
            showToast("请至少添加 1 位出镜角色", "error");
            return;
          }
          payload.members = members;
        }

        confirmBtn.disabled = true;
        discardBtn.disabled = true;
        confirmBtn.textContent = item.cutoutEligible && (m === "cover" || m === "variant") ? "入库去背中..." : "入库同步中...";
        try {
          const res = await fetch("/api/inbox/resolve-pending", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload)
          });
          const data = await res.json();
          if (!res.ok || !data.ok) throw new Error(data.error || `HTTP ${res.status}`);
          lastSyncAt = data.syncedAt || lastSyncAt;
          applyInboxState(data.status);
          updateServiceUI();
          if (data.cutoutRan) {
            await refreshQaDataFromServer();
          }
          showToast(`已成功归档入库${data.cutoutRan ? "并完成增量去背" : "并刷新缩略图"}`, "success", 4200);
        } catch (err) {
          showToast(`认领入库失败：${err.message}`, "error", 5000);
          confirmBtn.disabled = false;
          discardBtn.disabled = false;
          confirmBtn.textContent = "确认入库并同步";
        }
      });

      discardBtn.addEventListener("click", async () => {
        if (!window.confirm(`确定放弃并删除待认领图片 ${item.file} 吗？`)) return;
        confirmBtn.disabled = true;
        discardBtn.disabled = true;
        try {
          const res = await fetch("/api/inbox/resolve-pending", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ file: item.file, mode: "discard" })
          });
          const data = await res.json();
          if (!res.ok || !data.ok) throw new Error(data.error || `HTTP ${res.status}`);
          applyInboxState(data.status);
          showToast(`已移除待认领图片 ${item.file}`, "info");
        } catch (err) {
          showToast(`删除失败：${err.message}`, "error");
          confirmBtn.disabled = false;
          discardBtn.disabled = false;
        }
      });

      wrap.appendChild(card);
    });
  }

  // 2) Duplicate comparison list
  duplicateHeading.textContent = `重复图并排对比区 (${st.duplicateCount})`;
  clearDupBtn.disabled = !st.duplicateCount || serverReadOnly;
  if (!st.duplicates || st.duplicates.length === 0) {
    duplicateListEl.innerHTML = `<div class="inbox-empty">当前重复隔离区为空。被 MD5 或 dHash 视觉查重拦截的重复图片会在此与存量原图并排展示。</div>`;
  } else {
    duplicateListEl.innerHTML = `<div class="dup-grid">${st.duplicates
      .map(d => `
        <article class="dup-card">
          <div class="dup-compare">
            <div class="dup-side">
              <span class="dup-side-label">拦截新图（已隔离）${d.newDims ? " · " + escapeHtml(d.newDims) : ""}</span>
              <img data-file="${escapeHtml(d.quarantinedUrl)}" alt="拦截重复图" loading="lazy">
              <span class="dup-side-file">${escapeHtml(d.quarantinedFile || d.quarantinedRel)}</span>
            </div>
            <div class="dup-side">
              <span class="dup-side-label">命中存量原图${d.existingDims ? " · " + escapeHtml(d.existingDims) : ""}</span>
              ${d.matchUrl ? `<img data-file="${escapeHtml(d.matchUrl)}" alt="存量原图" loading="lazy">` : `<div class="inbox-empty">无匹配预览</div>`}
              <span class="dup-side-file">${escapeHtml(d.matchFile || "-")}</span>
            </div>
          </div>
          <div class="dup-verdict">
            <span>判定：${escapeHtml(d.reason || "疑似重复")}</span>
            <span>${d.hamming != null ? `Hamming=${Number(d.hamming)} · L1=${Number(d.l1)}` : ""}</span>
          </div>
        </article>
      `)
      .join("")}</div>`;
    duplicateListEl.querySelectorAll("img[data-file]").forEach(img => {
      // Inbox URLs are already encoded by the server. The loader encodes raw file names.
      applyImageFallback(img, {file: decodeURIComponent(img.dataset.file)});
    });
  }

  // 3) Watchlist summary
  if (st.watchlist) {
    const wl = st.watchlist;
    const lc = wl.ledgerCounts || { pixiv: 0, bilibili: 0, other: 0 };
    watchlistSummaryTitle.textContent =
      `固定信源清单（${wl.sourcesCount} 个信源 · 已处理账本 Pixiv ${lc.pixiv} / B站 ${lc.bilibili} / 其他 ${lc.other} · 待补空缺 ${(wl.targetedGapQueue || []).length} 位）`;
    const srcChips = (wl.sources || [])
      .map(s => isHttpUrl(s.url)
        ? `<a class="wl-chip" href="${escapeHtml(s.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(s.name)}${s.lastSeenArtworkId ? " · #" + escapeHtml(s.lastSeenArtworkId) : ""}</a>`
        : `<span class="wl-chip">${escapeHtml(s.name)}</span>`)
      .join("");
    const gapChips = (wl.targetedGapQueue || [])
      .map(g => `<span class="wl-chip is-gap" title="${escapeHtml(g.need || "")}">空缺：${escapeHtml(g.name)}</span>`)
      .join("");
    watchlistContent.innerHTML = `<div class="watchlist-chips">${srcChips}${gapChips}</div>`;
  }
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error(`读取文件失败：${file.name}`));
    reader.readAsDataURL(file);
  });
}

function isHttpUrl(value) {
  try { return ["https:", "http:"].includes(new URL(value).protocol); }
  catch { return false; }
}

// The local API accepts 48 MiB of JSON. Account for base64 and names before
// reading files into memory. A batch is released before encoding the next one.
const maxFileBytes = 48 * 1024 * 1024 * 3 / 4 - 4096;
function planUploads(files) {
  const batches = [];
  const rejected = [];
  let bytes = 0;
  for (const f of files) {
    if (!/\.(png|jpe?g|webp)$/i.test(f.name) || !f.size) {
      rejected.push({ filename: f.name, error: "请选择有效的 PNG、JPG 或 WebP 图片" });
      continue;
    }
    if (f.size >= maxFileBytes) {
      rejected.push({ filename: f.name, error: "单图超过上传限制，请直接放入 inbox_raw/" });
      continue;
    }
    if (!batches.length || bytes + f.size >= maxFileBytes || batches.at(-1).length === 64) {
      batches.push([]);
      bytes = 0;
    }
    batches.at(-1).push(f);
    bytes += f.size + 4096;
  }
  return { batches, rejected };
}

async function uploadBatch(batch) {
  const files = [];
  for (const f of batch) {
    files.push({ filename: f.name, dataUrl: await readFileAsDataUrl(f) });
  }
  const res = await fetch("/api/inbox/upload", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ files })
  });
  const data = await res.json();
  if (!res.ok || !data.ok) {
    if (data.rejected?.length === files.length) return data;
    throw new Error(data.error || `HTTP ${res.status}`);
  }
  return data;
}

async function handleInboxFilesUpload(fileList) {
  if (!serverOnline || serverReadOnly || inboxUploading) return;
  const { batches, rejected } = planUploads(Array.from(fileList || []));
  const total = { accepted: [], duplicates: [] };
  const uploaded = [];
  const prevTitle = dropZoneTitle.textContent;
  let needsRefresh = false;
  ++inboxRequest;
  inboxUploading = true;
  inboxDropZone.classList.add("is-busy");
  updateServiceUI();
  renderUploadFeed(total, uploaded, rejected);
  try {
    for (const [i, batch] of batches.entries()) {
      dropZoneTitle.textContent = `正在上传并查重 · 第 ${i + 1} / ${batches.length} 批 · 本批 ${batch.length} 张`;
      const data = await uploadBatch(batch);
      rejected.push(...(data.rejected || []));
      uploaded.push(...(data.uploaded || []));
      const s = data.ingest?.summary;
      if (s) {
        total.accepted.push(...(s.accepted || []));
        total.duplicates.push(...(s.duplicates || []));
        needsRefresh ||= s.cutoutNewCount > 0;
        if (s.autoRegisteredCount) lastSyncAt = data.ingest.ingestedAt || lastSyncAt;
      }
      if (data.status) applyInboxState(data.status);
      renderUploadFeed(total, uploaded, rejected);
    }
    const registered = total.accepted.filter(item => item.registered).length;
    const pending = total.accepted.length - registered;
    const info = `入库 ${registered} 张，待认领 ${pending} 张，重复 ${total.duplicates.length} 张`;
    showToast(rejected.length ? info + `，未上传 ${rejected.length} 张` : info, rejected.length ? "error" : "success", 4800);
  } catch (err) {
    showToast(`已上传 ${uploaded.length} 张。处理已暂停，请刷新收件箱查看结果。\n${err.message}`, "error", 6500);
  } finally {
    if (needsRefresh) await refreshQaDataFromServer();
    inboxUploading = false;
    inboxDropZone.classList.remove("is-busy");
    dropZoneTitle.textContent = prevTitle;
    inboxFileInput.value = "";
    updateServiceUI();
  }
}

function toggleInbox(opening) {
  inboxPanel.hidden = !opening;
  inboxToggleBtn.classList.toggle("is-active", opening);
  inboxToggleBtn.setAttribute("aria-expanded", String(opening));
  if (opening) {
    const bar = document.querySelector(".bar");
    inboxPanel.style.scrollMarginTop = (getComputedStyle(bar).position === "sticky" ? bar.offsetHeight + 8 : 8) + "px";
    inboxPanel.scrollIntoView({ block: "start" });
    fetchInboxStatus();
  } else {
    inboxToggleBtn.focus();
  }
}

inboxToggleBtn.addEventListener("click", () => toggleInbox(inboxPanel.hidden));
inboxCloseBtn.addEventListener("click", () => toggleInbox(false));
inboxRefreshBtn.addEventListener("click", () => fetchInboxStatus());

inboxDropZone.addEventListener("click", e => {
  if (!inboxUploading && e.target !== inboxFileInput) inboxFileInput.click();
});
inboxDropZone.addEventListener("keydown", e => {
  if ((e.key === "Enter" || e.key === " ") && !inboxUploading) {
    e.preventDefault();
    inboxFileInput.click();
  }
});
inboxFileInput.addEventListener("change", () => {
  if (inboxFileInput.files && inboxFileInput.files.length > 0) {
    handleInboxFilesUpload(inboxFileInput.files);
  }
});
inboxDropZone.addEventListener("dragover", e => {
  e.preventDefault();
  inboxDropZone.classList.add("is-dragover");
});
inboxDropZone.addEventListener("dragleave", () => {
  inboxDropZone.classList.remove("is-dragover");
});
inboxDropZone.addEventListener("drop", e => {
  e.preventDefault();
  inboxDropZone.classList.remove("is-dragover");
  if (e.dataTransfer?.files?.length) {
    handleInboxFilesUpload(e.dataTransfer.files);
  }
});

clearDupBtn.addEventListener("click", async () => {
  if (!serverOnline || clearDupBtn.disabled) return;
  if (!window.confirm("确定清空 inbox_duplicates/ 中的全部隔离重复图吗？此操作不会影响 assets/images/ 中的存量原图。")) return;
  clearDupBtn.disabled = true;
  try {
    const res = await fetch("/api/inbox/clear-duplicates", { method: "POST" });
    const data = await res.json();
    if (!res.ok || !data.ok) throw new Error(data.error || `HTTP ${res.status}`);
    applyInboxState(data.status);
    showToast(`已清空重复隔离区（共移除 ${data.deletedCount} 个文件）`, "success");
  } catch (err) {
    showToast(`清空失败：${err.message}`, "error");
    clearDupBtn.disabled = false;
  }
});

const adminWorkbench = window.AtlasAdminWorkbench
  ? window.AtlasAdminWorkbench.createAdminWorkbench({
      applyImageFallback,
      isOnline: () => serverOnline,
      isReadOnly: () => serverReadOnly,
      showToast,
      openInbox: () => toggleInbox(true)
    })
  : null;

async function startWorkbench() {
  (await window.atlasMediaReady)?.(window.ATLAS_DATA, QA_DATA);
  for (const row of QA_DATA.records) {
    if (row.method === "manual") manualSet.add(row.cutout.split("/").pop().toLowerCase());
  }
  indexVariants(window.ATLAS_DATA);
  selectSegment("bgSwitch", "bg", document.body.className);
  selectSegment("methodFilter", "method", activeMethod);
  updateSummaryAndCounts();
  render();
}
startWorkbench();
const isLocalHostEnv =
  !webpBundle &&
  window.location.protocol !== "file:" &&
  (window.location.hostname === "127.0.0.1" || window.location.hostname === "localhost");
if (isLocalHostEnv) {
  checkLocalServerHealth();
  setInterval(checkLocalServerHealth, 6000);
  document.addEventListener("visibilitychange", checkLocalServerHealth);
} else {
  serverOnline = false;
  updateServiceUI();
}
