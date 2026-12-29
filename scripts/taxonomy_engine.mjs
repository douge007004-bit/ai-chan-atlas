import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_ROOT = path.resolve(__dirname, "..");

export const ART_TYPE_TO_GROUP = {
  base: "portrait",
  early: "portrait",
  model: "portrait",
  alternate: "portrait",
  outfit: "portrait",
  festive: "portrait",
  chibi: "portrait",
  turnaround: "design",
  reference: "design",
  costume: "design",
  scene: "illustration",
  wallpaper: "illustration",
  poster: "illustration",
  closeup: "illustration",
  duo: "ensemble",
  family: "ensemble",
  group: "ensemble",
  tribute: "ensemble"
};

export const TAG_DIMENSIONS = [
  "source",
  "form",
  "outfit",
  "festival",
  "composition",
  "framing",
  "background",
  "style",
  "usage"
];

const ZZP_RE = /zipzippipe/i;
const FUZHU_RE = /甶丶/;
const SITE_CREATOR_RE = /(站长自制|本站|AI\s*补绘)/i;
const OFFICIAL_RE = /(豆包官方|Nous Research|AlleyBo55|官方)/i;

function readJsonClean(filePath, fallback = null) {
  if (!fs.existsSync(filePath)) return fallback;
  return JSON.parse(fs.readFileSync(filePath, "utf8").replace(/^\uFEFF/, ""));
}

async function mapPool(items, limit, worker) {
  const results = new Array(items.length);
  let cursor = 0;
  async function next() {
    while (cursor < items.length) {
      const idx = cursor++;
      results[idx] = await worker(items[idx], idx);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, next));
  return results;
}

export function stableWorkId(filePath) {
  const norm = String(filePath || "").replace(/\\/g, "/").trim().toLowerCase();
  const hash = createHash("sha1").update(norm).digest("hex").slice(0, 10);
  return `art-${hash}`;
}

export function normalizeIllustrator(credit = "") {
  const s = String(credit || "").trim();
  if (!s) return "绘制者待补";
  if (/衍生绘制 @甶丶/.test(s) || /^@?甶丶(?:\s|$|\/)/.test(s)) return "甶丶";
  if (/^ZipZipPipe(?:[（(]|$)/i.test(s)) return "ZipZipPipe";
  if (/^(?:字节跳动)?豆包官方$/.test(s)) return "豆包官方";
  if (/^开源社区\s*ai-girls/i.test(s)) return "开源社区 ai-girls";
  if (/^站长自制企划/i.test(s)) return "站长自制企划";
  if (/^(?:Galgame\s*原作\s*)?JAdpp(?:\s*\(|$)/i.test(s)) return "JAdpp";
  return s;
}

// Build a factual addedAt lookup from data/sources_watchlist.json processedLedger (never fabricates publishedAt).
function loadWatchlistAddedDates(root) {
  const map = new Map(); // key: "charId:basename" or "section:basename" or "basename" -> YYYY-MM-DD
  const wl = readJsonClean(path.join(root, "data", "sources_watchlist.json"), null);
  const ledger = wl?.processedLedger;
  if (!ledger || typeof ledger !== "object") return map;

  const ingestDict = (dict) => {
    if (!dict || typeof dict !== "object") return;
    for (const entry of Object.values(dict)) {
      const dateStr = String(entry?.processedAt || "").trim();
      if (!/^\d{4}-\d{2}-\d{2}/.test(dateStr)) continue;
      for (const linked of entry.linkedAssets || []) {
        const raw = String(linked || "").trim();
        if (!raw) continue;
        const cleanKey = raw.toLowerCase();
        if (!map.has(cleanKey) || dateStr > map.get(cleanKey)) map.set(cleanKey, dateStr);
        const colonIdx = raw.indexOf(":");
        if (colonIdx > 0) {
          const base = raw.slice(colonIdx + 1).toLowerCase();
          if (!map.has(base) || dateStr > map.get(base)) map.set(base, dateStr);
        }
      }
    }
  };
  ingestDict(ledger.pixivArtworks);
  ingestDict(ledger.bilibiliOpus);
  ingestDict(ledger.bilibiliDynamics);
  return map;
}

function uniqueStrings(list) {
  return [...new Set((list || []).map(v => String(v || "").trim()).filter(Boolean))];
}

function normalizeTagObject(raw = {}) {
  const out = {};
  for (const dim of TAG_DIMENSIONS) {
    const val = raw[dim];
    if (Array.isArray(val)) out[dim] = uniqueStrings(val);
    else if (typeof val === "string" && val.trim()) out[dim] = [val.trim()];
    else out[dim] = [];
  }
  return out;
}

// Inspect real image dimensions, alpha channel, and corner variance to avoid guessing from filename alone.
// Uses lightweight disk cache keyed by file mtimeMs+size so repeat syncs finish in <1s.
async function inspectImageSignals(root, fileRel, cache, mode = "full") {
  if (!fileRel || /^omitted-\d{4,}$/.test(fileRel)) return null;
  const abs = path.join(root, fileRel.replace(/\//g, path.sep));
  if (!fs.existsSync(abs)) return null;
  const stat = fs.statSync(abs);
  const sigKey = `${fileRel}::${mode}`;
  const cached = cache[sigKey];
  if (cached && cached.mtimeMs === stat.mtimeMs && cached.size === stat.size) {
    return cached;
  }
  try {
    const meta = await sharp(abs).metadata();
    const width = meta.width || 0;
    const height = meta.height || 0;
    const ratio = height > 0 ? Number((width / height).toFixed(3)) : 1;

    if (mode === "meta") {
      const result = { mtimeMs: stat.mtimeMs, size: stat.size, width, height, ratio, hasAlpha: Boolean(meta.hasAlpha) };
      cache[sigKey] = result;
      return result;
    }

    const { data, info } = await sharp(abs)
      .resize(24, 24, { fit: "fill" })
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });

    const w = info.width;
    const h = info.height;
    let borderCount = 0;
    let borderTransparent = 0;
    const borderRgb = [];
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (x === 0 || y === 0 || x === w - 1 || y === h - 1) {
          borderCount++;
          const off = (y * w + x) * 4;
          const r = data[off], g = data[off + 1], b = data[off + 2], a = data[off + 3];
          if (a < 32) borderTransparent++;
          else borderRgb.push([r, g, b]);
        }
      }
    }
    const borderAlphaRatio = borderCount ? borderTransparent / borderCount : 0;

    let borderStd = 999;
    let borderWhiteRatio = 0;
    if (borderRgb.length > 0) {
      let mr = 0, mg = 0, mb = 0;
      for (const [r, g, b] of borderRgb) {
        mr += r; mg += g; mb += b;
        if (r >= 242 && g >= 242 && b >= 242) borderWhiteRatio++;
      }
      mr /= borderRgb.length;
      mg /= borderRgb.length;
      mb /= borderRgb.length;
      borderWhiteRatio /= borderRgb.length;
      let variance = 0;
      for (const [r, g, b] of borderRgb) {
        variance += ((r - mr) ** 2 + (g - mg) ** 2 + (b - mb) ** 2) / 3;
      }
      borderStd = Math.sqrt(variance / borderRgb.length);
    }

    const result = {
      mtimeMs: stat.mtimeMs,
      size: stat.size,
      width,
      height,
      ratio,
      hasAlpha: Boolean(meta.hasAlpha),
      borderAlphaRatio: Number(borderAlphaRatio.toFixed(3)),
      borderStd: Number(borderStd.toFixed(2)),
      borderWhiteRatio: Number(borderWhiteRatio.toFixed(3))
    };
    cache[sigKey] = result;
    return result;
  } catch {
    return null;
  }
}

