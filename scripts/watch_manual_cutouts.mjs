import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");
const manualDir = path.join(root, "assets", "cutouts-manual");
const syncScript = path.join(root, "scripts", "sync_atlas.mjs");

fs.mkdirSync(manualDir, { recursive: true });

function stamp() {
  return new Date().toLocaleTimeString("zh-CN", { hour12: false });
}

function snapshotManualPngs() {
  const map = new Map();
  if (!fs.existsSync(manualDir)) return map;
  for (const entry of fs.readdirSync(manualDir, { withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.toLowerCase().endsWith(".png")) continue;
    try {
      const st = fs.statSync(path.join(manualDir, entry.name));
      if (st.size > 0) {
        map.set(entry.name, `${st.size}:${Math.trunc(st.mtimeMs)}`);
      }
    } catch {
      // File may still be mid-write or transient
    }
  }
  return map;
}

let lastSnapshot = snapshotManualPngs();
let debounceTimer = null;
let syncing = false;
let pendingAfterSync = false;

function runSync(reasonFiles) {
  if (syncing) {
    pendingAfterSync = true;
    return;
  }
  syncing = true;
  console.log(`[${stamp()}] Detected manual PNG change (${reasonFiles.join(", ")}), running sync_atlas.mjs...`);

  const child = spawn(process.execPath, [syncScript], {
    cwd: root,
    stdio: "inherit"
  });

  child.on("close", (code) => {
    syncing = false;
    if (code === 0) {
      console.log(`[${stamp()}] Manual cutout sync finished successfully.`);
    } else {
      console.error(`[${stamp()}] Manual cutout sync exited with code ${code}.`);
    }
    if (pendingAfterSync) {
      pendingAfterSync = false;
      scheduleCheck();
    }
  });
}

function checkForChanges() {
  const next = snapshotManualPngs();
  const changed = [];
  for (const [name, sig] of next.entries()) {
    if (lastSnapshot.get(name) !== sig) {
      changed.push(name);
    }
  }
  lastSnapshot = next;
  if (changed.length > 0) {
    runSync(changed);
  }
}

function scheduleCheck() {
  if (debounceTimer) clearTimeout(debounceTimer);
  debounceTimer = setTimeout(() => {
    debounceTimer = null;
    checkForChanges();
  }, 600);
}

try {
  fs.watch(manualDir, (_eventType, filename) => {
    if (!filename || filename.toLowerCase().endsWith(".png")) {
      scheduleCheck();
    }
  });
} catch (err) {
  console.warn(`[${stamp()}] fs.watch unavailable, relying on polling:`, err.message);
}

setInterval(() => {
  const next = snapshotManualPngs();
  for (const [name, sig] of next.entries()) {
    if (lastSnapshot.get(name) !== sig) {
      scheduleCheck();
      break;
    }
  }
}, 1500);

console.log(`[${stamp()}] Watching ${manualDir} for manual cutout PNGs...`);
if (lastSnapshot.size > 0) {
  console.log(`[${stamp()}] Existing manual PNGs at startup: ${Array.from(lastSnapshot.keys()).join(", ")}`);
  runSync(Array.from(lastSnapshot.keys()));
}
