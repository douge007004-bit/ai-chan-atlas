import test from "node:test";
import assert from "node:assert/strict";
import { projectCatalogue, publicQA } from "./public_catalog.mjs";

const first = { file: "assets/images/first.png", label: "立绘", creator: "作者",
  cutoutFile: "assets/cutouts/first.png", remoteUrl: "https://example.invalid/private",
  sourceUrl: "https://example.org/work", notes: "hidden" };
const local = { meta: { updatedAt: "2026-12-18", private: true },
  characters: [{ id: "a", name: "甲", variants: [first], personality: "hidden", summary: "hidden" }],
  couples: [{ id: "cp", images: [first.cutoutFile], description: "hidden" }],
  comics: [{ id: "comic", cover: first.file, pages: [{ ...first, caption: "hidden" }] }],
  memes: [], derivatives: [], realistic3d: [] };
const previous = { meta: {}, characters: [] };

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
