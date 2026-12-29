// Run with: node --test scripts/local_server.test.mjs
// Test only a copy of the server and synthetic files on a free loopback port.
import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import { gunzipSync } from "node:zlib";

async function fixture(t, readOnly = true) {
  const tmp = await fs.realpath(os.tmpdir());
  const root = await fs.mkdtemp(path.join(tmp, "atlas-test-"));
  let child;
  t.after(async () => {
    if (child && child.exitCode === null && child.signalCode === null) {
      const exit = once(child, "exit");
      child.kill();
      await exit;
    }
    if (path.dirname(root) === tmp && path.basename(root).startsWith("atlas-test-")) {
      await fs.rm(root, { recursive: true, force: true, maxRetries: 3 });
    }
  });
  await Promise.all(["scripts", "data", "assets/images"].map(dir =>
    fs.mkdir(path.join(root, dir), { recursive: true })
  ));
  const server = path.join(root, "scripts", "local_server.mjs");
  const write = (name, bytes) => fs.writeFile(path.join(root, name), bytes);
  await Promise.all([
    fs.copyFile(new URL("./local_server.mjs", import.meta.url), server),
    write("index.html", "图谱".repeat(800)),
    write("assets/images/sample.png", "test"),
    write("data/characters.json", '{"characters":[{"name":"甲"}]}')
  ]);
  child = spawn(process.execPath, [server], {
    env: { ...process.env, PORT: "0", ATLAS_PREVIEW_ONLY: readOnly ? "1" : "0" },
    cwd: root,
    stdio: ["ignore", "pipe", "inherit"],
    windowsHide: true
  });
  const [output] = await once(child.stdout, "data", { signal: AbortSignal.timeout(5000) });
  const url = output.toString().match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];
  assert.ok(url);
  const request = (route, headers = {}, method = "GET", payload) => new Promise((resolve, reject) => {
    const req = http.request(url + route, { headers, method }, async res => {
      const chunks = [];
      try {
        for await (const chunk of res) chunks.push(chunk);
        resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) });
      } catch (err) {
        reject(err);
      }
    });
    req.on("error", reject);
    req.end(JSON.stringify(payload));
  });
  return { root, request, write };
}

test("gzip, HEAD, revalidation and same-length file replacements", async t => {
  const { request, write } = await fixture(t);
  const gzip = { "Accept-Encoding": "deflate, gzip, br" };
  const [raw, zipped, head, image] = await Promise.all([
    request("/", { "Accept-Encoding": "*, gzip;q=0" }),
    request("/?v=1", gzip),
    request("/index.html", gzip, "HEAD"),
    request("/assets/images/sample.png", gzip)
  ]);
  assert.equal(raw.status, 200);
  assert.equal(raw.headers["content-encoding"], undefined);
  assert.equal(zipped.headers["content-encoding"], "gzip");
  assert.equal(zipped.headers.vary, "Accept-Encoding");
  assert.deepEqual(gunzipSync(zipped.body), raw.body);
  assert.equal(head.headers["content-length"], String(zipped.body.length));
  assert.equal(head.body.length, 0);
  assert.equal(image.headers["content-type"], "image/png");
  assert.equal(image.body.toString(), "test");

  const etag = { "If-None-Match": raw.headers.etag };
  const date = { "If-Modified-Since": raw.headers["last-modified"] };
  const unchanged = await request("/", etag);
  assert.equal(unchanged.status, 304);
  assert.equal(unchanged.body.length, 0);
  assert.equal((await request("/", date)).status, 304);
  assert.equal((await request("/assets/images/sample.png", { "If-None-Match": image.headers.etag })).status, 304);

  await write("index.html", "更新".repeat(800));
  const revised = await request("/", { ...gzip, ...etag, ...date });
  assert.equal(revised.status, 200);
  assert.notEqual(revised.headers.etag, raw.headers.etag);
  assert.equal(gunzipSync(revised.body).toString(), "更新".repeat(800));
});