export function inferArtType(variant, sharedCharCount = 1) {
  const label = variant.label || "";
  const file = variant.file || "";
  const cutoutFile = variant.cutoutFile;
  if (/三视图|三面图|turnaround/i.test(label)) return "turnaround";
  if (/服装设定|旗袍设定/.test(label)) return "costume";
  if (/设定卡|补充设定|设定稿|人设图|设定板/.test(label)) return "reference";
  if (/贺图|发布会纸飞机/.test(label)) return "tribute";
  if (/壁纸/.test(label) || /-wallpaper\./.test(file)) return "wallpaper";
  if (/海报|封面/.test(label)) return "poster";
  if (/家族群像|并排对比|全家福/.test(label)) return "family";
  if (/双人同框|双鲸婚纱|银龙的拥抱/.test(label)) return "duo";
  if (/群像|合影|多人同框|芳文跳|星夜茶会/.test(label) || file.includes("/groups/")) return "group";
  if (/头像|近景|特写/.test(label)) return "closeup";
  if (/圣诞|万圣节|周年新装/.test(label)) return "festive";
  if (/Q\s*版|官方终端伴随精灵/.test(label) || (/-chibi[.-]/.test(file) && !file.includes("claude-fable-5") && !file.includes("claude-code") && !file.includes("codex-atlas") && !file.includes("sillytavern") && !file.includes("windows") && !file.includes("docker"))) {
    return "chibi";
  }
  if (/初设|早期立绘|暂定稿/.test(label)) return "early";
  if (/场景插画|书房壁炉|桌前小憩|坐垫|蒸汽机车|午睡|花窗/.test(label)) return "scene";
  if (/^V4|Harness|Image 2|Astra|Gemini [4P]|GLM |Zcode|K3\.1|Qwen4|Mistral 5|Minimax M4|Gluon|Helium|Hydrogen|Titanium|Claude Fable|Claude Code/i.test(label)) return "model";
  if (/短裙女仆|冬装|女仆装Grok|被封号女仆|晶钻礼服|礼裙|哥特礼服|JK服|服装差分|粉色换装|披风版|皮肤|双翼女仆|窗边女仆|旗袍|白龙礼裙|月夜礼裙|黑白礼裙/.test(label)) return "outfit";
  if (/小号立绘|Galgame|形态|3D 全身|机甲拟人/.test(label) || /-fuzhu-(fantasy|scifi)\./.test(file)) return "alternate";
  if (/立绘|原设|全身像/.test(label) || cutoutFile) return "base";
  if (sharedCharCount >= 3) return "group";
  if (sharedCharCount === 2) return "duo";
  return "scene";
}

// Work-level creation source: computed consistently across ALL characters sharing the same workId.
function inferWorkCreationSource(variant, featuredCharacters = []) {
  const vCreator = variant.creator || "";
  const tags = [];
  if (SITE_CREATOR_RE.test(vCreator)) {
    tags.push("站长企划");
  }
  if (OFFICIAL_RE.test(vCreator)) {
    tags.push("官方");
  }
  const workIsZzp = ZZP_RE.test(vCreator);
  const workIsFuzhu = FUZHU_RE.test(vCreator);
  const isFuzhuDeriv = /衍生绘制 @甶丶/.test(vCreator);
  const anyCharIsZzp = featuredCharacters.some(c => ZZP_RE.test(c?.creator || ""));
  const anyCharIsFuzhu = featuredCharacters.some(c => FUZHU_RE.test(c?.creator || ""));
  const normV = normalizeIllustrator(vCreator);
  const anyExactDesignerMatch = featuredCharacters.some(c =>
    c?.creator && normV && normalizeIllustrator(c.creator) === normV && !SITE_CREATOR_RE.test(c.creator)
  );

  if (!tags.length) {
    if ((workIsZzp && anyCharIsZzp && !isFuzhuDeriv) || (workIsFuzhu && anyCharIsFuzhu && !isFuzhuDeriv) || anyExactDesignerMatch) {
      tags.push("原作者");
    } else if (vCreator) {
      tags.push("社区二创");
    }
  } else if (workIsZzp && !isFuzhuDeriv && !tags.includes("原作者") && anyCharIsZzp && !SITE_CREATOR_RE.test(vCreator)) {
    tags.push("原作者");
  }
  return uniqueStrings(tags);
}

// Character-relation attribute (per-character perspective, separate from unified work-level tags.source).
function inferCharacterWorkRole(character, variant) {
  const vCreator = variant.creator || "";
  const cCreator = character?.creator || "";
  if (SITE_CREATOR_RE.test(vCreator)) return "站长企划";
  if (OFFICIAL_RE.test(vCreator)) return "官方素材";
  const isFuzhuDeriv = /衍生绘制 @甶丶/.test(vCreator);
  if (isFuzhuDeriv) return "社区衍生绘制";
  const charIsZzp = ZZP_RE.test(cCreator);
  const charIsFuzhu = FUZHU_RE.test(cCreator);
  const workIsZzp = ZZP_RE.test(vCreator);
  const workIsFuzhu = FUZHU_RE.test(vCreator);
  if ((workIsZzp && charIsZzp) || (workIsFuzhu && charIsFuzhu) || (cCreator && normalizeIllustrator(cCreator) === normalizeIllustrator(vCreator))) {
    return "原设作者作品";
  }
  if (workIsZzp) return "原设跨角色同框";
  return "社区二创";
}

function inferFormTag(artType, label = "", file = "") {
  const tags = [];
  if (artType === "model" || /V4\.1|V4F|V4 GA|Harness|Image 2|Astra|Gemini Pro|Gemini 4|Argon|Carbon|Hydrogen|Helium|Titanium|Gluon|K3\.1|GLM 5\.|GLM Flash|Zcode|Qwen4|35B-A3B|Minimax M4|Mistral 5|Fable 5|Claude Code/i.test(label)) {
    tags.push("模型分支");
  }
  if (artType === "alternate" || artType === "festive" || /小号立绘|Galgame|奇幻|科幻|机甲|银龙形态|3D 全身|改图|全息绿发|黑龙|双翼女仆/.test(label) || /-fuzhu-(fantasy|scifi)\./.test(file)) {
    tags.push("特殊形态");
  }
  if (artType === "early" || artType === "base" || /初代|初版|初设|常服|原设|早期/.test(label)) {
    if (!tags.includes("模型分支")) tags.push("初代");
  }
  if (!tags.length && ["portrait", "design", "illustration"].includes(ART_TYPE_TO_GROUP[artType])) {
    tags.push("初代");
  }
  return uniqueStrings(tags);
}

