// Read-only checks for the public atlas. Never import sync_atlas.mjs here: it writes files.
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";
import sharp from "sharp";

const root = fileURLToPath(new URL("../", import.meta.url));
const assets = new Map();
const alphaThumbs = new Set();
const errors = [];
const publicEdition = existsSync(path.join(root, "assets", "UPSTREAM.tsv"));
const webpOnlyEdition = existsSync(path.join(root, "assets_webp", "images"));
const isIndex = file => publicEdition && /^omitted-\d{4,}$/.test(file);

function resolveDiskAsset(file) {
  if (!webpOnlyEdition) return file;
  const match = /^assets\/(images|thumbs|cutouts)\/(.+)\.(png|jpe?g|webp|gif|bmp)$/i.exec(file);
  return match ? `assets_webp/${match[1]}/${match[2]}.webp` : file;
}

function register(file, where, folder) {
  const validPath = typeof file === "string" && !file.includes("\\") && path.posix.normalize(file) === file;
  if (!validPath || !(folder ? file.startsWith(`assets/${folder}/`) : /^assets\/(images|cutouts)\//.test(file))) {
    errors.push(`${where} 本地图片路径缺失或无效：${file}`);
    return;
  }
  if (!assets.has(file)) assets.set(file, where);
}

function imagePair(source, thumb, where, folder) {
  if (isIndex(source) && !thumb) return;
  register(source, where, folder);
  register(thumb, `${where} 缩略图`, "thumbs");
  if (typeof source !== "string") return;
  const expected = `assets/thumbs/${path.posix.parse(source).name}.webp`;
  if (thumb && thumb !== expected) errors.push(`${where} 应使用 ${expected}，实际为 ${thumb}`);
  if (source.startsWith("assets/cutouts/")) alphaThumbs.add(thumb);
}

function collectAssets(data) {
  if (!Array.isArray(data.characters) || !data.characters.length) throw new Error("缺少角色列表");
  const characterIds = new Set(data.characters.map(c => c.id));
  const fileWorkIdMap = new Map();
  for (const key of ["characters", "couples", "memes", "derivatives", "realistic3d", "comics", "videos"]) {
    const list = data[key] ?? [];
    if (!Array.isArray(list)) throw new Error(`${key} 应为列表`);
    const ids = new Set();
    for (const [i, item] of list.entries()) {
      const where = `${key}[${i}] (${item.id})`;
      if (!item.id || ids.has(item.id)) errors.push(`${where} 编号缺失或重复`);
      ids.add(item.id);
      if (key === "characters") {
        if (!item.variants?.length) errors.push(`${where} 缺少立绘`);
        const variantFiles = new Set();
        const variantWorkIds = new Set();
        for (const [n, variant] of (item.variants ?? []).entries()) {
          const label = `${where}.variants[${n}]`;
          if (variantFiles.has(variant.file)) errors.push(`${label} 重复引用同一角色的图片：${variant.file}`);
          variantFiles.add(variant.file);
          if (variant.workId) {
            variantWorkIds.add(variant.workId);
            const prev = fileWorkIdMap.get(variant.file);
            if (prev && prev !== variant.workId) {
              errors.push(`${label} 同一图片 workId 不一致：${variant.file} (${prev} vs ${variant.workId})`);
            }
            fileWorkIdMap.set(variant.file, variant.workId);
          }
          if (variant.cutoutFile) register(variant.file, label, "images");
          imagePair(variant.cutoutFile || variant.file, variant.thumbFile, label, variant.cutoutFile ? "cutouts" : "images");
        }
        if (item.formTree) {
          const checkNode = (node) => {
            if (!node || typeof node !== "object") return;
            for (const wid of node.workIds ?? []) {
              if (variantWorkIds.size && !variantWorkIds.has(wid)) {
                errors.push(`${where}.formTree(${node.id}) 引用了不属于该角色的 workId：${wid}`);
              }
            }
            for (const child of node.children ?? []) checkNode(child);
          };
          checkNode(item.formTree);
        }
        continue;
      }
      const pages = item.pages ?? [];
      const members = [...(item.members ?? []), ...(item.characters ?? []), ...pages.flatMap(p => p.characters ?? [])];
      for (const id of new Set(members)) {
        if (!characterIds.has(id)) errors.push(`${where} 关联角色不存在：${id}`);
      }
      if (key === "comics") {
        imagePair(item.cover || pages[0]?.file, item.coverThumb, `${where}.cover`);
        pages.forEach((page, n) => imagePair(page.file, page.thumbFile, `${where}.pages[${n}]`));
      } else if (item.images?.length) {
        if (item.images.every(isIndex) && !item.thumbFiles && (!item.file || isIndex(item.file))) continue;
        if (item.images.length !== item.thumbFiles?.length) errors.push(`${where} 图集与缩略图数量不符`);
        item.images.forEach((file, n) => imagePair(file, item.thumbFiles?.[n], `${where}.images[${n}]`));
        if (item.file && !isIndex(item.file)) register(item.file, `${where}.file`);
        const needsCover = key !== "couples" || item.images.length === 1;
        if ((item.thumbFile || needsCover) && item.thumbFile !== item.thumbFiles?.[0]) {
          errors.push(`${where} 封面缩略图与首图不符`);
        }
      } else if (key === "couples") {
        errors.push(`${where} 缺少同框图`);
      } else {
        imagePair(item.file, item.thumbFile, where);
      }
    }
  }
}

async function inspect(file) {
  const diskFile = resolveDiskAsset(file);
  try {
    const meta = await sharp(path.join(root, diskFile)).metadata();
    if (!meta.width || !meta.height) errors.push(`${diskFile} 无有效尺寸`);
    if (file.startsWith("assets/thumbs/") && (meta.format !== "webp" || Math.max(meta.width, meta.height) > 640)) {
      errors.push(`${diskFile} 缩略图应为最长边不超过 640px 的 WebP，实际为 ${meta.format} ${meta.width}×${meta.height}`);
    }
    if (webpOnlyEdition && meta.format !== "webp") {
      errors.push(`${diskFile} 线上资源应为 WebP 格式，实际为 ${meta.format}`);
    }
    if ((file.startsWith("assets/cutouts/") || alphaThumbs.has(file)) && !meta.hasAlpha) {
      errors.push(`${diskFile} 缺少 Alpha 通道`);
    }
  } catch (error) {
    errors.push(`${assets.get(file)} 无法读取 ${diskFile}：${error.message}`);
  }
}

async function main() {
  if (webpOnlyEdition) {
    const pages = {
      "index.html": ["app.js", "styles.css", "data/characters.js"],
      "cutout-check.html": ["cutout-check.js", "cutout-check.css", "data/characters.js"]
    };
    for (const [page, files] of Object.entries(pages)) {
      const html = await readFile(path.join(root, page), "utf8");
      if (!html.includes('<meta name="atlas-assets" content="webp">')) {
        errors.push(`${page} 缺少 WebP 发布标识，本机预览会误请求原图`);
      }
      const discoveredModules = [...html.matchAll(/(?:src|href)="(modules\/[a-z0-9._-]+\.(?:js|css))(?:\?v=[\w-]+)?"/g)]
        .map(m => m[1]);
      for (const file of new Set([...files, ...discoveredModules])) {
        const hash = createHash("sha256").update(await readFile(path.join(root, file))).digest("hex");
        if (!html.includes(`"${file}?v=${hash.slice(0, 16)}"`)) errors.push(`${page} 引用的 ${file} 版本不一致`);
      }
    }
  }
  const [json, js] = await Promise.all(["characters.json", "characters.js"].map(name =>
    readFile(path.join(root, "data", name), "utf8")
  ));
  const data = JSON.parse(json.replace(/^\uFEFF/, ""));
  // Parse only the generated JSON literal, without executing scripts from the data directory.
  const offline = js.match(/^\s*window\.ATLAS_DATA\s*=\s*([\s\S]+?)\s*;\s*$/);
  if (!offline || !isDeepStrictEqual(data, JSON.parse(offline[1]))) {
    errors.push("data/characters.js 与 data/characters.json 不一致，请运行 npm run sync");
  }
  collectAssets(data);
  // Share one iterator so repeat references are checked only once with bounded I/O.
  const files = assets.keys();
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (const file of files) await inspect(file);
  }));
  if (errors.length) throw new Error(`发现 ${errors.length} 个问题\n${errors.sort().join("\n")}`);
  const thumbs = [...assets.keys()].filter(file => file.startsWith("assets/thumbs/")).length;
  const modeLabel = webpOnlyEdition ? "线上 WebP 资源" : "本地图片文件";
  console.log(`检查通过。离线数据一致，已核验 ${assets.size} 个${modeLabel}的元数据。共 ${thumbs} 张 WebP 缩略图，其中 ${alphaThumbs.size} 张去背缩略图保留了 Alpha 通道。`);
}

main().catch(error => {
  console.error("图谱检查失败", error.message);
  process.exitCode = 1;
});