test("read-only preview and live status data without write side effects", async t => {
  const { request, root, write } = await fixture(t);
  const health = await request("/api/health");
  assert.equal(JSON.parse(health.body).readOnly, true);
  assert.match(health.headers["cache-control"], /no-store/);
  assert.equal((await request("/api/sync", {}, "POST")).status, 403);
  await assert.rejects(fs.stat(path.join(root, "inbox_raw")), { code: "ENOENT" });
  const character = async () => JSON.parse((await request("/api/inbox/status")).body).characters[0].name;
  assert.equal(await character(), "甲");
  assert.equal(await character(), "甲");
  await write("data/characters.json", '{"characters":[{"name":"乙"}]}');
  assert.equal(await character(), "乙");
});

test("only public files and loopback API access, with pending-item validation", async t => {
  const { request, root } = await fixture(t, false);
  const results = await Promise.all([
    request("/api/health", { Host: "example.org" }),
    request("/api/health", { Origin: "https://example.org" }),
    request("/scripts/local_server.mjs"),
    request("/assets/%2e%2e%2fscripts/local_server.mjs"),
    request("/%zz"),
    request("/missing.html"),
    request("/api/inbox/resolve-pending", {}, "POST", { file: "assets/images/sample.png", mode: "discard" })
  ]);
  assert.deepEqual(results.map(result => result.status), [403, 403, 403, 403, 400, 404, 409]);
  assert.equal(await fs.readFile(path.join(root, "assets/images/sample.png"), "utf8"), "test");
});

test("concurrent uploads have independent ingestion results", async t => {
  const { request, write } = await fixture(t, false);
  // Stand-in for the image pipeline. Only the temporary test directory is used.
  await write("scripts/ingest_inbox.mjs", `
    import fs from "node:fs/promises";
    await new Promise(resolve => setTimeout(resolve, 100));
    const files = await fs.readdir("inbox_raw");
    for (const file of files) await fs.rename("inbox_raw/" + file, file);
    await fs.writeFile("data/inbox_last_run.json", JSON.stringify({ files }));
  `);
  const base64 = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, ...Array(24).fill(0)]).toString("base64");
  const names = ["first.png", "second.png"];
  const results = await Promise.all(names.map(filename =>
    request("/api/inbox/upload", {}, "POST", { filename, base64 })
  ));
  results.forEach(({ status, body }, i) => {
    assert.equal(status, 200);
    assert.deepEqual(JSON.parse(body).ingest.summary.files, [names[i]]);
  });
});

test("modules path exposure and admin API localhost/read-only enforcement", async t => {
  const { request, root, write } = await fixture(t, true);
  await fs.mkdir(path.join(root, "modules"), { recursive: true });
  await write("modules/taxonomy.js", "window.AtlasTaxonomy = {};");
  const modRes = await request("/modules/taxonomy.js");
  assert.equal(modRes.status, 200);
  const overviewRes = await request("/api/admin/overview");
  assert.equal(overviewRes.status, 200);
  assert.equal(JSON.parse(overviewRes.body).ok, true);
  const blockedWrite = await request("/api/admin/save-character", {}, "POST", { id: "a", name: "x" });
  assert.equal(blockedWrite.status, 403);
  const blockedHost = await request("/api/admin/overview", { Host: "evil.example" });
  assert.equal(blockedHost.status, 403);
});