function inferOutfitTags(label = "", file = "") {
  const tags = [];
  for (const term of ["长裙", "短裙", "长袍", "制服", "古风", "工装", "外套", "泳装", "机甲"]) {
    if (label.includes(term)) tags.push(term);
  }
  if (/女仆|侍女/.test(label)) tags.push("女仆装");
  if (/礼服|礼裙|婚纱|晶钻礼服|哥特礼服|交响礼服|星象礼裙/.test(label)) tags.push("礼服");
  if (/JK|学院|校园|同桌/.test(label)) tags.push("JK");
  if (/冬装|冬日|围巾|毛衣/.test(label)) tags.push("冬装");
  if (/旗袍|中式/.test(label)) tags.push("旗袍");
  if (/水手服/.test(label)) tags.push("水手服");
  if (/圣诞|万圣节|女巫|木乃伊|僵尸|南瓜/.test(label)) tags.push("节日装");
  if (/科幻|机能|机甲|外骨骼|工程师|全息|赛博|导播/.test(label) || /-fuzhu-scifi\./.test(file)) tags.push("科幻机能");
  if (/奇幻|玄幻|画仙|魔法|法师|大祭司|精灵|神话|龙娘|女巫|银甲/.test(label) || /-fuzhu-fantasy\./.test(file)) tags.push("奇幻幻想");
  if (/披风|兜帽|报童帽|常服|针织|粉色换装|服装差分|皮肤/.test(label)) tags.push("换装常服");
  return uniqueStrings(tags);
}

function inferFestivalTags(label = "", file = "") {
  const tags = [];
  if (/春节|新春|农历新年/.test(label)) tags.push("春节");
  if (/圣诞|christmas/i.test(label) || /christmas/i.test(file)) tags.push("圣诞节");
  if (/万圣节|halloween|南瓜|木乃伊|僵尸|女巫/i.test(label) || /halloween/i.test(file)) tags.push("万圣节");
  if (/七夕|qixi/i.test(label) || /qixi/i.test(file)) tags.push("七夕");
  if (/中秋|月饼|mooncake/i.test(label) || /mooncake/i.test(file)) tags.push("中秋节");
  if (/国庆|national-day/i.test(label) || /national-day/i.test(file)) tags.push("国庆");
  if (/周年/.test(label)) tags.push("周年庆");
  if (/粉贺图|\d+000\s*贺图|万粉贺图|65000|60000|5\.5万/.test(label)) tags.push("里程碑贺图");
  return uniqueStrings(tags);
}

function inferFramingTag(artType, label = "", signals = null, sharedCharCount = 1, hasCutout = false) {
  if (artType === "turnaround") return ["三视图"];
  if (artType === "reference" || artType === "costume") return ["设定资料"];
  if (artType === "closeup" || /头像|徽章/.test(label)) return ["头像"];
  if (artType === "group" || artType === "family" || artType === "duo" || sharedCharCount >= 2 || /双人|双鲸|全家福|并排对比|合影|群像/.test(label)) return ["多人群像"];
  if (/全身|立绘|单人/.test(label) || hasCutout) return ["全身"];
  if (/近景|特写|半身|胸像|窗边|窗畔|桌前|坐姿/.test(label)) return ["半身"];
  if (signals && signals.ratio >= 0.9 && signals.ratio <= 1.12 && signals.width <= 1200) return ["头像"];
  if (signals && signals.ratio <= 0.78) return ["全身"];
  return [];
}

function inferBackgroundTag(artType, label = "", signals = null, hasCutout = false) {
  if (hasCutout || (signals && signals.hasAlpha && signals.borderAlphaRatio >= 0.45)) {
    return ["透明"];
  }
  if (/纯色|灰底|白底/.test(label)) return ["纯色"];
  if (/壁纸|场景|书房|壁炉|花窗|窗边|窗畔|草坪|西湖|雪夜|蒸汽机车|街角|午睡|茶会|湖畔|马车|屋顶|秋天|海礁|竹窗|月下|芳文跳|贺图|晶钻礼服|FORME|纸上诸形/.test(label)) {
    return ["场景"];
  }
  if (signals) {
    if (signals.borderStd <= 24) return ["纯色"];
    if (signals.borderStd >= 30) return ["场景"];
  }
  if (["turnaround", "reference", "costume", "family"].includes(artType)) return ["纯色"];
  if (["wallpaper", "scene", "tribute", "group"].includes(artType)) return ["场景"];
  return [];
}

function inferStyleTag(artType, label = "", file = "", section = "characters") {
  if (section === "realistic3d" || /写实|定妆|真人/.test(label)) return ["写实"];
  if (/像素风|像素画|pixel\s*art|8-?bit/i.test(label) || /pixel-?art/i.test(file)) return ["像素风"];
  if (artType === "chibi" || /Q\s*版|贴纸|表情|FUMO/i.test(label) || /-chibi[.-]/i.test(file)) return ["Q版"];
  if (/3D/.test(label)) return ["3D"];
  return ["正比"];
}

function inferUsageTags(artType, label = "", section = "characters") {
  const tags = [];
  if (section === "memes") return ["表情包"];
  if (section === "derivatives") return ["周边衍生"];
  if (section === "realistic3d") return ["写实定妆"];
  if (section === "comics") return ["同人漫画"];
  if (section === "videos") return ["视频封面"];

  if (["base", "early", "model", "alternate", "outfit", "festive", "chibi"].includes(artType)) tags.push("立绘");
  if (artType === "wallpaper" || /壁纸/.test(label)) tags.push("壁纸");
  if (artType === "poster" || /海报|封面|FORME|纸上诸形/.test(label)) tags.push("海报");
  if (["turnaround", "reference", "costume"].includes(artType)) tags.push("设定参考");
  if (["duo", "family", "group", "tribute"].includes(artType)) tags.push("同框纪念");
  if (artType === "scene" || artType === "closeup") tags.push("插画欣赏");
  return uniqueStrings(tags);
}

// ---- Curated Form Tree Builders (strictly grounded in actual repository works) ----

function buildVariantHelper(character) {
  const variants = character.variants || [];
  const used = new Set();
  const pick = (predicate) => {
    const matched = [];
    for (const v of variants) {
      if (used.has(v.workId)) continue;
      if (predicate(v)) {
        used.add(v.workId);
        matched.push(v);
      }
    }
    return matched;
  };
  const rest = () => variants.filter(v => !used.has(v.workId));
  return { pick, rest, variants };
}

function makeNode(id, name, kind, opts = {}) {
  const works = opts.works || [];
  const workIds = uniqueStrings(opts.workIds || works.map(w => w.workId));
  const children = (opts.children || []).filter(Boolean);
  const totalCount = workIds.length + children.reduce((sum, ch) => sum + (ch._totalCount || 0), 0);
  if (totalCount === 0 && !opts.keepEmpty) return null;

  const firstWithSource = works.find(w => w.sourceUrl) || null;
  const lead = works.find(w => w.cutoutFile) || works[0] || null;
  const node = {
    id,
    name,
    kind
  };
  if (opts.summary) node.summary = opts.summary;
  if (opts.leadWorkId || lead?.workId) node.leadWorkId = opts.leadWorkId || lead.workId;
  if (opts.sourceUrl || firstWithSource?.sourceUrl) node.sourceUrl = opts.sourceUrl || firstWithSource.sourceUrl;
  if (workIds.length) node.workIds = workIds;
  if (children.length) node.children = children;
  Object.defineProperty(node, "_totalCount", { value: totalCount, enumerable: false });
  return node;
}

