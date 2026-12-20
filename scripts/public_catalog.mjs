// Project only catalogue fields. Reviewed text and asset references come from the public baseline.
import assert from "node:assert/strict";
import path from "node:path";

function select(source, names) {
  const out = {};
  for (const key of names.split(" ")) {
    const value = source[key];
    if (value === undefined) continue;
    assert(typeof value === "string" || typeof value === "number" ||
      (Array.isArray(value) && value.every(v => typeof v === "string")), "非索引字段类型 " + key);
    out[key] = value;
  }
  return out;
}

function byId(rows = []) {
  return new Map(rows.map(row => [row.id, row]));
}

// Keep the order of reviewed fields so the preview highlights actual edits.
function ordered(row, old) {
  return Object.fromEntries([...new Set([...Object.keys(old || {}), ...Object.keys(row)])]
    .filter(key => Object.hasOwn(row, key)).map(key => [key, row[key]]));
}

export function projectCatalogue(local, previous, ids) {
  assert.match(local.meta.updatedAt, /^\d{4}-\d{2}-\d{2}$/);
  const known = new Set(Object.values(ids));
  assert.equal(known.size, Object.keys(ids).length, "图片编号重复");
  let next = 0;
  for (const id of known) {
    assert.match(id, /^omitted-\d{4,}$/);
    next = Math.max(next, Number(id.slice(8)));
  }
  const oldChars = byId(previous.characters);
  const reviewed = new Map();
  for (const c of previous.characters) {
    for (const v of c.variants) {
      if (v.originalSource) reviewed.set(v.file, v);
    }
  }
  const aliases = new Map();
  for (const c of local.characters) {
    for (const v of c.variants) if (v.cutoutFile) aliases.set(v.cutoutFile, v.file);
  }
  function idFor(file) {
    const src = aliases.get(file) || file;
    assert(typeof src === "string" && /^assets\/(?:images|cutouts)\//.test(src)
      && path.posix.normalize(src) === src && !src.includes("\\"), "图片路径无效");
    if (!ids[src]) ids[src] = "omitted-" + String(++next).padStart(4, "0");
    return ids[src];
  }
  const result = { meta: { ...previous.meta, updatedAt: local.meta.updatedAt } };
  result.characters = local.characters.map(c => {
    const old = oldChars.get(c.id);
    const row = select(c, "id name aliases model developer creator category lineage accent videos");
    row.archetype = old?.archetype || row.category;
    if (old?.designSource) Object.assign(row, select(old, "creator summary appearance comparison designSource"));
    const former = new Map(old?.variants.map(v => [v.file, v]));
    row.variants = c.variants.map(v => {
      const out = select(v, "label title group creator sourceUrl");
      if (v.additionalSources) out.additionalSources = v.additionalSources.map(x => select(x, "sourceUrl creator"));
      const licensed = reviewed.get(v.file);
      if (licensed) Object.assign(out, select(licensed, "file cutoutFile thumbFile originalSource creator sourceUrl"));
      else out.file = idFor(v.file);
      const before = former.get(out.file);
      if (out.additionalSources) out.additionalSources = out.additionalSources.map((x, i) => ordered(x, before?.additionalSources?.[i]));
      return ordered(out, before);
    });
    return ordered(row, old);
  });

  for (const section of ["couples", "memes", "derivatives", "realistic3d", "comics"]) {
    const baseline = byId(previous[section]);
    result[section] = local[section].map(item => {
      const old = baseline.get(item.id);
      const row = select(item, "id title subtitle tag creator members characters styleType layout displayMode imageLabels sourceLabel sourceUrl");
      if (!row.creator && old?.creator) row.creator = old.creator;
      if (old?.caption) row.caption = old.caption;
      if (old?.originalSources) {
        assert.deepEqual(item.images, old.images, "已授权图集发生变更，请先核对署名和许可");
        Object.assign(row, select(old, "creator sourceUrl file images thumbFile thumbFiles originalSources"));
      } else {
        if (item.file) row.file = idFor(item.file);
        if (item.images) row.images = item.images.map(idFor);
      }
      if (item.cover) row.cover = idFor(item.cover);
      if (item.pages) row.pages = item.pages.map((page, i) => {
        const entry = select(page, "sourceUrl creator characters episode");
        entry.file = idFor(page.file);
        entry.caption = entry.episode ? "第 " + entry.episode + " 话" : "第 " + (i + 1) + " 页";
        return ordered(entry, old?.pages?.[i]);
      });
      return ordered(row, old);
    });
  }
  return result;
}

export function publicQA(report, atlas) {
  const variants = new Map(atlas.characters.flatMap(c => c.variants
    .filter(v => v.cutoutFile).map(v => [v.cutoutFile, { character: c.name, label: v.label }])));
  const records = report.records.filter(r => variants.has(r.cutout)).map(r => ({
    file: path.posix.basename(r.cutout), cutout: r.cutout, ...variants.get(r.cutout),
    ...select(r, "method cleaned_islands border_transparent_ratio opaque_subject_ratio transparent_ratio width height")
  }));
  assert.equal(new Set(records.map(r => r.cutout)).size, variants.size, "已授权去背图缺少质检记录");
  const counts = { total: records.length, birefnet: records.filter(r => r.method.startsWith("birefnet")).length,
    native: records.filter(r => r.method === "native-rgba").length,
    manual: records.filter(r => r.method === "manual").length, failed: 0, skipped: 0 };
  return { records, failed: [], skipped: [], counts };
}
