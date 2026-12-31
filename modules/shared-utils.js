(function () {
  "use strict";

  // Canonical artist registry: unique artist ID + canonical display name + aliases + profile metadata.
  // Joint credits are NEVER merged into a single person; each contributor keeps their own credit.
  const ARTIST_REGISTRY = [
    {
      id: "zipzippipe",
      name: "ZipZipPipe",
      aliases: ["ZipZipPipe（实物照片）", "ZipZipPipe（Claude Code 形象由画师友人设计）"],
      role: "核心原设画师 · B 站创作者",
      bio: "中文 AI 娘矩阵的核心原设与视频创作者，创作了 ChatGPT 白龙娘、Gemini 娘家族、Claude、Kimi、GLM、Qwen、Grok、MiniMax 等大量拟人设定与里程碑贺图。",
      links: [
        { label: "B 站主页", url: "https://space.bilibili.com/4168597" },
        { label: "Pixiv 作品页", url: "https://www.pixiv.net/users/18604994/artworks" }
      ],
      license: "依作者公开分享与再创作声明收录整理，仅作非商业社区归档展示。"
    },
    {
      id: "fuzhu",
      name: "甶丶",
      aliases: ["@甶丶"],
      role: "独立角色原设与衍生画师",
      bio: "创作多组独立 AI 娘原设（含奇幻/科幻双形态与三视图设定板），并基于 ZipZipPipe 原设衍生绘制了 Gemini 4、GPT Astra 6.3、GLM、Kimi K3.1、Qwen4 等家族对照作品。",
      links: [
        { label: "GitHub 角色设计仓库", url: "https://github.com/fuzhu-ai-chan/ai-chan-designs" },
        { label: "Pixiv 作品页", url: "https://www.pixiv.net/users/72492206/artworks" }
      ],
      license: "开源仓库角色设计按 CC BY-NC-SA 4.0 / CC BY-NC 共享，具体以仓库与单作声明为准。"
    },
    {
      id: "doubao-official",
      name: "豆包官方",
      aliases: ["字节跳动豆包官方"],
      role: "官方形象来源",
      bio: "字节跳动豆包 AI 官方视觉形象与头像素材来源。",
      links: [
        { label: "豆包官网", url: "https://www.doubao.com/" }
      ],
      license: "版权归字节跳动豆包官方所有，图谱仅作非商业资料索引展示。"
    },
    {
      id: "ai-girls-community",
      name: "开源社区 ai-girls",
      aliases: ["开源社区 ai-girls（对照生成）", "ai-girls"],
      role: "开源社区协作项目",
      bio: "由社区共同维护的 AI 娘形象索引与补全三视图集合。",
      links: [
        { label: "GitHub 仓库", url: "https://github.com/shuaizenge/ai-girls" }
      ],
      license: "遵循对应开源仓库与原作者署名声明。"
    },
    {
      id: "site-original",
      name: "站长自制企划",
      aliases: ["站长自制企划（AI 补绘）"],
      role: "本站原创与空缺补绘企划",
      bio: "面向暂无公开单人立绘角色及 FUMO、手办、写实定妆等衍生物料开展的站内企划作品。",
      links: [],
      license: "本站非商业归档企划素材，如原作者发布正式设定将优先补充收录。"
    },
    {
      id: "jadpp",
      name: "JAdpp",
      aliases: ["JAdpp (dsh-whale-galgame)", "Galgame 原作 JAdpp"],
      role: "社区同人游戏与表情创作者",
      bio: "创作 AI 娘 Galgame 同人企划与衍生表情立绘。",
      links: [],
      license: "依作者公开发布说明署名归档。"
    },
    {
      id: "lmy414",
      name: "lmy414",
      aliases: [],
      role: "角色设定板整理与补全贡献者",
      bio: "整理维护多角色横版完整设定板（三视图）开源项目。",
      links: [
        { label: "GitHub 仓库", url: "https://github.com/lmy414/ai-chan-sheets" }
      ],
      license: "设定板补全按 CC BY-NC-SA 4.0 共享，原图依各原作者声明标注。"
    },
    {
      id: "shangshanwuxing",
      name: "上善无形",
      aliases: ["上善无形（原型）"],
      role: "DeepSeek 娘早期原型作者",
      bio: "DeepSeek 娘早期拟人原型创作者，后续与 ZipZipPipe 女仆重塑共同构成社区经典印象。",
      links: [],
      license: "依公开发布出处署名记录。"
    },
    {
      id: "nous-alleybo55",
      name: "Nous Research / AlleyBo55",
      aliases: [],
      role: "官方终端伴随精灵设定来源",
      bio: "Hermes Agent 官方终端伴随精灵设定作者与开源组织。",
      links: [],
      license: "依官方仓库与作者公开发布说明署名归档。"
    },
    {
      id: "starryskye",
      name: "极光StarrySkye",
      aliases: [],
      role: "社区同人插画与 CP 画师",
      bio: "绘制大量高完成度 AI 娘双人 CP 同框、单人插画与同人漫画。",
      links: [
        { label: "Pixiv 作品页", url: "https://www.pixiv.net/users/96366861/artworks" }
      ],
      license: "署名画师并保留 Pixiv 原帖链接。"
    },
    {
      id: "ineedmoretoken",
      name: "InEEdMorETokEn",
      aliases: [],
      role: "社区系列艺术企划画师",
      bio: "创作 FORME 时尚杂志封面、AI 娘·Crystal 晶钻礼服、纸上诸形横幅海报等系列主题作品。",
      links: [
        { label: "Pixiv 作品页", url: "https://www.pixiv.net/users/20151938/artworks" }
      ],
      license: "署名画师并保留 Pixiv 原帖链接。"
    },
    {
      id: "hieda-akyuu",
      name: "稗田Akyuu",
      aliases: [],
      role: "社区场景插画画师",
      bio: "创作 Claude 娘等角色的高完成度场景插画与双人同框作品。",
      links: [
        { label: "Pixiv 作品页", url: "https://www.pixiv.net/users/66790536/artworks" }
      ],
      license: "署名画师并保留 Pixiv 原帖链接。"
    }
  ];

  const ALIAS_TO_ENTRY = new Map();
  const NAME_TO_ENTRY = new Map();
  const ID_TO_ENTRY = new Map();

  for (const entry of ARTIST_REGISTRY) {
    NAME_TO_ENTRY.set(entry.name.toLowerCase(), entry);
    ID_TO_ENTRY.set(entry.id.toLowerCase(), entry);
    ALIAS_TO_ENTRY.set(entry.name.toLowerCase(), entry);
    for (const al of entry.aliases || []) {
      ALIAS_TO_ENTRY.set(al.toLowerCase(), entry);
    }
  }

  function normalizeTerm(value) {
    return String(value ?? "").normalize("NFKC").toLowerCase().replace(/[\s_\-·]+/g, "");
  }

  // Keep the catalog's order within each tier, including ties for joint works.
  function searchIndex(items, words, names) {
    if (!words.length) return { items, rank: 0 };
    const exact = [], direct = [], related = [];
    const query = words.join("");
    for (const item of items) {
      if (!words.every(word => item._searchIndex.includes(word))) continue;
      const fields = names(item).map(normalizeTerm);
      if (fields.includes(query)) exact.push(item);
      else if (fields.some(field => words.every(word => field.includes(word)))) direct.push(item);
      else related.push(item);
    }
    return { items: [...exact, ...direct, ...related], rank: exact.length ? 2 : direct.length ? 1 : 0 };
  }

  function resolveArtistAlias(rawName = "") {
    let s = String(rawName || "").trim();
    if (!s) return "绘制者待补";
    s = s.replace(/^@+/, "").trim();

    const direct = ALIAS_TO_ENTRY.get(s.toLowerCase());
    if (direct) return direct.name;

    // Strip pure role/qualifier suffixes only for known single-creator variants.
    const stripped = s
      .replace(/[（(](?:原型|女仆重塑|实物照片|AI\s*补绘|对照生成|Claude Code 形象由画师友人设计|ZipZipPipe 代发|dsh-whale-galgame)[）)]/gi, "")
      .replace(/^Galgame\s*原作\s*/i, "")
      .trim();
    if (stripped) {
      const hit = ALIAS_TO_ENTRY.get(stripped.toLowerCase());
      if (hit) return hit.name;
    }

    if (/^字节跳动豆包官方$/i.test(s) || /^豆包官方$/i.test(s)) return "豆包官方";
    if (/^开源社区\s*ai-girls/i.test(s) || /^ai-girls$/i.test(s)) return "开源社区 ai-girls";
    if (/^站长自制企划/i.test(s)) return "站长自制企划";
    if (/^ZipZipPipe$/i.test(stripped)) return "ZipZipPipe";
    if (/^甶丶$/i.test(stripped)) return "甶丶";
    return stripped || s;
  }

  // Split a credit string into individual contributors while preserving roles and NEVER merging joint authors.
  // Returns array of { name, role: "illustrator" | "original_designer" | "collaborator" }.
  function parseCreditContributors(rawCredit = "", opts = {}) {
    const s = String(rawCredit || "").trim();
    if (!s) return [{ name: "绘制者待补", role: "illustrator" }];

    // Preserve explicit composite organizations that use "/" as part of one unit.
    if (/^Nous Research\s*\/\s*AlleyBo55$/i.test(s)) {
      return [{ name: "Nous Research / AlleyBo55", role: opts.isCharDesigner ? "original_designer" : "illustrator" }];
    }

    // Special pattern: "原设 ZipZipPipe / 衍生绘制 @甶丶"
    const derivMatch = /原设\s*([^/]+?)\s*\/\s*衍生绘制\s*(.+)/.exec(s);
    if (derivMatch) {
      return [
        { name: resolveArtistAlias(derivMatch[2]), role: "illustrator" },
        { name: resolveArtistAlias(derivMatch[1]), role: "original_designer" }
      ];
    }

    // Special pattern: "呼呼呼哐哐哐（ZipZipPipe 代发）" -> reposted by ZipZipPipe, author is 呼呼呼哐哐哐
    const repostMatch = /^(.+?)[（(]\s*ZipZipPipe\s*代发\s*[）)]$/i.exec(s);
    if (repostMatch) {
      return [{ name: resolveArtistAlias(repostMatch[1]), role: "illustrator" }];
    }

    // Split joint credits on "/" or "×" outside parentheses, never splitting Reddit paths like "r/DeepSeek" or "r/singularity".
    const parts = [];
    let cur = "";
    let depth = 0;
    for (let i = 0; i < s.length; i++) {
      const ch = s[i];
      if (ch === "(" || ch === "（") depth++;
      else if ((ch === ")" || ch === "）") && depth > 0) depth--;
      const isRedditSlash = ch === "/" && i > 0 && /[rRuU]/.test(s[i - 1]) && (i === 1 || /[\s(（]/.test(s[i - 2]));
      if (depth === 0 && !isRedditSlash && (ch === "/" || ch === "×")) {
        if (cur.trim()) parts.push(cur.trim());
        cur = "";
      } else {
        cur += ch;
      }
    }
    if (cur.trim()) parts.push(cur.trim());
    const out = [];
    const seen = new Set();

    for (const part of parts) {
      // Skip non-author filler tokens
      if (/^(?:社区二创|社区补全|社区参考补全|社区投稿)$/.test(part)) continue;
      const canon = resolveArtistAlias(part);
      if (!canon || seen.has(canon)) continue;
      seen.add(canon);
      out.push({
        name: canon,
        role: opts.isCharDesigner ? "original_designer" : (parts.length > 1 ? "collaborator" : "illustrator")
      });
    }

    if (!out.length) {
      return [{ name: resolveArtistAlias(s), role: "illustrator" }];
    }
    return out;
  }

  // Primary illustrator name for compact display / single-select filters, keeping alias consistency.
  function primaryIllustrator(rawCredit = "") {
    const list = parseCreditContributors(rawCredit);
    const illu = list.find(x => x.role === "illustrator") || list[0];
    return illu ? illu.name : "绘制者待补";
  }

  function getArtistMeta(nameOrId = "") {
    const key = String(nameOrId || "").trim().toLowerCase();
    return ID_TO_ENTRY.get(key) || NAME_TO_ENTRY.get(key) || ALIAS_TO_ENTRY.get(key) || null;
  }

  function artistIdOf(rawName = "") {
    const canon = resolveArtistAlias(rawName);
    const preset = getArtistMeta(canon);
    if (preset) return preset.id;
    return "artist-" + canon.toLowerCase().replace(/[^a-z0-9\u4e00-\u9fff]+/g, "-").replace(/^-+|-+$/g, "");
  }

  function resolveArtistNameByParam(param = "", directoryMap = null) {
    if (!param) return "";
    const byPreset = getArtistMeta(param);
    if (byPreset) return byPreset.name;
    const canon = resolveArtistAlias(param);
    if (directoryMap && directoryMap.has(canon)) return canon;
    if (directoryMap) {
      for (const [name, profile] of directoryMap.entries()) {
        if (profile.id === param || name.toLowerCase() === param.toLowerCase()) return name;
      }
    }
    return canon;
  }

  window.AtlasShared = {
    ARTIST_REGISTRY,
    normalizeTerm,
    searchIndex,
    resolveArtistAlias,
    parseCreditContributors,
    primaryIllustrator,
    getArtistMeta,
    artistIdOf,
    resolveArtistNameByParam
  };
})();