function buildCuratedFormTree(character) {
  const h = buildVariantHelper(character);
  const id = character.id;

  if (id === "gemini") {
    const familyGroup = h.pick(v => /全家福|哈基米们|甲烷|贺图|星夜茶会|芳文跳/.test(v.label) || v.file.includes("/groups/"));
    const proBranch = h.pick(v => /Gemini Pro/i.test(v.label) || v.file.includes("gemini-pro-"));
    const hydrogen = h.pick(v => /Hydrogen/i.test(v.label) || v.file.includes("hydrogen"));
    const helium = h.pick(v => /Helium/i.test(v.label) || v.file.includes("helium"));
    const carbon = h.pick(v => /Carbon/i.test(v.label) || v.file.includes("carbon"));
    const argon = h.pick(v => /Argon/i.test(v.label) || v.file.includes("argon"));
    const titanium = h.pick(v => /Titanium/i.test(v.label) || v.file.includes("titanium"));
    const gluon = h.pick(v => /Gluon/i.test(v.label) || v.file.includes("gluon"));
    const galgame = h.pick(v => /Galgame/i.test(v.label));
    const gen1Early = h.pick(v => /初设/.test(v.label));
    const gen1Base = h.pick(v => /初代哈基米|小号立绘/.test(v.label));
    const gen1Ref = h.pick(v => /三视图/.test(v.label));
    const gen1Outfit = h.pick(v => /圣诞|晶钻礼服|炫彩猫猫|星光猫耳|窗边光影|彩虹窗景|FORME|纸上诸形/.test(v.label));
    const remaining = h.rest();

    return makeNode("gemini-root", "Gemini 娘家族", "family", {
      summary: "以 ZipZipPipe 初代哈基米为核心，延伸出 Gemini Pro、Gemini 4 元素分支与多档家族群像。",
      leadWorkId: gen1Base[0]?.workId,
      children: [
        makeNode("gemini-gen1", "初代 Gemini", "branch", {
          summary: "标志性虹彩星芒猫耳与多色渐变长发形象。",
          children: [
            makeNode("gemini-gen1-early", "早期设定", "form", { works: gen1Early }),
            makeNode("gemini-gen1-base", "标准立绘", "form", { works: gen1Base }),
            makeNode("gemini-gen1-ref", "三视图设定", "form", { works: gen1Ref }),
            makeNode("gemini-gen1-outfit", "换装与插画系列", "outfit", { works: [...gen1Outfit, ...remaining] })
          ]
        }),
        makeNode("gemini-pro", "Gemini Pro", "branch", {
          summary: "星空长袍 ver1.00 系列形态（画师：我已经有杰米奈了）。",
          works: proBranch
        }),
        makeNode("gemini-4", "Gemini 4 元素分支", "branch", {
          summary: "按化学元素与粒子命名的 Gemini 4 家族成员分支。",
          children: [
            makeNode("gemini-4-hydrogen", "Hydrogen 氢", "form", { works: hydrogen }),
            makeNode("gemini-4-helium", "Helium 氦", "form", { works: helium }),
            makeNode("gemini-4-carbon", "Carbon 碳", "form", { works: carbon }),
            makeNode("gemini-4-argon", "Argon 氩", "form", { works: argon }),
            makeNode("gemini-4-titanium", "Titanium 钛", "form", { works: titanium }),
            makeNode("gemini-4-gluon", "Gluon 胶子", "form", { works: gluon })
          ]
        }),
        makeNode("gemini-galgame", "Galgame 衍生形态", "branch", { works: galgame }),
        makeNode("gemini-family-groups", "家族合影与群像", "ensemble", { works: familyGroup })
      ]
    });
  }

  if (id === "deepseek") {
    const groups = h.pick(v => /贺图|双人同框|双鲸婚纱|芳文跳|星夜茶会/.test(v.label) || v.file.includes("/groups/"));
    const flashMain = h.pick(v => /V4\.1 Flash/.test(v.label) && !/三视图/.test(v.label));
    const flashSheet = h.pick(v => /V4\.1 Flash.*三视图/.test(v.label));
    const flashHall = h.pick(v => /万圣节小肥鱼/.test(v.label));
    const v4f = h.pick(v => /V4F/.test(v.label));
    const v4ga = h.pick(v => /V4 GA/.test(v.label));
    const harnessProto = h.pick(v => /Harness 暂定稿/.test(v.label));
    const harnessMain = h.pick(v => /Harness/.test(v.label));
    const earlyStyle = h.pick(v => /早期/.test(v.label));
    const maidLong = h.pick(v => /初版长裙女仆|蓝裙女仆|窗边女仆|抱鲸午睡/.test(v.label));
    const maidShort = h.pick(v => /短裙女仆/.test(v.label));
    const sheets = h.pick(v => /三视图|旗袍设定稿/.test(v.label));
    const outfits = h.pick(v => /万圣节|冬装|晶钻礼服|白色兜帽/.test(v.label));
    const illus = h.rest();

    return makeNode("deepseek-root", "DeepSeek 娘家族", "family", {
      summary: "深海蓝鲸女仆原设与 V4.1 Flash、V4F、Harness 等模型演进形态。",
      leadWorkId: maidLong[0]?.workId,
      children: [
        makeNode("deepseek-gen1", "初代鲸鱼女仆", "branch", {
          summary: "标志性蓝白女仆装与大鲸尾造型。",
          children: [
            makeNode("deepseek-gen1-early", "早期插画与造型", "form", { works: earlyStyle }),
            makeNode("deepseek-gen1-long", "长裙女仆造型", "outfit", { works: maidLong }),
            makeNode("deepseek-gen1-short", "短裙女仆造型", "outfit", { works: maidShort }),
            makeNode("deepseek-gen1-sheets", "三视图与服装设定", "form", { works: sheets }),
            makeNode("deepseek-gen1-outfits", "节日与换装造型", "outfit", { works: outfits }),
            makeNode("deepseek-gen1-illus", "壁纸海报与场景插画", "outfit", { works: illus })
          ]
        }),
        makeNode("deepseek-flash", "V4.1 Flash 小肥鱼", "branch", {
          summary: "编发小肥鱼轻量高速分支形态。",
          children: [
            makeNode("deepseek-flash-base", "标准插画", "form", { works: flashMain }),
            makeNode("deepseek-flash-sheet", "编发女仆三视图", "form", { works: flashSheet }),
            makeNode("deepseek-flash-halloween", "万圣节女巫造型", "outfit", { works: flashHall })
          ]
        }),
        makeNode("deepseek-v4f", "V4F 视觉模型", "branch", {
          summary: "佩戴单片眼镜的视觉模型形态。",
          works: v4f
        }),
        makeNode("deepseek-v4ga", "V4 GA 正式版", "branch", { works: v4ga }),
        makeNode("deepseek-harness", "DeepSeek Harness", "branch", {
          summary: "黑白鲸尾礼服代理框架分支形态。",
          children: [
            makeNode("deepseek-harness-proto", "暂定稿", "form", { works: harnessProto }),
            makeNode("deepseek-harness-main", "正式立绘", "form", { works: harnessMain })
          ]
        }),
        makeNode("deepseek-groups", "双人同框与贺图群像", "ensemble", { works: groups })
      ]
    });
  }

  if (id === "gpt") {
    const groups = h.pick(v => /家族|贺图|芳文跳|星夜茶会/.test(v.label) || v.file.includes("/groups/"));
    const astra6 = h.pick(v => /GPT-6 Astra/.test(v.label));
    const astra63Zzp = h.pick(v => /GPT 6\.3 Astra/.test(v.label));
    const astra63Fuzhu = h.pick(v => /Astra 6\.3/.test(v.label));
    const image2 = h.pick(v => /Image 2/.test(v.label));
    const codexSheet = h.pick(v => /Codex/.test(v.label));
    const base = h.pick(v => /初版白龙娘|白龙娘 4K|小号立绘/.test(v.label));
    const sheets = h.pick(v => /三视图/.test(v.label));
    const festive = h.pick(v => /四周年|万圣节|圣诞/.test(v.label));
    const parallel = h.pick(v => /全息绿发/.test(v.label));
    const outfits = h.pick(v => /白龙礼裙|窗畔白龙|晶钻礼服|莉贝尔改图/.test(v.label));
    const illus = h.rest();

    return makeNode("gpt-root", "ChatGPT 龙娘家族", "family", {
      summary: "以白龙娘原设为中心，分化出 Image 2 黑龙娘、GPT-6/6.3 Astra、Codex 机械龙娘分支及社区平行衍生形态。",
      leadWorkId: base[0]?.workId,
      children: [
        makeNode("gpt-white-dragon", "初代白龙娘", "branch", {
          children: [
            makeNode("gpt-base", "标准与 4K 立绘", "form", { works: base }),
            makeNode("gpt-sheets", "龙娘三视图设定", "form", { works: sheets }),
            makeNode("gpt-festive", "节日与周年新装", "outfit", { works: festive }),
            makeNode("gpt-outfits", "礼裙换装与衍生版", "outfit", { works: outfits }),
            makeNode("gpt-illus", "杂志海报与场景插画", "outfit", { works: illus })
          ]
        }),
        makeNode("gpt-image2", "Image 2 黑龙娘", "branch", {
          summary: "图像生成分支黑龙娘及三视图。",
          works: image2
        }),
        makeNode("gpt-astra", "GPT-6 / 6.3 Astra", "branch", {
          children: [
            makeNode("gpt-astra-6", "GPT-6 Astra", "form", { works: astra6 }),
            makeNode("gpt-astra-63-zzp", "GPT 6.3 Astra · 星象礼裙", "form", { works: astra63Zzp }),
            makeNode("gpt-astra-63-fuzhu", "Astra 6.3 · 紫翼白龙（@甶丶）", "form", { works: astra63Fuzhu })
          ]
        }),
        makeNode("gpt-codex-ref", "Codex 关联三视图", "branch", { works: codexSheet }),
        makeNode("gpt-parallel", "社区平行衍生形态", "branch", {
          summary: "与白龙娘体系并行的社区独立拟人设计（无直接造型传承）。",
          works: parallel
        }),
        makeNode("gpt-groups", "龙娘家族对照与贺图", "ensemble", { works: groups })
      ]
    });
  }

  if (id === "claude") {
    const groups = h.pick(v => /家族|贺图|双人同框|芳文跳/.test(v.label) || v.file.includes("/groups/"));
    const fable = h.pick(v => /Fable 5/.test(v.label));
    const code = h.pick(v => /Claude Code/.test(v.label));
    const base = h.pick(v => /初版立绘|小号立绘/.test(v.label));
    const maidFestive = h.pick(v => /女仆装|万圣节|圣诞/.test(v.label));
    const sheets = h.pick(v => /三视图|服装设定集/.test(v.label));
    const illus = h.rest();

    return makeNode("claude-root", "Claude 娘家族", "family", {
      summary: "橙发书卷风原设及 Claude Fable 5、Claude Code 等衍生分支。",
      leadWorkId: base[0]?.workId,
      children: [
        makeNode("claude-gen1", "初代 Claude", "branch", {
          children: [
            makeNode("claude-base", "标准立绘", "form", { works: base }),
            makeNode("claude-festive", "女仆与节日换装", "outfit", { works: maidFestive }),
            makeNode("claude-sheets", "服装设定集与三视图", "form", { works: sheets }),
            makeNode("claude-illus", "场景插画与杂志海报", "outfit", { works: illus })
          ]
        }),
        makeNode("claude-fable", "Claude Fable 5", "branch", { works: fable }),
        makeNode("claude-code", "Claude Code", "branch", { works: code }),
        makeNode("claude-groups", "家族对照与贺图群像", "ensemble", { works: groups })
      ]
    });
  }

  if (id === "kimi") {
    const groups = h.pick(v => /贺图|双人同框/.test(v.label));
    const k31Flash = h.pick(v => /K3\.1 Flash/.test(v.label) && !/家族/.test(v.label));
    const k31Pro = h.pick(v => /K3\.1 Pro/.test(v.label) && !/家族/.test(v.label));
    const k31Family = h.pick(v => /家族群像.*K3\.1/.test(v.label));
    const galgame = h.pick(v => /Galgame/i.test(v.label));
    const early = h.pick(v => /早期立绘/.test(v.label));
    const base = h.pick(v => /初版单人立绘|小号立绘/.test(v.label));
    const sheets = h.pick(v => /三视图/.test(v.label));
    const outfits = h.pick(v => /万圣节|月夜礼裙|晶钻礼服/.test(v.label));
    const illus = h.rest();

    return makeNode("kimi-root", "Kimi 娘家族", "family", {
      summary: "月下吹笛的星空少女原设与 K3.1 Flash / Pro 音乐交响分支。",
      leadWorkId: base[0]?.workId,
      children: [
        makeNode("kimi-gen1", "初代 Kimi", "branch", {
          children: [
            makeNode("kimi-early", "早期设定", "form", { works: early }),
            makeNode("kimi-base", "标准立绘", "form", { works: base }),
            makeNode("kimi-sheets", "三视图设定", "form", { works: sheets }),
            makeNode("kimi-outfits", "万圣节与礼裙换装", "outfit", { works: outfits }),
            makeNode("kimi-illus", "壁纸与海报插画", "outfit", { works: illus })
          ]
        }),
        makeNode("kimi-k31", "K3.1 模型分支（@甶丶 衍生绘制）", "branch", {
          children: [
            makeNode("kimi-k31-flash", "K3.1 Flash · 银色短笛", "form", { works: k31Flash }),
            makeNode("kimi-k31-pro", "K3.1 Pro · 交响礼服", "form", { works: k31Pro }),
            makeNode("kimi-k31-family", "K3.1 双形态合影", "ensemble", { works: k31Family })
          ]
        }),
        makeNode("kimi-galgame", "Galgame 衍生形态", "branch", { works: galgame }),
        makeNode("kimi-groups", "双人同框与贺图群像", "ensemble", { works: groups })
      ]
    });
  }

  if (id === "glm") {
    const groups = h.pick(v => /家族群像|贺图|双人同框|星夜茶会/.test(v.label) && !/GLM 5\.3/.test(v.label));
    const zcode = h.pick(v => /Zcode/.test(v.label));
    const glm53 = h.pick(v => /GLM 5\.3/.test(v.label));
    const glm54 = h.pick(v => /GLM 5\.4/.test(v.label));
    const glm55 = h.pick(v => /GLM 5\.5/.test(v.label));
    const glmFlash = h.pick(v => /GLM Flash/.test(v.label));
    const early = h.pick(v => /早期立绘/.test(v.label));
    const base = h.pick(v => /初版单人立绘|小号立绘/.test(v.label));
    const sheets = h.pick(v => /三视图/.test(v.label));
    const outfits = h.pick(v => /万圣节|黑白礼裙|午后窗边|晶钻礼服/.test(v.label));
    const illus = h.rest();

    return makeNode("glm-root", "GLM 娘家族", "family", {
      summary: "从无狐耳初版演进至 Z.AI 黑白狐狸娘，并扩展出 Flash、5.3、5.4、5.5 与 Zcode 分支。",
      leadWorkId: base[0]?.workId,
      children: [
        makeNode("glm-gen1", "初代 GLM 狐狸娘", "branch", {
          children: [
            makeNode("glm-early", "早期无狐耳版", "form", { works: early }),
            makeNode("glm-base", "标准立绘", "form", { works: base }),
            makeNode("glm-sheets", "三视图设定", "form", { works: sheets }),
            makeNode("glm-outfits", "万圣节与换装插画", "outfit", { works: outfits }),
            makeNode("glm-illus", "壁纸海报与趣味插画", "outfit", { works: illus })
          ]
        }),
        makeNode("glm-flash", "GLM Flash", "branch", { works: glmFlash }),
        makeNode("glm-53", "GLM 5.3", "branch", { works: glm53 }),
        makeNode("glm-54", "GLM 5.4", "branch", { works: glm54 }),
        makeNode("glm-55", "GLM 5.5", "branch", { works: glm55 }),
        makeNode("glm-zcode", "衍生角色 Zcode", "branch", { works: zcode }),
        makeNode("glm-groups", "家族对照与贺图群像", "ensemble", { works: groups })
      ]
    });
  }

  if (id === "qwen") {
    const groups = h.pick(v => /家族|姐妹|贺图|星夜茶会/.test(v.label));
    const qwen35b = h.pick(v => /35B-A3B|Qwen4/.test(v.label));
    const base = h.pick(v => /初版原图立绘|小号立绘/.test(v.label));
    const sheets = h.pick(v => /三视图/.test(v.label));
    const illus = h.rest();

    return makeNode("qwen-root", "Qwen 千问娘家族", "family", {
      summary: "持折扇与提灯的清雅东方风格原设，含 Qwen4-35B-A3B 分支与四档家族群像。",
      leadWorkId: base[0]?.workId,
      children: [
        makeNode("qwen-gen1", "初代 Qwen", "branch", {
          children: [
            makeNode("qwen-base", "标准立绘", "form", { works: base }),
            makeNode("qwen-sheets", "三视图设定", "form", { works: sheets }),
            makeNode("qwen-illus", "壁纸、海报与四季插画", "outfit", { works: illus })
          ]
        }),
        makeNode("qwen-4-35b", "Qwen4-35B-A3B", "branch", { works: qwen35b }),
        makeNode("qwen-groups", "家族对照与贺图群像", "ensemble", { works: groups })
      ]
    });
  }

  if (id === "grok") {
    const groups = h.pick(v => /贺图|芳文跳/.test(v.label) || v.file.includes("/groups/"));
    const base = h.pick(v => /初版巨斧立绘|小号立绘/.test(v.label));
    const sheets = h.pick(v => /三视图/.test(v.label));
    const goth = h.pick(v => /哥特礼服/.test(v.label));
    const jk = h.pick(v => /JK服/.test(v.label));
    const maid = h.pick(v => /女仆装/.test(v.label));
    const illus = h.rest();

    return makeNode("grok-root", "Grok 娘", "family", {
      summary: "黑白双马尾与巨斧战娘原设，以及哥特礼服、JK 服、女仆装三大换装系列。",
      leadWorkId: base[0]?.workId,
      children: [
        makeNode("grok-base-branch", "标准原设与资料", "branch", {
          children: [
            makeNode("grok-base", "标准立绘", "form", { works: base }),
            makeNode("grok-sheets", "三视图设定", "form", { works: sheets }),
            makeNode("grok-illus", "壁纸与杂志海报", "outfit", { works: illus })
          ]
        }),
        makeNode("grok-outfits", "换装造型系列", "branch", {
          children: [
            makeNode("grok-outfit-goth", "哥特礼服", "outfit", { works: goth }),
            makeNode("grok-outfit-jk", "JK 校服", "outfit", { works: jk }),
            makeNode("grok-outfit-maid", "女仆装", "outfit", { works: maid })
          ]
        }),
        makeNode("grok-groups", "贺图与群像", "ensemble", { works: groups })
      ]
    });
  }

  if (id === "minimax") {
    const groups = h.pick(v => /贺图|合影/.test(v.label) || v.file.includes("/groups/"));
    const m4 = h.pick(v => /Minimax M4|红章鱼/.test(v.label));
    const fuzhuScifi = h.pick(v => /科幻导播/.test(v.label));
    const fuzhuFantasy = h.pick(v => /奇幻形态/.test(v.label));
    const pink = h.pick(v => /粉色换装/.test(v.label));
    const base = h.rest();

    return makeNode("minimax-root", "MiniMax 娘家族", "family", {
      summary: "涵盖初代海螺记者、Minimax M4 红章鱼新形象以及 @甶丶 科幻/奇幻双形态设计。",
      leadWorkId: base[0]?.workId,
      children: [
        makeNode("minimax-gen1", "初代海螺记者", "branch", {
          children: [
            makeNode("minimax-base", "标准与小号立绘", "form", { works: base }),
            makeNode("minimax-pink", "粉色换装系列", "outfit", { works: pink })
          ]
        }),
        makeNode("minimax-m4", "Minimax M4 红章鱼", "branch", { works: m4 }),
        makeNode("minimax-fuzhu", "@甶丶 双形态设计", "branch", {
          children: [
            makeNode("minimax-fuzhu-scifi", "科幻导播形态与设定板", "form", { works: fuzhuScifi }),
            makeNode("minimax-fuzhu-fantasy", "奇幻形态", "form", { works: fuzhuFantasy })
          ]
        }),
        makeNode("minimax-groups", "贺图与群像", "ensemble", { works: groups })
      ]
    });
  }

  // Generic multi-form tree builder for characters with >= 3 variants (e.g. @甶丶 dual fantasy/scifi sets, Mistral 5, Vera, Nano Banana, Kling, Hermes, Muse, Doubao, Git Sisters, Copilot).
  if (h.variants.length >= 3) {
    const groups = h.pick(v => ["group", "family", "duo", "tribute"].includes(v.artType));
    const models = h.pick(v => v.artType === "model");
    const fuzhuFantasy = h.pick(v => /-fuzhu-fantasy\./.test(v.file) || /奇幻|玄幻|神话|点灵画仙|乐团指挥|执笔阁主|金色翼杖|彩墨画师|奇幻画师/.test(v.label));
    const fuzhuScifi = h.pick(v => /-fuzhu-scifi\./.test(v.file) || /科幻|数字画师|全息导演|录音室制作人|全息控制台|蓝翼耳机|图层画师/.test(v.label));
    const designs = h.pick(v => ["turnaround", "reference", "costume"].includes(v.artType));
    const outfits = h.pick(v => ["outfit", "festive", "alternate"].includes(v.artType));
    const base = h.rest();

    const children = [];
    if (base.length) children.push(makeNode(`${id}-base`, "标准立绘与插画", "branch", { works: base }));
    if (models.length) children.push(makeNode(`${id}-models`, "模型分支形态", "branch", { works: models }));
    if (fuzhuFantasy.length || fuzhuScifi.length) {
      children.push(makeNode(`${id}-dual`, "奇幻 / 科幻双造型", "branch", {
        children: [
          makeNode(`${id}-fantasy`, "奇幻形态", "form", { works: fuzhuFantasy }),
          makeNode(`${id}-scifi`, "科幻形态", "form", { works: fuzhuScifi })
        ]
      }));
    }
    if (outfits.length) children.push(makeNode(`${id}-outfits`, "换装与衍生形态", "outfit", { works: outfits }));
    if (designs.length) children.push(makeNode(`${id}-designs`, "三视图与设定资料", "form", { works: designs }));
    if (groups.length) children.push(makeNode(`${id}-groups`, "贺图与群像", "ensemble", { works: groups }));

    if (children.length >= 2) {
      return makeNode(`${id}-root`, character.name, "family", {
        leadWorkId: character.variants[0]?.workId,
        children
      });
    }
  }
  return null;
}