test("admin preview, sync, stale edits and restore use a single queue slot", { timeout: 12000 }, async t => {
  const { request, write, root } = await fixture(t, false);
  const post = async (name, payload) => {
    const response = await request("/api/admin/" + name, { "Content-Type": "application/json" }, "POST", payload);
    return { status: response.status, ...JSON.parse(response.body) };
  };
  const a = { workId: "art-a", file: "assets/images/sample.png", label: "A", creator: "旧署名", reviewStatus: "inferred", tags: { outfit: ["短裙"], composition: ["单人"] } };
  const b = { ...a, file: "assets/images/second.png", label: "B", workId: "art-b", reviewStatus: "needs_review", reviewReason: "来源待考" };
  await write("data/characters.json", JSON.stringify({ characters: [{ id: "one", variants: [a, b] }, { id: "two", variants: [a] }] }));
  await write("data/taxonomy_overrides.json", JSON.stringify({ works: { "art-b": { reviewStatus: "needs_review", reviewReason: "来源待考", tags: { style: ["Q版"] } } } }));
  // Exercise the actual sync and image pipeline with synthetic assets in the isolated server.
  const sharp = (await import("sharp")).default;
  for (const v of [a, b]) await write(v.file, await sharp({
    create: { width: 32, height: 48, channels: 3, background: "#506080" }
  }).png().toBuffer());
  for (const name of ["ingest_inbox.mjs", "taxonomy_engine.mjs", "sync_atlas.mjs"]) {
    const code = await fs.readFile(new URL("./" + name, import.meta.url), "utf8");
    await write("scripts/" + name, code.replace('"sharp"', JSON.stringify(import.meta.resolve("sharp"))));
  }
  const edit = { workIds: ["art-a", "art-b", "art-a"], dimension: "outfit", mode: "add", values: ["制服"], creator: "新署名" };
  const preview = await post("preview-batch", edit);
  assert.equal(preview.status, 200);
  assert.equal(preview.changes.length, 2);
  assert.deepEqual(preview.changes[0].fields, { creator: ["旧署名", "新署名"], outfit: ["短裙", "短裙、制服"] });
  assert.equal((await fs.readdir(path.join(root, "data"))).includes("backups"), false);
  assert.equal((await post("batch-tags", { ...edit, creator: "changed", revision: preview.revision })).status, 409);
  assert.equal((await post("preview-batch", { ...edit, dimension: "composition", values: ["双人"] })).status, 400);
  assert.equal((await post("preview-batch", { ...edit, workIds: ["bad"] })).status, 409);
  const done = await post("batch-tags", { ...edit, revision: preview.revision });
  assert.equal(done.status, 200);
  assert.equal(done.updatedCount, 2);
  const shared = done.overview.data.characters.map(c => c.variants[0]);
  for (const v of shared) {
    assert.equal(v.reviewStatus, "inferred");
    assert.equal(v.creator, "新署名");
    assert.deepEqual(v.tags.outfit, ["短裙", "制服"]);
    assert.deepEqual(v.tags.composition, ["单人"]);
  }
  const patches = done.overview.overrides.works;
  assert.equal(patches["art-a"].reviewStatus, "inferred");
  assert.deepEqual(patches["art-a"].tags, { outfit: ["短裙", "制服"] });
  assert.equal(patches["art-b"].reviewStatus, "needs_review");
  assert.equal(patches["art-b"].reviewReason, "来源待考");
  assert.deepEqual(patches["art-b"].tags.style, ["Q版"]);
  assert.equal((await post("save-work", { workId: "art-a", publishedAt: "2026-02-30" })).status, 400);
  const single = await post("save-work", { workId: "art-a", publishedAt: "2026-02-28" });
  assert.equal(single.status, 200);
  assert.equal(single.overview.data.characters[1].variants[0].publishedAt, "2026-02-28");
  assert.equal(single.overview.overrides.works["art-a"].reviewStatus, "inferred");
  const restored = await post("restore", { filename: done.backup.filename });
  assert.equal(restored.status, 200);
  assert.equal(restored.overview.data.characters[1].variants[0].creator, "旧署名");
  assert.equal(restored.overview.data.characters[0].variants[0].publishedAt, undefined);
  assert.equal(restored.overview.overrides.works["art-a"], undefined);
  assert.equal(restored.overview.overrides.works["art-b"].reviewReason, "来源待考");
});
