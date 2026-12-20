import test from "node:test";
import assert from "node:assert/strict";
import { projectCatalogue, publicQA } from "./public_catalog.mjs";
import resolveMedia from "../manual-images.js";

const first = { file: "assets/images/first.png", label: "立绘", creator: "作者",
  cutoutFile: "assets/cutouts/first.png", remoteUrl: "https://example.invalid/private",
  sourceUrl: "https://example.org/work", notes: "hidden" };
const local = { meta: { updatedAt: "2026-12-18", private: true },
  characters: [{ id: "a", name: "甲", variants: [first], personality: "hidden", summary: "hidden" }],
  couples: [{ id: "cp", images: [first.cutoutFile], description: "hidden" }],
  comics: [{ id: "comic", cover: first.file, pages: [{ ...first, caption: "hidden" }] }],
  memes: [], derivatives: [], realistic3d: [] };
const previous = { meta: {}, characters: [] };

test("manual uploads activate only present files and preserve individual gallery slots", () => {
  const id = "omitted-0001";
  const row = { id, group: "art", file: first.file, cutoutFile: first.cutoutFile, thumbFile: "assets/thumbs/first.webp",
    qa: { method: "manual" }, source: "https://example.org/original" };
  const manifest = { credits: { art: { author: "作者", terms: "署名" } }, records: [row] };
  const album = { file: id, images: [id, "omitted-0002"] };
  const atlas = { characters: [{ name: "甲", variants: [{ file: id }] }], couples: [{ images: [id] }], memes: [album] };
  const qa = { records: [], counts: {} };
  const before = structuredClone(atlas);
  resolveMedia(manifest, [row.thumbFile, row.cutoutFile])(atlas, qa);
  assert.deepEqual(atlas, before);
  resolveMedia(manifest, [row.file])(before, qa);
  assert.equal(before.couples[0].images[0], row.file);
  assert.equal(before.characters[0].variants[0].thumbFile, undefined);
  assert.equal(qa.records.length, 0);
  const apply = resolveMedia(manifest, [row.file, row.cutoutFile, row.thumbFile]);
  apply(atlas, qa);
  apply(atlas, qa);
  assert.equal(qa.counts.manual, 1);
  assert.equal(atlas.couples[0].images[0], row.cutoutFile);
  assert.equal(atlas.couples[0].originalSources[0], row.source);
  assert.deepEqual(album.images, [row.file, "omitted-0002"]);
  assert.deepEqual(album.thumbFiles, [row.thumbFile, undefined]);
  assert.equal(album.creator, "作者");
});

test("artwork, cutouts and comics share one stable index and exclude private fields", () => {
  const ids = {};
  const a = projectCatalogue(local, previous, ids);
  assert.equal(a.characters[0].variants[0].file, "omitted-0001");
  assert.equal(a.couples[0].images[0], a.comics[0].cover);
  assert.equal(a.comics[0].pages[0].file, "omitted-0001");
  assert.doesNotMatch(JSON.stringify(a), /hidden|private|remoteUrl|assets\/|first\.png/);
  const b = structuredClone(local);
  b.characters[0].variants.unshift({ ...first, cutoutFile: undefined, file: "assets/images/new.jpg" });
  const out = projectCatalogue(b, a, ids);
  assert.deepEqual(out.characters[0].variants.map(v => v.file), ["omitted-0002", "omitted-0001"]);
  assert.equal(out.characters[0].variants[0].sourceUrl, first.sourceUrl);
  assert.deepEqual(projectCatalogue(b, out, ids), out);
});

test("only previously credited artwork and its QA fields are attached", () => {
  const old = { ...previous, characters: [{ id: "a", variants: [{
    file: first.file, cutoutFile: first.cutoutFile, originalSource: "https://example.org/original"
  }] }] };
  const result = projectCatalogue(local, old, {});
  assert.equal(result.characters[0].variants[0].file, first.file);
  const qa = publicQA({ records: [
    { cutout: first.cutoutFile, notes: "hidden", method: "manual" },
    { cutout: "assets/cutouts/excluded.png", method: "native-rgba" }
  ] }, result);
  assert.equal(qa.counts.total, 1);
  assert.doesNotMatch(JSON.stringify(qa), /hidden|excluded/);
});

test("reject invalid paths, unreviewed nested fields and duplicate IDs", () => {
  const data = structuredClone(local);
  data.characters[0].variants[0].file = "assets/images/../../other";
  assert.throws(() => projectCatalogue(data, previous, {}));
  data.characters[0].variants[0] = { ...first, label: { note: "hidden" } };
  assert.throws(() => projectCatalogue(data, previous, {}));
  assert.throws(() => projectCatalogue(local, previous, { x: "omitted-0001", y: "omitted-0001" }));
});
