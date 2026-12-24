// Run with: node --test scripts/build_webp_assets.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import { buildWebpAssets } from "./build_webp_assets.mjs";

sharp.cache(false);

async function createTempWorkspace(t) {
  const tmp = await fs.realpath(os.tmpdir());
  const dir = await fs.mkdtemp(path.join(tmp, "atlas-webp-test-"));
  t.after(async () => {
    if (path.dirname(dir) === tmp && path.basename(dir).startsWith("atlas-webp-test-")) {
      await fs.rm(dir, { recursive: true, force: true, maxRetries: 3 });
    }
  });
  await Promise.all([
    fs.mkdir(path.join(dir, "assets/images/groups"), { recursive: true }),
    fs.mkdir(path.join(dir, "assets/cutouts"), { recursive: true }),
    fs.mkdir(path.join(dir, "out"), { recursive: true })
  ]);
  return { srcRoot: dir, outRoot: path.join(dir, "out") };
}

async function makeRgbPng(filePath, width = 96, height = 96) {
  const buf = Buffer.alloc(width * height * 3);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 3;
      buf[idx] = (x * 7 + y * 3) & 255;
      buf[idx + 1] = (x * 5 + y * 11) & 255;
      buf[idx + 2] = (x * 13 + y * 17) & 255;
    }
  }
  await sharp(buf, { raw: { width, height, channels: 3 } }).png().toFile(filePath);
}

async function makeCutoutPng(filePath, width = 96, height = 96) {
  const buf = Buffer.alloc(width * height * 4, 0);
  const pad = Math.max(4, Math.floor(Math.min(width, height) / 6));
  for (let y = pad; y < height - pad; y++) {
    for (let x = pad; x < width - pad; x++) {
      const idx = (y * width + x) * 4;
      buf[idx] = 40;
      buf[idx + 1] = 100;
      buf[idx + 2] = 200;
      buf[idx + 3] = 255;
    }
  }
  await sharp(buf, { raw: { width, height, channels: 4 } }).png().toFile(filePath);
}

test("incremental WebP conversion preserves cutout alpha and skips unchanged files", async t => {
  const { srcRoot, outRoot } = await createTempWorkspace(t);
  await makeRgbPng(path.join(srcRoot, "assets/images/hero.png"), 96, 96);
  await makeRgbPng(path.join(srcRoot, "assets/images/groups/team.png"), 720, 480);
  await makeCutoutPng(path.join(srcRoot, "assets/cutouts/hero.png"), 96, 96);

  const first = await buildWebpAssets({ srcRoot, outRoot, concurrency: 2, log: null });
  assert.equal(first.totalFiles, 5);
  assert.equal(first.totalConverted, 5);
  assert.equal(first.removedOrphans.length, 0);

  const [cutoutMeta, alphaThumbMeta, groupThumbMeta, groupImgMeta] = await Promise.all([
    sharp(path.join(outRoot, "cutouts/hero.webp")).metadata(),
    sharp(path.join(outRoot, "thumbs/hero.webp")).metadata(),
    sharp(path.join(outRoot, "thumbs/team.webp")).metadata(),
    sharp(path.join(outRoot, "images/groups/team.webp")).metadata()
  ]);
  assert.equal(cutoutMeta.format, "webp");
  assert.equal(cutoutMeta.hasAlpha, true);
  assert.equal(alphaThumbMeta.hasAlpha, true);
  assert.equal(groupThumbMeta.width, 600);
  assert.equal(groupImgMeta.width, 720);

  const second = await buildWebpAssets({ srcRoot, outRoot, concurrency: 2, log: null });
  assert.equal(second.totalConverted, 0);
  assert.equal(second.totalSkipped, 5);
});

test("orphan WebP files and empty subdirectories are removed when originals are deleted", async t => {
  const { srcRoot, outRoot } = await createTempWorkspace(t);
  await makeRgbPng(path.join(srcRoot, "assets/images/keep.png"), 64, 64);
  await makeRgbPng(path.join(srcRoot, "assets/images/groups/old-poster.png"), 64, 64);
  await makeCutoutPng(path.join(srcRoot, "assets/cutouts/old-poster.png"), 64, 64);

  await buildWebpAssets({ srcRoot, outRoot, concurrency: 2, log: null });
  await fs.unlink(path.join(srcRoot, "assets/images/groups/old-poster.png"));
  await fs.unlink(path.join(srcRoot, "assets/cutouts/old-poster.png"));
  await fs.rmdir(path.join(srcRoot, "assets/images/groups"));

  const cleaned = await buildWebpAssets({ srcRoot, outRoot, concurrency: 2, log: null });
  assert.deepEqual(cleaned.removedOrphans, [
    "cutouts/old-poster.webp",
    "images/groups/old-poster.webp",
    "thumbs/old-poster.webp"
  ]);
  await assert.rejects(fs.stat(path.join(outRoot, "images/groups")), { code: "ENOENT" });
  const kept = await sharp(path.join(outRoot, "images/keep.webp")).metadata();
  assert.equal(kept.width, 64);
});
