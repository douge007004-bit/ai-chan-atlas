// Regenerate the offline bundle and catalogue from the public data only.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";

export const root = fileURLToPath(new URL("../", import.meta.url));
export const read = name => readFileSync(resolve(root, name), "utf8").replaceAll("\r\n", "\n");
export const data = JSON.parse(read("data/characters.json"));

export function catalogue(atlas) {
  const missing = new Map();
  function record(id, group, label, info, author, relatedOnly = false) {
    if (!id?.startsWith("omitted-")) return;
    if (!missing.has(id)) missing.set(id, { works: new Set(), links: new Set(), direct: false });
    const rec = missing.get(id);
    const credit = author ? " · " + author : "";
    rec.works.add((group + " / " + label + credit).replaceAll("|", "\\|").replaceAll("\n", " "));
    if (info.sourceUrl) {
      rec.links.add(info.sourceUrl);
      if (!relatedOnly) rec.direct = true;
    }
    for (const extra of info.additionalSources || []) rec.links.add(extra.sourceUrl);
  }
  for (const c of atlas.characters) {
    for (const v of c.variants) record(v.file, c.name, v.label, v, v.creator);
  }
  for (const [key, group] of Object.entries({
    couples: "同框", memes: "表情包", derivatives: "衍生", realistic3d: "真人立体"
  })) {
    for (const x of atlas[key]) {
      const files = x.images || [x.file];
      files.forEach((id, i) => {
        const label = files.length > 1 ? x.title + " · " + (x.imageLabels?.[i] || i + 1) : x.title;
        record(id, group, label, x, x.creator, key === "couples" && x.displayMode !== "single-scene");
      });
    }
  }
  for (const comic of atlas.comics) {
    if (!comic.pages.some(page => page.file === comic.cover)) {
      record(comic.cover, "漫画", comic.title + " · 封面", comic, comic.creator);
    }
    comic.pages.forEach((p, i) => record(p.file, "漫画", comic.title + " · 第 " + (i + 1) + " 页",
      p.sourceUrl ? p : comic, p.creator || comic.creator));
  }
  const rows = [...missing.keys()].sort().map(id => {
    const item = missing.get(id);
    const links = [...item.links].map((url, i) => "[" + new URL(url).hostname + (i ? " (" + (i + 1) + ")" : "") + "](<" + url + ">)");
    const sources = links.length ? (item.direct ? "" : "仅相关页面 · ") + links.join(" · ") : "暂无公开链接";
    return "| " + id + " | " + [...item.works].join("<br>") + " | " + sources + " |";
  });
  return [
    "# 首批以外的作品索引", "",
    "以下 " + missing.size + " 张原图按稳定编号归并。已核对的补充作品见[手动上传清单](MANUAL-IMAGES.md)，到位后沿用原编号显示。其余作品仅保留索引。", "",
    "来源沿用各条目记录，包括相关作品、视频和合集。同一张图的多条记录可能指向不同页面。标为“暂无公开链接”或“仅相关页面”的作品缺少独立来源。", "",
    "本表由公开数据生成。更正署名或链接时，请更新 [角色和作品数据](data/characters.json) 并运行同步脚本。", "",
    "| 图像编号 | 出现位置与署名 | 已有来源或相关页面 |",
    "| --- | --- | --- |", ...rows, ""
  ].join("\n");
}

export function localMedia(snapshot) {
  const { credits, records, files } = JSON.parse(read("data/manual-images.json"));
  const paths = Object.keys(files).filter(p => (!snapshot || snapshot.includes(p)) && existsSync(resolve(root, p)));
  const present = records.filter(r => paths.includes(r.file));
  const bundle = present.length ? { credits, records: present, paths } : null;
  return "window.ATLAS_LOCAL_MEDIA = " + JSON.stringify(bundle) + ";\n";
}

export function outputs() {
  return {
    "data/local-media.js": localMedia(),
    "data/characters.js": "window.ATLAS_DATA = " + JSON.stringify(data, null, 2) + ";\n",
    "MISSING.md": catalogue(data)
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  for (const [file, content] of Object.entries(outputs())) {
    writeFileSync(resolve(root, file), content);
    console.log("Updated " + file);
  }
}