function indexFormTreeWorkMap(node, out = new Map(), trail = []) {
  if (!node) return out;
  const nextTrail = [...trail, node.name];
  for (const wid of node.workIds || []) {
    if (!out.has(wid)) {
      out.set(wid, { nodeId: node.id, path: nextTrail });
    }
  }
  for (const ch of node.children || []) {
    indexFormTreeWorkMap(ch, out, nextTrail);
  }
  return out;
}

export async function applyTaxonomy(data, options = {}) {
  const root = options.root || DEFAULT_ROOT;
  const overridesPath = path.join(root, "data", "taxonomy_overrides.json");
  const overrides = readJsonClean(overridesPath, {
    schemaVersion: 1,
    works: {},
    formTrees: {},
    characters: {},
    artists: {}
  }) || {};

  const workOverrides = overrides.works || {};
  const formTreeOverrides = overrides.formTrees || {};
  const charOverrides = overrides.characters || {};

  // Map each file to all characters referencing it (ensures unified work-level attributes across shared works).
  const fileCharMap = new Map();
  const fileCharObjs = new Map();
  for (const character of data.characters || []) {
    for (const variant of character.variants || []) {
      if (!variant.file) continue;
      if (!fileCharMap.has(variant.file)) {
        fileCharMap.set(variant.file, new Set());
        fileCharObjs.set(variant.file, []);
      }
      if (!fileCharMap.get(variant.file).has(character.id)) {
        fileCharMap.get(variant.file).add(character.id);
        fileCharObjs.get(variant.file).push(character);
      }
    }
  }
  const watchlistAddedMap = loadWatchlistAddedDates(root);

  const cachePath = path.join(root, "data", ".taxonomy_image_cache.json");
  const signalCache = readJsonClean(cachePath, {}) || {};

  // Pre-inspect unique image files concurrently so full taxonomy runs stay fast.
  const fullInspectFiles = new Set();
  const metaInspectFiles = new Set();
  for (const character of data.characters || []) {
    for (const variant of character.variants || []) {
      if (variant.file) fullInspectFiles.add(variant.file);
      if (variant.cutoutFile) fullInspectFiles.add(variant.cutoutFile);
    }
  }
  for (const key of ["couples", "memes", "derivatives", "realistic3d", "videos"]) {
    for (const item of data[key] || []) {
      const primary = item.file || (Array.isArray(item.images) ? item.images[0] : null);
      if (primary) metaInspectFiles.add(primary);
    }
  }
  for (const comic of data.comics || []) {
    const coverSrc = comic.cover || comic.pages?.[0]?.file;
    if (coverSrc) metaInspectFiles.add(coverSrc);
    for (const page of comic.pages || []) {
      if (page.file) metaInspectFiles.add(page.file);
    }
  }
  await mapPool([...fullInspectFiles], 6, file => inspectImageSignals(root, file, signalCache, "full"));
  await mapPool([...metaInspectFiles], 8, file => inspectImageSignals(root, file, signalCache, "meta"));

  const stats = {
    totalVariantRecords: 0,
    uniqueWorkIds: new Set(),
    uniqueWorkStatus: new Map(),
    manualCount: 0,
    explicitCount: 0,
    inferredCount: 0,
    needsReviewCount: 0,
    formTreeCount: 0,
    dimensionedMediaCount: 0
  };

  // 1. Apply character overrides (if any manual edits exist in ledger) and classify every character variant.
  for (const character of data.characters || []) {
    const cOverride = charOverrides[character.id];
    if (cOverride && typeof cOverride === "object") {
      for (const [key, val] of Object.entries(cOverride)) {
        if (key !== "variants" && key !== "id" && val !== undefined) {
          character[key] = val;
        }
      }
    }

    for (const variant of character.variants || []) {
      stats.totalVariantRecords++;
      const wid = variant.workId || stableWorkId(variant.file);
      variant.workId = wid;
      stats.uniqueWorkIds.add(wid);

      const bestLocalFile = variant.cutoutFile || variant.file;
      const signals = await inspectImageSignals(root, bestLocalFile, signalCache, "full");
      const rawSignals = variant.cutoutFile
        ? await inspectImageSignals(root, variant.file, signalCache, "full")
        : signals;
      if (signals?.width && signals?.height) {
        variant.width = signals.width;
        variant.height = signals.height;
      }

      const featuredChars = fileCharObjs.get(variant.file) || [character];
      const sharedCount = featuredChars.length;
      const manual = workOverrides[wid] || null;
      const explicitLocked = variant.classificationSource === "manual" || variant.classificationSource === "explicit";

      // Attach factual site-collection date (addedAt) from watchlist ledger; never fabricate publishedAt.
      const baseName = path.basename(variant.file || "").toLowerCase();
      const matchedAddedAt = watchlistAddedMap.get(`${character.id.toLowerCase()}:${baseName}`) || watchlistAddedMap.get(baseName);
      if (matchedAddedAt && !variant.addedAt) {
        variant.addedAt = matchedAddedAt;
      }

      // An artwork's depicted headcount is independent of how many dossiers reference it.
      // Keep the visual annotations in characters.json, including intentionally empty fields.
      if (manual?.creator) variant.creator = manual.creator;
      if (manual?.label) variant.label = manual.label;
      const inferredArtType = inferArtType(variant, sharedCount);
      const inferredTags = {
        source: inferWorkCreationSource(variant, featuredChars),
        form: inferFormTag(inferredArtType, variant.label, variant.file),
        outfit: variant.tags?.outfit ?? inferOutfitTags(variant.label, variant.file),
        composition: variant.tags?.composition ?? (/双人/.test(variant.label) ? ["双人"] : /单人/.test(variant.label) ? ["单人"] : []),
        festival: inferFestivalTags(variant.label, variant.file),
        framing: inferFramingTag(inferredArtType, variant.label, rawSignals || signals, sharedCount, Boolean(variant.cutoutFile)),
        background: inferBackgroundTag(inferredArtType, variant.label, rawSignals || signals, Boolean(variant.cutoutFile)),
        style: inferStyleTag(inferredArtType, variant.label, variant.file, "characters"),
        usage: inferUsageTags(inferredArtType, variant.label, "characters")
      };
      variant.characterRole = inferCharacterWorkRole(character, variant);

      const reviewReasons = [];
      if (!inferredTags.source.length) reviewReasons.push("创作来源未明确");
      if (!inferredTags.framing.length) reviewReasons.push("画面范围待核实");
      if (!inferredTags.background.length) reviewReasons.push("背景类型待核实");
      if (/^无题\s*$/.test(variant.label || "") || /绘制者待补|待补/.test(variant.creator || "")) {
        reviewReasons.push("标题或署名信息不完整");
      }

      if (manual) {
        variant.artType = ART_TYPE_TO_GROUP[manual.artType] ? manual.artType : (variant.artType || inferredArtType);
        const mergedTags = normalizeTagObject(inferredTags);
        if (manual.tags && typeof manual.tags === "object") {
          for (const dim of TAG_DIMENSIONS) {
            if (manual.tags[dim] !== undefined) {
              mergedTags[dim] = normalizeTagObject({ [dim]: manual.tags[dim] })[dim];
            }
          }
        }
        variant.tags = mergedTags;
        if (manual.sourceUrl !== undefined) variant.sourceUrl = manual.sourceUrl;
        if (manual.license !== undefined) variant.license = manual.license;
        if (manual.publishedAt !== undefined) variant.publishedAt = manual.publishedAt;
        if (manual.designNote !== undefined) variant.designNote = manual.designNote;
        variant.reviewStatus = manual.reviewStatus || "verified";
        variant.classificationSource = variant.reviewStatus === "verified" ? "manual" : variant.reviewStatus;
        if (variant.reviewStatus === "needs_review") {
          variant.reviewReason = manual.reviewReason || variant.reviewReason || "待人工复核";
          stats.needsReviewCount++;
        } else {
          delete variant.reviewReason;
          if (variant.reviewStatus === "inferred") stats.inferredCount++;
          else stats.manualCount++;
        }
      } else if (explicitLocked) {
        variant.artType = ART_TYPE_TO_GROUP[variant.artType] ? variant.artType : inferredArtType;
        variant.tags = normalizeTagObject(variant.tags || inferredTags);
        variant.reviewStatus = variant.reviewStatus || "verified";
        if (variant.classificationSource === "manual") stats.manualCount++;
        else stats.explicitCount++;
      } else {
        variant.artType = inferredArtType;
        variant.tags = normalizeTagObject(inferredTags);
        if (reviewReasons.length > 0) {
          variant.classificationSource = "needs_review";
          variant.reviewStatus = "needs_review";
          variant.reviewReason = reviewReasons.join("；");
          stats.needsReviewCount++;
        } else {
          variant.classificationSource = "inferred";
          variant.reviewStatus = "inferred";
          delete variant.reviewReason;
          stats.inferredCount++;
        }
      }
      if (!stats.uniqueWorkStatus.has(wid)) {
        stats.uniqueWorkStatus.set(wid, variant.classificationSource || "inferred");
      }
    }

    // Build or apply manual formTree for this character.
    const manualTree = formTreeOverrides[character.id];
    if (manualTree) {
      character.formTree = manualTree;
      stats.formTreeCount++;
    } else if (character.formTree && character.formTree.source === "manual") {
      stats.formTreeCount++;
    } else {
      const built = buildCuratedFormTree(character);
      if (built) {
        character.formTree = built;
        stats.formTreeCount++;
      } else {
        delete character.formTree;
      }
    }

    // Bind each variant's formNodeId back from formTree for instant reverse lookup.
    const workToNode = indexFormTreeWorkMap(character.formTree);
    for (const variant of character.variants || []) {
      const hit = workToNode.get(variant.workId);
      if (hit) {
        variant.formNodeId = hit.nodeId;
      } else {
        delete variant.formNodeId;
      }
    }

    // Validate independent defaultWorkId so it always points to an existing variant without reordering variants.
    if (character.defaultWorkId) {
      const hasDefault = (character.variants || []).some(v => v.workId === character.defaultWorkId || v.file === character.defaultWorkId);
      if (!hasDefault) delete character.defaultWorkId;
    }
  }

  // 2. Attach stable workId & real pixel dimensions to non-character media collections for zero-CLS gallery & lightbox.
  for (const key of ["couples", "memes", "derivatives", "realistic3d", "videos"]) {
    for (const item of data[key] || []) {
      const primary = item.file || (Array.isArray(item.images) ? item.images[0] : null);
      if (primary) {
        if (!item.workId) item.workId = stableWorkId(primary);
        const sig = await inspectImageSignals(root, primary, signalCache, "meta");
        if (sig?.width && sig?.height) {
          item.width = sig.width;
          item.height = sig.height;
          stats.dimensionedMediaCount++;
        }
      }
    }
  }
  for (const comic of data.comics || []) {
    const coverSrc = comic.cover || comic.pages?.[0]?.file;
    if (coverSrc) {
      const sig = await inspectImageSignals(root, coverSrc, signalCache, "meta");
      if (sig?.width && sig?.height) {
        comic.width = sig.width;
        comic.height = sig.height;
      }
    }
    for (const page of comic.pages || []) {
      if (page.file) {
        if (!page.workId) page.workId = stableWorkId(page.file);
        const sig = await inspectImageSignals(root, page.file, signalCache, "meta");
        if (sig?.width && sig?.height) {
          page.width = sig.width;
          page.height = sig.height;
          stats.dimensionedMediaCount++;
        }
      }
    }
  }

  if (overrides.artists && typeof overrides.artists === "object" && Object.keys(overrides.artists).length > 0) {
    data.artistProfiles = {
      ...(data.artistProfiles || {}),
      ...overrides.artists
    };
  }

  if (options.writeCache !== false) {
    try {
      fs.writeFileSync(cachePath, JSON.stringify(signalCache), "utf8");
    } catch {
      // Cache is strictly optional.
    }
  }

  let uniqueManualCount = 0;
  let uniqueExplicitCount = 0;
  let uniqueInferredCount = 0;
  let uniqueNeedsReviewCount = 0;
  for (const status of stats.uniqueWorkStatus.values()) {
    if (status === "manual") uniqueManualCount++;
    else if (status === "explicit") uniqueExplicitCount++;
    else if (status === "needs_review") uniqueNeedsReviewCount++;
    else uniqueInferredCount++;
  }

  return {
    totalVariantRecords: stats.totalVariantRecords,
    uniqueWorks: stats.uniqueWorkIds.size,
    uniqueManualCount,
    uniqueExplicitCount,
    uniqueInferredCount,
    uniqueNeedsReviewCount,
    manualCount: stats.manualCount,
    explicitCount: stats.explicitCount,
    inferredCount: stats.inferredCount,
    needsReviewCount: stats.needsReviewCount,
    formTreeCount: stats.formTreeCount,
    dimensionedMediaCount: stats.dimensionedMediaCount
  };
}

// Allow standalone CLI diagnostic report: node scripts/taxonomy_engine.mjs --report
const isCli = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isCli) {
  const jsonPath = path.join(DEFAULT_ROOT, "data", "characters.json");
  const data = readJsonClean(jsonPath);
  const summary = await applyTaxonomy(data, { root: DEFAULT_ROOT });
  console.log("TAXONOMY REPORT:", JSON.stringify(summary, null, 2));
  if (process.argv.includes("--report")) {
    const reviewItems = [];
    for (const c of data.characters || []) {
      for (const v of c.variants || []) {
        if (v.reviewStatus === "needs_review") {
          reviewItems.push({ char: c.id, workId: v.workId, label: v.label, artType: v.artType, reason: v.reviewReason, file: v.file });
        }
      }
    }
    console.log(`NEEDS REVIEW (${reviewItems.length}):`);
    for (const item of reviewItems.slice(0, 40)) {
      console.log(`  - [${item.char}] ${item.workId} | ${item.label} | ${item.artType} | ${item.reason}`);
    }
    if (reviewItems.length > 40) console.log(`  ... and ${reviewItems.length - 40} more`);
  }
}
