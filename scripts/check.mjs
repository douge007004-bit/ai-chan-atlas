import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { lstatSync, readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Script } from "node:vm";
import { data, localMedia, outputs, read, root } from "./sync_public.mjs";

for (const [name, content] of Object.entries(outputs())) {
  // An image-only upload can precede the next offline catalogue refresh.
  if (name === "data/local-media.js") {
    const snapshot = JSON.parse(read(name).slice("window.ATLAS_LOCAL_MEDIA = ".length, -2));
    assert.equal(read(name), localMedia(snapshot?.paths || []), name);
    continue;
  }
  assert.equal(read(name), content, "Run node scripts/sync_atlas.mjs to refresh " + name);
}
const app = read("app.js");
new Script(app);
new Script(read("data/characters.js"));
assert(read("index.html").includes("img-src 'self' data:;"));
assert(read("index.html").includes('name="atlas-edition" content="public"'));
new Script(read("cutout-check.js"));
assert(app.includes("assets/placeholder.svg"));
assert(!/<(?:script|img|link)\b[^>]*(?:src|href)=["'](?:https?:)?\/\//i.test(read("index.html")));
assert(read("LICENSE").includes("Copyright (c) 2026 douge007004-bit"));
assert(read("LICENSE").includes("data/characters.js"));
const credits = read("ASSETS.md");
const revision = "3b59e97b1be74c449bd9cffb20e3a0cbb9542294";
const repository = "https://github.com/fuzhu-ai-chan/ai-chan-designs/";
assert(credits.includes("CC BY-NC-SA 4.0") && credits.includes("@甶丶"));
assert(credits.includes("https://creativecommons.org/licenses/by-nc-sa/4.0/"));

const files = new Map();
for (const line of read("assets/SHA256SUMS").trim().split("\n")) {
  const [hash, path] = line.split("  ");
  assert.match(hash, /^[a-f0-9]{64}$/);
  assert.match(path, /^assets\/(?:(?:images|cutouts)\/[a-z0-9-]+\.png|thumbs\/[a-z0-9-]+\.webp)$/);
  assert(!files.has(path), path);
  files.set(path, hash);
}

// Fail closed on unknown embedded chunks, including metadata and appended data.
function checkImage(bytes, name) {
  const png = name.endsWith(".png");
  if (png) {
    assert.equal(bytes.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
  } else {
    assert.equal(bytes.toString("latin1", 0, 4), "RIFF");
    assert.equal(bytes.readUInt32LE(4) + 8, bytes.length);
    assert.equal(bytes.toString("latin1", 8, 12), "WEBP");
  }
  const types = [];
  let pos = png ? 8 : 12;
  while (pos < bytes.length) {
    const start = png ? pos + 4 : pos;
    const type = bytes.toString("latin1", start, start + 4);
    types.push(type);
    const length = png ? bytes.readUInt32BE(pos) : bytes.readUInt32LE(pos + 4);
    if (type === "IHDR" && name.startsWith("assets/cutouts/")) {
      assert.equal(bytes[pos + 17], 6, "Expected RGBA " + name);
    }
    pos += png ? length + 12 : length + 8 + (length & 1);
  }
  assert.equal(pos, bytes.length, name);
  assert.match(types.join(","), png ? /^IHDR,(?:IDAT,)+IEND$/ : /^(?:VP8X,ALPH,)?VP8 $/, name);
}

const all = new Set();
function list(dir = "") {
  for (const entry of readdirSync(resolve(root, dir), { withFileTypes: true })) {
    if (!dir && entry.name === ".git") continue;
    const name = dir + entry.name;
    assert(!entry.isSymbolicLink(), name);
    if (entry.isDirectory()) list(name + "/");
    else {
      assert(entry.isFile(), name);
      all.add(name);
    }
  }
}
list();
const permitted = new Set(read(".gitignore").split("\n")
  .filter(s => s.startsWith("!/") && !s.endsWith("/")).map(s => s.slice(2)));
const manual = JSON.parse(read("data/manual-images.json"));
const extraCredits = read("MANUAL-IMAGES.md");
const optional = new Set();
const ids = new Set();
for (const row of manual.records) {
  assert(!ids.has(row.id) && manual.credits[row.group]?.author && manual.credits[row.group].terms);
  ids.add(row.id);
  if (row.source) assert.match(row.source, /^https:\/\/github\.com\/[^/]+\/[^/]+\/blob\/[0-9a-f]{40}\//);
  else assert.equal(row.group, "own");
  assert.match(row.file, /^assets\/images\/[a-z0-9-]+\.(png|jpg|webp)$/);
  assert.match(row.thumbFile, /^assets\/thumbs\/[a-z0-9-]+\.webp$/);
  if (row.cutoutFile) {
    assert.match(row.cutoutFile, /^assets\/cutouts\/[a-z0-9-]+\.png$/);
    assert(row.qa?.method);
  }
  const credit = extraCredits.split("\n").find(s => s.startsWith("| " + row.id + " | " + row.group + " |"));
  for (const name of [row.file, row.thumbFile, row.cutoutFile].filter(Boolean)) {
    assert(!files.has(name) && !optional.has(name) && permitted.has(name), name);
    assert(credit?.includes("`" + name + "`"), name);
    const entry = manual.files[name];
    assert.match(entry.sha256, /^[a-f0-9]{64}$/);
    assert.match(entry.blob, /^[a-f0-9]{40}$/);
    assert(Number.isSafeInteger(entry.bytes) && entry.bytes > 0);
    optional.add(name);
    if (!all.has(name)) permitted.delete(name);
  }
}
assert.equal(ids.size, 108);
assert.equal(optional.size, 271);
assert.deepEqual(optional, new Set(Object.keys(manual.files)));
assert.deepEqual(all, permitted, "Unexpected or absent public file");
for (const name of all) {
  if (optional.has(name)) {
    const bytes = readFileSync(resolve(root, name));
    const entry = manual.files[name];
    assert.equal(bytes.length, entry.bytes, name);
    assert.equal(createHash("sha256").update(bytes).digest("hex"), entry.sha256, name);
    assert.equal(createHash("sha1").update("blob " + bytes.length + "\0").update(bytes).digest("hex"), entry.blob, name);
  } else if (files.has(name)) {
    const bytes = readFileSync(resolve(root, name));
    assert.equal(createHash("sha256").update(bytes).digest("hex"), files.get(name), name);
    assert(credits.includes("(" + name + ")"), "Credit missing for " + name);
    checkImage(bytes, name);
  } else {
    assert(!/\.(?:jpe?g|webp|gif|png|avif|bmp|ico)$/i.test(name), name);
    assert(lstatSync(resolve(root, name)).size < 2 ** 20, name);
    const text = read(name);
    assert(!text.includes("\0"), "Unexpected binary " + name);
    assert(!/(?:\b[a-z]:[\\/](?:users|documents|program files)|file:\/\/\/|(?:^|[\s"'(])\/(?:home|Users)\/[^/\s]+\/|[\\/]\.(?:codex|ssh|aws)[\\/])/i.test(text), "Local path in " + name);
    assert(!/(?:-----BEGIN (?:[A-Z ]+ )?PRIVATE KEY-----|gh[pousr]_[a-z0-9]{30,}|github_pat_[a-z0-9_]{35,}|AKIA[A-Z0-9]{16}|sk-[a-z0-9_-]{28,}|(?:api[_-]?key|password|access_token|sessionid)\s*[:=]\s*["']?[\w-]{8,})/i.test(text), "Possible secret in " + name);
    if (name.endsWith(".svg")) assert(!/<(?:script|metadata|image|foreignObject)\b|(?:href|onload)\s*=/i.test(text), name);
  }
}

const referenced = new Set();
const absent = new Set();
const characters = new Set(data.characters.map(c => c.id));
let sources = 0;
function link(value) {
  const url = new URL(value);
  assert(url.protocol === "https:" && !url.username && !url.password && !url.hash);
  assert(!/[<>\s]/.test(value), "请使用编码后的公开出处 URL");
  assert(!url.search || (url.hostname === "safebooru.org" && /^\?page=post&s=view&id=\d+$/.test(url.search)));
  sources++;
}
function checkRecord(x) {
  if (!x || typeof x !== "object") return;
  assert(!("remoteUrl" in x));
  if (x.sourceUrl) link(x.sourceUrl);
  (x.videos || []).forEach(link);
  for (const key of ["file", "cover", "images", "thumbFiles", "cutoutFile", "thumbFile", "coverThumb"]) {
    if (!(key in x)) continue;
    for (const value of [x[key]].flat()) {
      if (/^omitted-\d{4,}$/.test(value)) {
        assert(["file", "cover", "images"].includes(key));
        absent.add(value);
      } else {
        assert(files.has(value) && all.has(value), "Unlisted image " + value);
        referenced.add(value);
      }
    }
  }
  Object.values(x).forEach(checkRecord);
}
checkRecord(data);
for (const id of ids) assert(absent.has(id), id);
const report = JSON.parse(read("data/cutout_qa.json"));
const cutouts = JSON.parse(read("data/cutouts.json"));
assert.deepEqual(Object.values(cutouts).sort(), [...files.keys()].filter(f => f.startsWith("assets/cutouts/")).sort());
assert.equal(report.records.length, Object.keys(cutouts).length);
for (const row of report.records) {
  assert.equal(cutouts[row.file], row.cutout);
  assert(files.has("assets/images/" + row.file));
}
assert.equal(read("cutout-check.html"), read("scripts/cutout-check.template.html")
  .replace("/*__QA_PAYLOAD__*/{}", () => JSON.stringify(report).replaceAll("<", "\\u003c")));
assert.deepEqual(referenced, new Set(files.keys()));
assert(absent.size > 0);
assert.equal(files.size, 110);
assert(characters.size > 0);
for (const section of ["characters", "couples", "memes", "derivatives", "realistic3d", "comics"]) {
  const rows = data[section];
  assert.equal(new Set(rows.map(x => x.id)).size, rows.length, section);
  for (const x of rows) {
    for (const id of x.members || x.characters || []) assert(characters.has(id), id);
    if (x.variants) assert(x.variants.length);
    if (x.pages) assert(x.pages.length);
  }
}

// Compare every published original to the fixed GitHub tree and author checksums
// recorded in the release. This offline check does not contact GitHub.
const upstream = new Map();
const seenBlobs = new Set();
const prefix = repository + "blob/" + revision + "/";
for (const line of read("assets/UPSTREAM.tsv").trimEnd().split("\n").slice(1)) {
  const [filename, path, blob, sha256, length] = line.split("\t");
  const file = "assets/images/" + filename;
  assert.equal(files.get(file), sha256, file);
  assert(!upstream.has(file) && !seenBlobs.has(blob), file);
  assert.match(path, /^角色\/[a-z]+\/0[1-5]_[^/]+\/[^/]+\.png$/);
  const bytes = readFileSync(resolve(root, file));
  assert.equal(bytes.length, Number(length), file);
  const header = "blob " + bytes.length + "\0";
  assert.equal(createHash("sha1").update(header).update(bytes).digest("hex"), blob, file);
  const url = prefix + encodeURI(path);
  const row = credits.split("\n").find(s => s.includes("(" + file + ")"));
  assert(row && row.includes("(" + url + ")"), file);
  const stem = filename.slice(0, -4);
  const thumb = "assets/thumbs/" + stem + ".webp";
  const cutout = /^角色\/[^/]+\/0[14]_/.test(path) ? "assets/cutouts/" + filename : undefined;
  assert(files.has(thumb) && row.includes("(" + thumb + ")"), file);
  if (cutout) assert(files.has(cutout) && row.includes("(" + cutout + ")"), file);
  seenBlobs.add(blob);
  upstream.set(file, { url, path, thumb, cutout });
}
assert.equal(upstream.size, 45);

const roles = ["acemusic", "hermes", "kling", "nanbeige", "nano-banana"];
const used = new Set();
const sourcesDoc = read("SOURCES.md");
for (const c of data.characters) {
  const featured = roles.includes(c.id);
  for (const key of ["designSource", "summary", "appearance", "comparison"]) {
    assert.equal(Boolean(c[key]), featured, c.id + " " + key);
  }
  assert(!("personality" in c || "attribution" in c));
  if (!featured) continue;
  const dir = "角色/" + c.id.replace("-", "") + "/";
  const source = repository + "tree/" + revision + "/" + dir.slice(0, -1);
  assert.equal(c.designSource, prefix + encodeURI(dir + "设定.md"));
  assert(sourcesDoc.includes("(" + c.designSource + ")"));
  const variants = c.variants.filter(v => files.has(v.file));
  const group = data.memes.find(x => x.id === "fuzhu-badge-" + c.id);
  assert.equal(variants.length, 7);
  assert.equal(group.images.length, 2);
  assert.equal(variants.filter(v => v.cutoutFile).length, 4);
  assert(group.caption.includes("CC BY-NC-SA 4.0"));
  assert.equal(group.file, group.images[0]);
  assert.equal(group.thumbFile, group.thumbFiles[0]);
  for (const x of [...variants, group]) {
    assert.equal(x.creator, "甶丶");
    assert.equal(decodeURI(x.sourceUrl), source);
    (x.images || [x.file]).forEach((file, index) => {
      const record = upstream.get(file);
      assert(record && record.path.startsWith(dir) && !used.has(file), file);
      assert(file.startsWith("assets/images/" + c.id + "-fuzhu-"));
      assert.equal(x.images ? x.originalSources[index] : x.originalSource, record.url);
      assert.equal(x.images ? x.thumbFiles[index] : x.thumbFile, record.thumb);
      assert.equal(x.cutoutFile, record.cutout);
      if (x.images) {
        assert(record.path.startsWith(dir + "05_头像/"));
        assert(record.path.endsWith(index ? " b.png" : " a.png"));
      }
      used.add(file);
    });
  }
}
assert.deepEqual(used, new Set(upstream.keys()));
console.log("PASS", all.size, "files,", characters.size, "characters,", sources, "source/video entries,",
  files.size, "baseline artwork files,", [...optional].filter(f => all.has(f)).length, "manual files,",
  absent.size - manual.records.filter(row => all.has(row.file)).length, "omitted images");
