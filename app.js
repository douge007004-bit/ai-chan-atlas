(function () {
  const ZZP_RE = /zipzippipe/i;
  const FUZHU_RE = /甶丶/;
  const TAX = window.AtlasTaxonomy || null;

  const state = {
    data: null,
    charMap: new Map(),
    cutoutMap: new Map(),
    zzpMilestones: [],
    combinedDerivatives: [],
    view: "hub",
    hubSection: "overview",
    origin: "all",
    category: "all",
    lineage: "all",
    galleryMode: "standard",
    galleryArt: "all",
    tagFilters: TAX ? TAX.emptyTagFilters() : {},
    tagFiltersOpen: false,
    onlyNeedsReview: false,
    modalArt: "all",
    modalArtist: "all",
    modalFormNode: null,
    formTreeCollapsed: new Set(),
    query: "",
    favorites: new Set(),
    favoritesOnly: false,
    mediaChar: "all",
    mediaStyle: "all",
    mediaOrigin: "all",
    mediaSort: "latest",
    memeLayout: "cards",
    videoSpotlightMode: "popular",
    expandedGroups: new Set(),
    lastRandomCharId: null,
    activeChar: null,
    activeVariantIndex: 0,
    activeVariants: [],
    activeCoupleId: null,
    bgMode: "cutout",
    lightboxItems: [],
    lightboxIndex: 0,
    lightboxSource: null,
    lightboxComicId: null,
    lightboxBgMode: "float",
    suppressUrlSync: false,
    modalTriggerEl: null,
    contributeTriggerEl: null,
    lightboxTriggerEl: null,
    videoList: [],
    videoIndex: 0,
    activeVideoId: null,
    videoTriggerEl: null
  };

  const COMIC_PROGRESS_STORAGE_KEY = "ai_girls_atlas_comic_progress_v1";
  const VALID_VIEWS = new Set(["hub", "gallery", "artworks", "couples", "videos", "memes", "comics", "derivatives", "artists", "character"]);
  const HUB_SECTIONS = new Set(["overview", "curations", "characters", "groups", "videos", "extras"]);
  const FAVORITES_KEY = "ai_girls_atlas_favorites_v1";
  const DENSITY_KEY = "ai_girls_atlas_density";
  const MEME_LAYOUT_KEY = "ai_girls_atlas_meme_layout";
  const THEME_KEY = "ai_girls_atlas_theme";
  const CONTRIBUTE_TEMPLATE = [
    "【AI 娘图谱 · 投稿线索】",
    "- 角色名：",
    "- 目标分区：（原设中心 / 角色图鉴 / CP 群像 / AI 视频 / 表情包 / 同人漫画 / 衍生立体）",
    "- 画师或 UP 主昵称：",
    "- 原始出处链接 sourceUrl：",
    "- 补充说明：（如是否纯白底单人立绘、授权协议、设定亮点或关联角色等）"
  ].join("\n");

  const CATEGORY_LABELS = {
    "core-llm": "核心大模型",
    "multimodal": "多模态与垂直",
    "dev-tools": "开发工具与生态"
  };

  const ORIGIN_LABELS = {
    zipzippipe: "ZipZipPipe 原设体系",
    fuzhu: "@甶丶 独立角色设计",
    community: "社区与开源扩展角色"
  };

  const ORIGIN_DESCS = {
    zipzippipe: "中文 AI 娘矩阵的核心视觉原型，涵盖主流大模型、多模态与开发工具拟人设定。",
    fuzhu: "画师 @甶丶 创作的独立 AI 娘原设，多配有奇幻/科幻双造型与完整三视图。",
    community: "官方拟人、开源项目与社区画师补充的生态角色。"
  };

  const COUPLE_ORDER = [
    "ZipZipPipe 贺图与原设",
    "画师双人 CP",
    "家族多形态对照",
    "多人联动群像"
  ];

  const VIDEO_ORDER = [
    "合集·AI娘们",
    "ZipZipPipe 番外与剧场",
    "ZipZipPipe 联合共创",
    "社区精选剧场"
  ];

  const MEME_ORDER = [
    "Q 版表情与贴纸",
    "名场面与 B 站梗图",
    "正圆头像与徽章",
    "漫画截帧与海外梗"
  ];

  const COMIC_ORDER = [
    "长篇连载与校园群像",
    "双人互动与剧情短漫",
    "四格与玩梗短漫"
  ];

  const DERIVATIVE_ORDER = [
    "FUMO 与实物周边",
    "精致手办",
    "角色空间",
    "真人写实定妆"
  ];

  const VIEW_META = {
    hub: {
      title: "ZipZipPipe 原设中心",
      lead: "以 ZipZipPipe 拟人原设与系列视频为原点，串联全站角色档案与社区二创。",
      searchPlaceholder: "全站搜索角色、画师、视频或作品"
    },
    gallery: {
      title: "角色图鉴",
      lead: "按角色原设、领域与谱系找人，按作品类型挑图。打开档案可继续筛选绘制者。",
      searchPlaceholder: "搜索角色名、别称、模型、画师或谱系"
    },
    artworks: {
      title: "独立立绘画廊",
      lead: "以单张作品为单位集中赏图，共用立绘自动去重，完整保留构图细节。",
      summaryUnit: "张去重作品",
      searchPlaceholder: "搜索作品标题、角色、画师或任意标签"
    },
    couples: {
      title: "CP 与群像",
      lead: "按 ZipZipPipe 贺图原设、画师双人 CP、家族对照与多人联动群像分节整理。",
      summaryUnit: "组 CP 与群像",
      searchPlaceholder: "搜索 CP、角色、群像主题或画师",
      emptyTitle: "未找到匹配的 CP 或群像",
      emptyCopy: "可以切换分类标签、选择其他角色或清除关键词查看全部作品。"
    },
    videos: {
      title: "AI 娘视频剧场",
      lead: "收录 ZipZipPipe 合集、番外剧场、联合共创与社区短片，支持站内播放与切集。",
      summaryUnit: "部视频",
      searchPlaceholder: "搜索视频标题、UP 主、角色或 BV 号",
      emptyTitle: "未找到匹配的视频",
      emptyCopy: "可以切换视频合集、选择角色或清空关键词查看全部视频。"
    },
    memes: {
      title: "表情包与梗图",
      lead: "归整为 Q 版表情、名场面梗图、正圆头像与漫画截帧四类，优先呈现 ZipZipPipe 原画。",
      summaryUnit: "组表情包",
      searchPlaceholder: "搜索表情包标题、角色、画师或梗关键词",
      emptyTitle: "未找到匹配的表情包",
      emptyCopy: "可以切换表情分类、调整来源或清除关键词查看全部作品。"
    },
    comics: {
      title: "同人漫画",
      lead: "按长篇连载、双人剧情短漫与四格玩梗分类，内置分话阅读器与阅读进度记忆。",
      summaryUnit: "部同人漫画",
      searchPlaceholder: "搜索漫画标题、角色或画师",
      emptyTitle: "未找到匹配的同人漫画",
      emptyCopy: "可以切换漫画分类或清除关键词查看全部同人漫画。"
    },
    derivatives: {
      title: "衍生周边与真人立体",
      lead: "汇集 FUMO 玩偶、实物立牌、手办、角色空间与真人写实定妆作品。",
      summaryUnit: "件衍生与立体作品",
      searchPlaceholder: "搜索周边、手办、角色空间或写实定妆",
      emptyTitle: "未找到匹配的衍生或立体作品",
      emptyCopy: "可以切换衍生分类、筛选角色或清空关键词查看全部作品。"
    },
    artists: {
      title: "画师主页与演变时间线",
      lead: "严格区分原设画师与具体作品绘制者，并提供基于真实资料的角色设计演变时间线。",
      summaryUnit: "位画师",
      searchPlaceholder: "搜索画师昵称、原设角色或参与绘制的角色"
    },
    character: {
      title: "角色档案详情",
      lead: "",
      searchPlaceholder: "搜索角色、画师、视频或作品"
    }
  };

  let toastEl = null;
  let toastTimer = null;
  let shareBtnTimer = null;
  let videoShareTimer = null;
  let contributeCopyTimer = null;

  const webpBundle = Boolean(document.querySelector('meta[name="atlas-assets"][content="webp"]'));

  function isLocalDevHost() {
    return (
      !webpBundle &&
      window.location.protocol !== "file:" &&
      (window.location.hostname === "127.0.0.1" || window.location.hostname === "localhost")
    );
  }

  function isLocalAssetEnv() {
    if (webpBundle) return false;
    const proto = window.location.protocol;
    const host = (window.location.hostname || "").toLowerCase();
    return (
      proto === "file:" ||
      host === "" ||
      host === "localhost" ||
      host === "127.0.0.1" ||
      host === "::1" ||
      host === "[::1]"
    );
  }

  function toWebpAsset(src) {
    if (typeof src !== "string") return null;
    const match = /^assets\/(images|thumbs|cutouts)\/(.+)\.(png|jpe?g|webp|gif|bmp)$/i.exec(src);
    if (!match) return null;
    return `assets_webp/${match[1]}/${match[2]}.webp`;
  }

  const publicEdition = Boolean(document.querySelector('meta[name="atlas-edition"][content="public"]'));

  const els = {
    header: document.getElementById("siteHeader"),
    brandHome: document.getElementById("brandHome"),
    themeToggleBtn: document.getElementById("themeToggleBtn"),
    themeToggleIcon: document.getElementById("themeToggleIcon"),
    themeColorMeta: document.getElementById("themeColorMeta"),
    openContributeBtn: document.getElementById("openContributeBtn"),
    hubToolbar: document.getElementById("hubToolbar"),
    hubTabs: document.getElementById("hubTabs"),
    filterToolbar: document.getElementById("filterToolbar"),
    originTabs: document.getElementById("originTabs"),
    galleryArtFilters: document.getElementById("galleryArtFilters"),
    galleryArtGroups: document.getElementById("galleryArtGroups"),
    galleryArtType: document.getElementById("galleryArtType"),
    galleryTagFilters: document.getElementById("galleryTagFilters"),
    artworksToolbar: document.getElementById("artworksToolbar"),
    artworksView: document.getElementById("artworksView"),
    artistsToolbar: document.getElementById("artistsToolbar"),
    artistsView: document.getElementById("artistsView"),
    characterPageView: document.getElementById("characterPageView"),
    masthead: document.querySelector(".masthead"),
    categorySelect: document.getElementById("categorySelect"),
    mediaFilterBar: document.getElementById("mediaFilterBar"),
    mediaCategoryTabs: document.getElementById("mediaCategoryTabs"),
    mediaOriginSelect: document.getElementById("mediaOriginSelect"),
    mediaSortSelect: document.getElementById("mediaSortSelect"),
    mediaPillsStack: document.getElementById("mediaPillsStack"),
    mediaCharPills: document.getElementById("mediaCharPills"),
    mediaCharSelect: document.getElementById("mediaCharSelect"),
    memeLayoutSwitch: document.getElementById("memeLayoutSwitch"),
    pageTitle: document.getElementById("pageTitle"),
    pageLead: document.getElementById("pageLead"),
    randomCharBtn: document.getElementById("randomCharBtn"),
    favoriteFilter: document.getElementById("favoriteFilter"),
    modalFavorite: document.getElementById("modalFavorite"),
    densitySwitch: document.getElementById("densitySwitch"),
    hubView: document.getElementById("hubView"),
    galleryView: document.getElementById("galleryView"),
    couplesView: document.getElementById("couplesView"),
    lineageView: document.getElementById("lineageView"),
    memesView: document.getElementById("memesView"),
    derivativesView: document.getElementById("derivativesView"),
    comicsView: document.getElementById("comicsView"),
    videosView: document.getElementById("videosView"),
    emptyState: document.getElementById("emptyState"),
    resultsSummary: document.getElementById("resultsSummary"),
    resetFilters: document.getElementById("resetFilters"),
    lineageSelect: document.getElementById("lineageSelect"),
    searchInput: document.getElementById("searchInput"),
    footerMeta: document.getElementById("footerMeta"),
    detailModal: document.getElementById("detailModal"),
    modalPanel: document.getElementById("modalPanel"),
    modalBody: document.getElementById("modalBody"),
    modalAccentDot: document.getElementById("modalAccentDot"),
    closeModal: document.getElementById("closeModal"),
    modalTitle: document.getElementById("modalTitle"),
    openCharPageBtn: document.getElementById("openCharPageBtn"),
    modalCompareBtn: document.getElementById("modalCompareBtn"),
    shareCharBtn: document.getElementById("shareCharBtn"),
    modalAliases: document.getElementById("modalAliases"),
    artworkFrame: document.getElementById("artworkFrame"),
    prevVariantBtn: document.getElementById("prevVariantBtn"),
    nextVariantBtn: document.getElementById("nextVariantBtn"),
    modalImage: document.getElementById("modalImage"),
    bgModeToggle: document.getElementById("bgModeToggle"),
    variantCaption: document.getElementById("variantCaption"),
    variantFormPath: document.getElementById("variantFormPath"),
    variantTagsRow: document.getElementById("variantTagsRow"),
    variantSourceLink: document.getElementById("variantSourceLink"),
    variantExtraSources: document.getElementById("variantExtraSources"),
    variantStrip: document.getElementById("variantStrip"),
    variantComicLink: document.getElementById("variantComicLink"),
    variantGroups: document.getElementById("variantGroups"),
    variantFilters: document.getElementById("variantFilters"),
    variantType: document.getElementById("variantType"),
    variantArtist: document.getElementById("variantArtist"),
    variantKind: document.getElementById("variantKind"),
    modalFormTreeSection: document.getElementById("modalFormTreeSection"),
    modalSpecs: document.getElementById("modalSpecs"),
    modalAppearance: document.getElementById("modalAppearance"),
    modalPersonality: document.getElementById("modalPersonality"),
    modalComparison: document.getElementById("modalComparison"),
    modalCouplesSection: document.getElementById("modalCouplesSection"),
    modalCouplesList: document.getElementById("modalCouplesList"),
    modalPeersSection: document.getElementById("modalPeersSection"),
    modalPeersList: document.getElementById("modalPeersList"),
    modalMediaSection: document.getElementById("modalMediaSection"),
    modalMediaTitle: document.getElementById("modalMediaTitle"),
    modalMediaList: document.getElementById("modalMediaList"),
    modalAttribution: document.getElementById("modalAttribution"),
    modalVideos: document.getElementById("modalVideos"),
    contributeModal: document.getElementById("contributeModal"),
    closeContributeModal: document.getElementById("closeContributeModal"),
    copyContributeTemplateBtn: document.getElementById("copyContributeTemplateBtn"),
    videoModal: document.getElementById("videoModal"),
    videoModalTitle: document.getElementById("videoModalTitle"),
    videoModalCounter: document.getElementById("videoModalCounter"),
    shareVideoBtn: document.getElementById("shareVideoBtn"),
    videoModalMeta: document.getElementById("videoModalMeta"),
    videoModalBody: document.getElementById("videoModalBody"),
    videoPlaylistAside: document.getElementById("videoPlaylistAside"),
    videoPlaylistCount: document.getElementById("videoPlaylistCount"),
    videoPlaylistItems: document.getElementById("videoPlaylistItems"),
    closeVideoModal: document.getElementById("closeVideoModal"),
    videoPlayerFrame: document.getElementById("videoPlayerFrame"),
    videoPlayerFallback: document.getElementById("videoPlayerFallback"),
    videoFallbackLink: document.getElementById("videoFallbackLink"),
    videoModalCaption: document.getElementById("videoModalCaption"),
    videoModalMembers: document.getElementById("videoModalMembers"),
    videoModalPrev: document.getElementById("videoModalPrev"),
    videoModalNext: document.getElementById("videoModalNext"),
    videoModalSource: document.getElementById("videoModalSource"),
    openLightbox: document.getElementById("openLightbox"),
    lightbox: document.getElementById("lightbox"),
    lightboxCutoutSwitch: document.getElementById("lightboxCutoutSwitch"),
    lightboxBgToggle: document.getElementById("lightboxBgToggle"),
    lightboxCustomColor: document.getElementById("lightboxCustomColor"),
    lightboxZoomBadge: document.getElementById("lightboxZoomBadge"),
    lightboxActualSize: document.getElementById("lightboxActualSize"),
    lightboxFullscreen: document.getElementById("lightboxFullscreen"),
    lightboxCompareBtn: document.getElementById("lightboxCompareBtn"),
    lightboxMetaBar: document.getElementById("lightboxMetaBar"),
    lightboxThumbRail: document.getElementById("lightboxThumbRail"),
    lightboxMedia: document.getElementById("lightboxMedia"),
    lightboxPrev: document.getElementById("lightboxPrev"),
    lightboxNext: document.getElementById("lightboxNext"),
    closeLightbox: document.getElementById("closeLightbox"),
    lightboxImage: document.getElementById("lightboxImage"),
    lightboxCaption: document.getElementById("lightboxCaption"),
    readerTitle: document.getElementById("readerTitle"),
    lightboxZoom: document.getElementById("lightboxZoom"),
    lightboxDownload: document.getElementById("lightboxDownload"),
    episodeSelect: document.getElementById("episodeSelect"),
    lightboxComicControls: document.getElementById("lightboxComicControls"),
    lightboxPageSlider: document.getElementById("lightboxPageSlider"),
    lightboxPageInput: document.getElementById("lightboxPageInput"),
    lightboxPageTotal: document.getElementById("lightboxPageTotal"),
    lightboxRestartBtn: document.getElementById("lightboxRestartBtn"),
    workFilters: document.getElementById("workFilters"),
    moreWorks: document.getElementById("moreWorks"),
    variantPanel: document.getElementById("variantPanel"),
    backToTop: document.getElementById("backToTop")
  };

  // Unpublished artwork has a catalogue ID, never a loadable URL.
  const isBundled = src =>
    typeof src === "string" &&
    /^assets(?:_webp)?\/(?:images|thumbs|cutouts)\//.test(src) &&
    !/[\\?#\u0000-\u001f]/.test(src) &&
    !src.split("/").some(seg => !seg || seg === "." || seg === "..") &&
    /\.(?:png|jpe?g|webp|gif|bmp)$/i.test(src);

  function encodeRelativeAsset(src) {
    return /^https?:\/\//i.test(src) ? src : src.split("/").map(encodeURIComponent).join("/");
  }

  function buildFallbackChain(variant, preferCutout = true, preferThumb = false) {
    const chain = [];
    const localEnv = isLocalAssetEnv();
    function pushAsset(stage, rawSrc) {
      if (!rawSrc) return;
      const webpSrc = toWebpAsset(rawSrc);
      if (localEnv) {
        chain.push({ stage, src: rawSrc });
        if (webpSrc && webpSrc !== rawSrc) chain.push({ stage, src: webpSrc });
      } else if (webpSrc) {
        chain.push({ stage, src: webpSrc });
      } else {
        chain.push({ stage, src: rawSrc });
      }
    }
    if (preferThumb && variant.thumbFile) pushAsset("thumb", variant.thumbFile);
    if (preferCutout && variant.cutoutFile) pushAsset("cutout", variant.cutoutFile);
    if (variant.file) pushAsset("file", variant.file);
    if (!publicEdition && localEnv && variant.remoteUrl && /^https:\/\//i.test(variant.remoteUrl)) {
      chain.push({ stage: "remoteUrl", src: variant.remoteUrl });
    }
    chain.push({ stage: "placeholder", src: "assets/placeholder.svg" });
    const seen = new Set();
    return chain.filter((entry) => {
      if ((entry.stage !== "placeholder" && entry.stage !== "remoteUrl" && !isBundled(entry.src)) || seen.has(entry.src)) return false;
      seen.add(entry.src);
      return true;
    });
  }

  function applyImageFallback(img, variant, preferCutout = true, preferThumb = false, onStageChange = null) {
    img.hidden = false;
    img.referrerPolicy = "no-referrer";
    img.decoding = "async";
    img.classList.toggle("is-loading", preferThumb);
    img.onload = () => {
      img.classList.remove("is-loading");
      if (img === els.lightboxImage) sizeReaderImage();
      if (!preferThumb && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
        img.animate([{ opacity: 0.72 }, { opacity: 1 }], { duration: 180, easing: "ease-out" });
      }
    };
    const chain = buildFallbackChain(variant, preferCutout, preferThumb);
    let idx = 0;
    img.onerror = null;

    function showStage() {
      const { stage, src } = chain[idx];
      img.dataset.fallbackStage = stage;
      if (stage === "placeholder") img.classList.remove("is-loading");
      if (typeof onStageChange === "function") onStageChange(stage, src);
      img.src = encodeRelativeAsset(src);
    }
    img.onerror = () => {
      if (++idx < chain.length) return showStage();
      img.onerror = null;
      img.removeAttribute("src");
      img.hidden = true;
      img.alt = "本版未附图片 · " + img.alt;
    };
    showStage();
  }

  function applyPathFallback(img, src, thumbFile = null) {
    const variant = state.cutoutMap.get(src) || { file: src };
    applyImageFallback(img, { ...variant, thumbFile }, true, Boolean(thumbFile));
  }

  function debounce(fn, waitMs) {
    let timer = null;
    return function (...args) {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        fn.apply(this, args);
      }, waitMs);
    };
  }

  function showToast(message) {
    if (!toastEl) {
      toastEl = document.createElement("div");
      toastEl.className = "atlas-toast";
      toastEl.setAttribute("role", "status");
      toastEl.setAttribute("aria-live", "polite");
      document.body.appendChild(toastEl);
    }
    toastEl.textContent = message;
    toastEl.classList.add("is-visible");
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl.classList.remove("is-visible");
      toastTimer = null;
    }, 2000);
  }

  async function copyTextToClipboard(text) {
    if (text === location.href && location.protocol === "file:") text = "index.html" + location.hash;
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch (_) {
        // Fallback below
      }
    }
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      ta.style.pointerEvents = "none";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(ta);
      return ok;
    } catch (_) {
      return false;
    }
  }

  // ---- Origin & category classification ----

  // The legacy "group" controls ordering only. Each file has one primary type,
  // independent of the character's design credit and the artwork's illustrator.
  const ART_GROUPS = [
    { id: "portrait", name: "角色立绘", types: {
      base: "基础立绘", early: "早期设定", model: "模型分支", alternate: "衍生造型",
      outfit: "服装差分", festive: "节日换装", chibi: "Q 版立绘"
    } },
    { id: "design", name: "设定资料", types: {
      turnaround: "三视图", reference: "人设与设定卡", costume: "服装设定"
    } },
    { id: "illustration", name: "插画壁纸", types: {
      scene: "场景插画", wallpaper: "壁纸", poster: "海报与封面", closeup: "头像与特写"
    } },
    { id: "ensemble", name: "群像贺图", types: {
      duo: "双人同框", family: "家族对照", group: "多人群像", tribute: "纪念贺图"
    } }
  ];
  const artNames = new Map([["all", "全部作品"]]);
  const artParents = new Map();
  for (const group of ART_GROUPS) {
    artNames.set(group.id, group.name);
    for (const [type, name] of Object.entries(group.types)) {
      artNames.set(type, name);
      artParents.set(type, group.id);
    }
  }

  function artworkType({ label = "", file = "", cutoutFile }) {
    // Prefer the format of the whole image, e.g. a chibi turnaround is a sheet.
    if (/三视图|三面图|turnaround/i.test(label)) return "turnaround";
    if (/服装设定|旗袍设定/.test(label)) return "costume";
    if (/设定卡|补充设定|设定稿|人设图|设定板/.test(label)) return "reference";
    if (/贺图|发布会纸飞机/.test(label)) return "tribute";
    if (/壁纸/.test(label) || /-wallpaper\./.test(file)) return "wallpaper";
    if (/海报|封面/.test(label)) return "poster";
    if (/家族群像|并排对比|全家福/.test(label)) return "family";
    if (/双人同框|双鲸婚纱|银龙的拥抱/.test(label)) return "duo";
    if (/群像|合影|多人同框/.test(label) || file.includes("/groups/")) return "group";
    if (/头像|近景|特写/.test(label)) return "closeup";
    if (/圣诞|万圣节|周年新装/.test(label)) return "festive";
    // Fable's full-size design shares the atlas-chibi file suffix.
    if (/Q\s*版|官方终端伴随精灵/.test(label) || (/-chibi[.-]/.test(file) && !file.includes("claude-fable-5"))) return "chibi";
    if (/初设|早期立绘|暂定稿/.test(label)) return "early";
    if (/场景插画|书房壁炉|桌前小憩/.test(label)) return "scene";
    if (/^V4|Harness|Image 2|Astra|Gemini [4P]|GLM |Zcode|K3\.1|Qwen4|Mistral 5|Minimax M4|Gluon|Helium|Hydrogen|Titanium|Claude Fable/i.test(label)) return "model";
    if (/短裙女仆|冬装|女仆装Grok|被封号女仆|晶钻礼服|礼裙|哥特礼服|JK服|服装差分|粉色换装|披风版|皮肤|双翼女仆/.test(label)) return "outfit";
    if (/小号立绘|Galgame|形态|3D 全身|机甲拟人/.test(label) || /-fuzhu-(fantasy|scifi)\./.test(file)) return "alternate";
    if (/立绘|原设|全身像/.test(label) || cutoutFile) return "base";
    return "scene";
  }

  function illustrator(credit = "") {
    if (window.AtlasShared?.primaryIllustrator) return window.AtlasShared.primaryIllustrator(credit);
    if (/衍生绘制 @甶丶/.test(credit)) return "甶丶";
    if (/^ZipZipPipe/i.test(credit)) return "ZipZipPipe";
    return credit || "绘制者待补";
  }

  function matchesArt(v, key) {
    return key === "all" || v.artType === key || artParents.get(v.artType) === key;
  }

  function getCharacterOriginGroup(c) {
    if (ZZP_RE.test(c.creator || "")) return "zipzippipe";
    if (FUZHU_RE.test(c.creator || "")) return "fuzhu";
    return "community";
  }

  function isZzpWork(item) {
    return Boolean(item && ZZP_RE.test(item.creator || ""));
  }

  function isOriginalSiteCreator(creator) {
    return typeof creator === "string" && /(站长自制|本站)/.test(creator);
  }

  function classifyCouple(cp) {
    const cr = cp.creator || "";
    const members = cp.members || [];
    if (/衍生绘制/.test(cr) || members.length === 1) return "家族多形态对照";
    if (ZZP_RE.test(cr)) return "ZipZipPipe 贺图与原设";
    if (members.length >= 3) return "多人联动群像";
    return "画师双人 CP";
  }

  function classifyMeme(item) {
    const t = item.tag || "";
    if (/头像/.test(t)) return "正圆头像与徽章";
    if (/漫画|海外/.test(t)) return "漫画截帧与海外梗";
    if (/名场面|B站梗图|群聊梗图|日常吐槽|画师原图|Q版梗图|^梗图$/.test(t)) return "名场面与 B 站梗图";
    return "Q 版表情与贴纸";
  }

  function classifyComic(item) {
    const t = item.tag || "";
    const pages = (item.pages || []).length;
    if (/长篇|校园|连载|系列|画集/.test(t) || pages >= 12) return "长篇连载与校园群像";
    if (/海外|四格|搞笑|玩梗/.test(t)) return "四格与玩梗短漫";
    return "双人互动与剧情短漫";
  }

  function classifyDerivative(item) {
    if (item._sourceSection === "realistic3d" || item.styleType === "写实人像") return "真人写实定妆";
    const s = item.styleType || "";
    if (s === "精致手办") return "精致手办";
    if (s === "角色空间") return "角色空间";
    return "FUMO 与实物周边";
  }

  function classifyVideo(item) {
    return item.styleType || "AI 娘视频";
  }

  function getItemCategory(viewKey, item) {
    if (viewKey === "couples") return classifyCouple(item);
    if (viewKey === "memes") return classifyMeme(item);
    if (viewKey === "comics") return classifyComic(item);
    if (viewKey === "derivatives") return classifyDerivative(item);
    if (viewKey === "videos") return classifyVideo(item);
    return "";
  }

  function getCategoryOrder(viewKey) {
    if (viewKey === "couples") return COUPLE_ORDER;
    if (viewKey === "memes") return MEME_ORDER;
    if (viewKey === "comics") return COMIC_ORDER;
    if (viewKey === "derivatives") return DERIVATIVE_ORDER;
    if (viewKey === "videos") return VIDEO_ORDER;
    return [];
  }

  function collectZzpMilestones(characters) {
    const map = new Map();
    const milestoneRe = /(?:zip-group|opencode-group|infra-group|mistral-group|ernie-fable-group|generative-group|gemini-family\.png|bilibili-1281244437288058884|qwen-zip-60000|deepseek-zip-qixi|glm-zip-53\.png|vera-agent\.png)/i;
    for (const c of characters) {
      for (const v of c.variants || []) {
        if (!v.file) continue;
        const isFuzhuFamily = /fuzhu-family|family-12-group/i.test(v.file) || /衍生绘制/.test(v.creator || "");
        if (isFuzhuFamily) continue;
        const matched = milestoneRe.test(v.file) || (/贺图|合影/.test(v.label || "") && ZZP_RE.test(v.creator || ""));
        if (!matched) continue;
        if (!map.has(v.file)) {
          const meta = extractMilestoneMeta(v.label || "", v.file);
          map.set(v.file, {
            id: "milestone-" + v.file.split("/").pop().replace(/\.[^.]+$/, ""),
            file: v.file,
            thumbFile: v.thumbFile,
            title: v.label || "ZipZipPipe 贺图",
            creator: v.creator || "ZipZipPipe",
            sourceUrl: v.originalSource || v.sourceUrl || "",
            characters: [],
            score: meta.score,
            nodeLabel: meta.nodeLabel,
            nodeKind: meta.nodeKind
          });
        }
        const entry = map.get(v.file);
        if (!entry.characters.includes(c.id)) entry.characters.push(c.id);
      }
    }
    return [...map.values()].sort((a, b) => b.score - a.score || a.title.localeCompare(b.title, "zh-CN"));
  }

  function extractMilestoneMeta(label, file) {
    const text = `${label} ${file}`;
    const wan = /([0-9]+(?:\.[0-9]+)?)\s*万/.exec(text);
    if (wan) {
      const val = parseFloat(wan[1]);
      return { score: Math.round(val * 10000), nodeLabel: `${wan[1]} 万粉里程碑`, nodeKind: "milestone" };
    }
    if (/万粉/.test(text)) return { score: 10000, nodeLabel: "1 万粉里程碑", nodeKind: "milestone" };
    const num = /(\d{4,5})\s*(?:粉|贺图)/.exec(text) || /zip-group-(\d{4,5})/.exec(text);
    if (num) {
      const n = Number(num[1]);
      const fmt = n >= 10000 ? `${(n / 10000).toFixed(1).replace(/\.0$/, "")} 万粉里程碑` : `${n.toLocaleString("en-US")} 粉里程碑`;
      return { score: n, nodeLabel: fmt, nodeKind: "milestone" };
    }
    if (/国庆/.test(text)) return { score: 99900, nodeLabel: "国庆特别合影", nodeKind: "festival" };
    if (/中秋/.test(text)) return { score: 99800, nodeLabel: "中秋特别贺图", nodeKind: "festival" };
    if (/七夕/.test(text)) return { score: 99700, nodeLabel: "七夕特别贺图", nodeKind: "festival" };
    if (/发布贺图/.test(text)) return { score: 900, nodeLabel: "版本发布贺图", nodeKind: "festival" };
    return { score: 500, nodeLabel: "特别纪念", nodeKind: "festival" };
  }

  function buildCombinedDerivatives(data) {
    const deriv = (data.derivatives || []).map(item => ({
      ...item,
      _sourceSection: "derivatives"
    }));
    const r3d = (data.realistic3d || []).map(item => ({
      ...item,
      _sourceSection: "realistic3d"
    }));
    // Place ZipZipPipe originals first within each bucket.
    const sortZzpFirst = list => [...list].sort((a, b) => Number(isZzpWork(b)) - Number(isZzpWork(a)));
    return [...sortZzpFirst(deriv), ...sortZzpFirst(r3d)];
  }

  function getMediaCharacterIds(item) {
    return [...new Set([
      ...(item.characters || []),
      ...(item.members || []),
      ...(item.pages || []).flatMap(page => page.characters || [])
    ])];
  }

  function postKey(item) {
    const url = (item.sourceUrl || "").trim().replace(/\/$/, "");
    if (/^https?:\/\/(?:www\.)?(?:github\.com\/|pixiv\.net\/users\/)/i.test(url)) return "";
    return url;
  }

  function imagePaths(item) {
    return [item.file, item.cutoutFile, item.thumbFile].filter(Boolean);
  }

  function prepareCharacter(character) {
    const seen = new Set();
    const variants = (character.variants || []).filter(v => {
      if (v.file && seen.has(v.file)) return false;
      if (v.file) seen.add(v.file);
      return true;
    }).map(v => ({
      ...v,
      artType: (v.artType && artNames.has(v.artType)) ? v.artType : artworkType(v),
      artist: illustrator(v.creator)
    }));
    // Preserve legacy share links and default portraits; honor explicit defaultWorkId without reordering.
    variants.sort((a, b) => Number(a.group === "fanart") - Number(b.group === "fanart"));
    let leadIndex = -1;
    if (character.defaultWorkId) {
      leadIndex = variants.findIndex(v => v.workId === character.defaultWorkId || v.file === character.defaultWorkId);
    }
    if (leadIndex < 0) {
      leadIndex = Math.max(0, variants.findIndex(v => isBundled(v.file)));
    }
    const labels = [...new Set(variants.map(v => v.label))];
    const summary = character.summary || labels.slice(0, 3).join(" · ") + (labels.length > 3 ? " …" : "");
    return {
      ...character,
      originGroup: getCharacterOriginGroup(character),
      summary,
      variants,
      lead: variants[leadIndex],
      leadIndex
    };
  }

  function distinctArt(characters) {
    return [...new Map(characters.flatMap(c => c.variants.map(v => [v.file, v]))).values()];
  }

  function artCount(variants) {
    return variants.length + (variants.every(v => isBundled(v.file)) ? " 张" : " 条");
  }

  function normalizeTerm(value) {
    if (window.AtlasShared?.normalizeTerm) return window.AtlasShared.normalizeTerm(value);
    return String(value ?? "").normalize("NFKC").toLowerCase().replace(/[\s_\-·]+/g, "");
  }

  function searchWords() {
    return state.query.trim().split(/\s+/).map(normalizeTerm).filter(Boolean);
  }

  function buildSearchIndexes(data) {
    const characters = data.characters || [];
    state.charMap = new Map(characters.map((c) => [c.id, c]));

    characters.forEach((c) => {
      c._searchIndex = [
        c.id,
        c.name,
        c.model,
        c.developer,
        c.creator || "",
        ORIGIN_LABELS[c.originGroup] || "",
        CATEGORY_LABELS[c.category] || "",
        c.lineage,
        c.archetype,
        c.summary,
        c.appearance,
        c.comparison,
        c.personality,
        ...(c.aliases || []),
        ...(TAX ? TAX.collectTreeKeywords(c.formTree) : []),
        ...c.variants.flatMap(v => [
          v.workId,
          v.label,
          v.title,
          v.designNote,
          v.publishedAt,
          v.creator,
          artNames.get(v.artType),
          ...Object.values(v.tags || {}).flat(),
          ...(v.additionalSources || []).map(s => s.creator)
        ])
      ].map(normalizeTerm).join(" ");
    });

    (data.couples || []).forEach((cp) => {
      const memberNames = getMediaCharacterIds(cp)
        .map((id) => state.charMap.get(id))
        .filter(Boolean)
        .flatMap((c) => [c.id, c.name, c.model, ...(c.aliases || [])]);
      cp._searchIndex = [
        cp.id || "",
        cp.title || "",
        cp.subtitle || "",
        cp.tag || "",
        classifyCouple(cp),
        cp.description || "",
        cp.creator || "",
        cp.sourceLabel || "",
        ...memberNames
      ].map(normalizeTerm).join(" ");
    });

    for (const viewKey of ["memes", "derivatives", "realistic3d", "comics", "videos"]) {
      (data[viewKey] || []).forEach((item) => {
        const charNames = getMediaCharacterIds(item)
          .map((id) => state.charMap.get(id))
          .filter(Boolean)
          .flatMap((c) => [c.id, c.name, c.model, ...(c.aliases || [])]);
        const pageCaptions = (item.pages || []).flatMap(p => [p.caption, p.creator]);
        const normalizedCat = viewKey === "realistic3d"
          ? "真人写实定妆"
          : getItemCategory(viewKey, item);
        item._searchIndex = [
          item.id || "",
          item.bvid || "",
          item.publishedAt || "",
          item.title || "",
          item.styleType || "",
          item.tag || "",
          item.medium || "",
          normalizedCat,
          item.creator || "",
          item.caption || "",
          item.summary || "",
          ...charNames,
          ...(item.imageLabels || []),
          ...pageCaptions
        ].map(normalizeTerm).join(" ");
      });
    }

    for (const key of ["couples", "memes", "derivatives", "realistic3d", "comics", "videos"]) {
      for (const work of data[key] || []) {
        const terms = [
          work.title,
          work.creator,
          ...(work.imageLabels || []),
          ...(work.pages || []).map(p => p.creator)
        ].map(normalizeTerm).join(" ");
        for (const id of getMediaCharacterIds(work)) {
          const character = state.charMap.get(id);
          if (character) character._searchIndex += " " + terms;
        }
      }
    }
  }

  function matchesSearch(item, words) {
    return words.every(word => (item._searchIndex || "").includes(word));
  }

  function icon(name) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", "icon");
    svg.setAttribute("aria-hidden", "true");
    const use = document.createElementNS(svg.namespaceURI, "use");
    use.setAttribute("href", "#i-" + name);
    svg.append(use);
    return svg;
  }

  // ---- Theme & preferences ----

  function setTheme(mode) {
    const isDark = mode === "dark";
    if (isDark) document.documentElement.dataset.theme = "dark";
    else delete document.documentElement.dataset.theme;
    if (els.themeColorMeta) {
      els.themeColorMeta.setAttribute("content", isDark ? "#0b101b" : "#f7f8fb");
    }
    if (els.themeToggleBtn) {
      els.themeToggleBtn.setAttribute("aria-pressed", String(isDark));
      const label = isDark ? "切换浅色模式" : "切换深色模式";
      els.themeToggleBtn.setAttribute("aria-label", label);
      els.themeToggleBtn.title = label;
    }
    if (els.themeToggleIcon) {
      els.themeToggleIcon.setAttribute("href", isDark ? "#i-sun" : "#i-moon");
    }
  }

  function restoreEarlyTheme() {
    try {
      setTheme(localStorage.getItem(THEME_KEY) === "dark" ? "dark" : "light");
    } catch {
      setTheme("light");
    }
  }

  function setGalleryMode(mode) {
    const resolved = ["standard", "compact", "lineage"].includes(mode) ? mode : "standard";
    state.galleryMode = resolved;
    for (const button of els.densitySwitch.children) {
      button.setAttribute("aria-pressed", String(button.dataset.density === resolved));
    }
  }

  function setMemeLayout(mode) {
    const resolved = mode === "wall" ? "wall" : "cards";
    state.memeLayout = resolved;
    if (els.memeLayoutSwitch) {
      for (const button of els.memeLayoutSwitch.children) {
        button.setAttribute("aria-pressed", String(button.dataset.memelayout === resolved));
      }
    }
  }

  function restorePreferences() {
    try {
      const savedDensity = localStorage.getItem(DENSITY_KEY);
      if (savedDensity === "compact" || savedDensity === "standard") {
        setGalleryMode(savedDensity);
      }
      const savedMemeLayout = localStorage.getItem(MEME_LAYOUT_KEY);
      if (savedMemeLayout === "wall" || savedMemeLayout === "cards") {
        setMemeLayout(savedMemeLayout);
      }
      readCharacterFavorites();
    } catch {
      /* Browsing still works without storage. */
    }
  }

  function readCharacterFavorites() {
    const ids = JSON.parse(localStorage.getItem(FAVORITES_KEY) || "[]");
    if (!Array.isArray(ids)) return;
    // The backup dialog keeps a reference to this set.
    state.favorites.clear();
    for (const id of ids) if (state.charMap.has(id)) state.favorites.add(id);
  }

  function syncFavoriteButton(button, character) {
    const saved = state.favorites.has(character.id);
    button.setAttribute("aria-pressed", String(saved));
    button.setAttribute("aria-label", "收藏 " + character.name);
    button.title = saved ? "取消收藏" : "收藏角色";
  }

  function toggleFavorite(character) {
    const saved = state.favorites.has(character.id);
    if (saved) state.favorites.delete(character.id);
    else state.favorites.add(character.id);
    try {
      localStorage.setItem(FAVORITES_KEY, JSON.stringify([...state.favorites]));
    } catch {
      showToast("浏览器存储不可用，收藏仅在本页有效");
    }
    if (state.activeChar === character) syncFavoriteButton(els.modalFavorite, character);
    document.querySelectorAll(`[data-favorite-char="${character.id}"]`).forEach(btn => syncFavoriteButton(btn, character));
    if (state.view === "gallery" && state.favoritesOnly) {
      render(false);
    }
  }

  function selectTab(button, active) {
    button.classList.toggle("is-active", active);
    button.setAttribute("aria-selected", String(active));
    button.tabIndex = active ? 0 : -1;
  }

  function isViewAvailable(viewName) {
    if (!VALID_VIEWS.has(viewName)) return false;
    if (["hub", "gallery", "artworks", "artists", "character"].includes(viewName)) return true;
    if (viewName === "derivatives") {
      return state.combinedDerivatives.length > 0;
    }
    const list = state.data && state.data[viewName];
    return Array.isArray(list) && list.length > 0;
  }

  function updateAvailableViewTabs() {
    for (const viewKey of ["couples", "videos", "memes", "comics", "derivatives"]) {
      const btn = document.querySelector(`[data-view="${viewKey}"]`);
      if (btn) btn.hidden = !isViewAvailable(viewKey);
    }
  }

  // ---- URL synchronization ----

  let lastRoute = "";
  function syncUrlState(replace = false) {
    if (state.suppressUrlSync || !state.data) return;
    const url = new URL(location.href);
    for (const key of [
      "view", "tab", "hub", "origin", "char", "comic", "cp", "video", "page",
      "q", "category", "lineage", "mediaChar", "mediaStyle", "mediaOrigin",
      "sort", "variant", "zoom", "bg", "media", "work", "saved", "wsaved", "art", "wart",
      "kind", "artist", "tags", "wtags", "review", "wreview", "form", "glayout", "cols",
      "pure", "gchar", "gartist", "cutout", "shuffle", "sub", "tchar", "curation",
      "cfilter", "cartist", "preview", "previewBg"
    ]) {
      url.searchParams.delete(key);
    }
    const params = new URLSearchParams();
    if (state.view === "gallery" && state.galleryMode === "lineage") {
      params.set("tab", "lineage");
    } else if (state.view !== "hub" || (state.query.trim() &&
        (state.activeChar || state.activeVideoId || state.lightboxComicId || state.lightboxSource === "couple"))) {
      params.set("tab", state.view);
    }
    if (state.view === "hub" && state.hubSection !== "overview") {
      params.set("hub", state.hubSection);
      if (state.hubSection === "curations" && homeCurations?.state.activeCurationId) {
        params.set("curation", homeCurations.state.activeCurationId);
      }
    }
    if (state.activeChar) {
      params.set("char", state.activeChar.id);
      writeVariantParams(params);
    }
    if (state.activeVideoId) params.set("video", state.activeVideoId);
    if (state.lightboxComicId) params.set("comic", state.lightboxComicId);
    if (state.lightboxSource === "modal") params.set("zoom", "1");
    if (state.lightboxSource === "artworks" && (state.view === "artworks" || (state.view === "hub" && state.query.trim()))) {
      const current = state.lightboxItems[state.lightboxIndex];
      if (current?.workId) {
        // A related artwork may sit above a character's own work and background.
        params.set("preview", current.workId);
        if (current.variant?.cutoutFile && !current.useCutout) params.set("previewBg", "original");
      }
    }
    if (state.lightboxSource === "couple") params.set("cp", state.activeCoupleId);
    if (state.lightboxComicId || state.lightboxSource === "couple") params.set("page", state.lightboxIndex + 1);
    if (["memes", "derivatives", "realistic3d"].includes(state.lightboxSource)) {
      const current = state.lightboxItems[state.lightboxIndex];
      if (current?.workId) {
        params.set("media", current.sourceSection || state.lightboxSource);
        params.set("work", current.workId);
        if (current.album || current.albumPage > 0) {
          params.set("page", (current.albumPage ?? state.lightboxIndex) + 1);
        }
      }
    }
    if (state.query) params.set("q", state.query);
    if (state.view === "gallery") {
      if (state.origin !== "all") params.set("origin", state.origin);
      if (state.category !== "all") params.set("category", state.category);
      if (state.lineage !== "all") params.set("lineage", state.lineage);
      if (state.galleryArt !== "all") params.set("art", state.galleryArt);
      if (TAX) {
        const tagStr = TAX.serializeTagFilters(state.tagFilters);
        if (tagStr) params.set("tags", tagStr);
      }
      if (state.onlyNeedsReview) params.set("review", "1");
      if (state.favoritesOnly) params.set("saved", "1");
    }
    if (state.view === "artworks" && artworkGallery) {
      artworkGallery.writeUrlParams(params);
    }
    if (state.view === "character" && characterPage?.getActiveCharacter()) {
      const ch = characterPage.getActiveCharacter();
      params.set("tab", "character");
      params.set("char", ch.id);
      const activeWid = characterPage.getActiveWorkId?.() || characterPage.state.activeWorkId;
      const leadWid = ch.lead?.workId;
      if (activeWid && activeWid !== leadWid) {
        params.set("work", activeWid);
      } else if (!activeWid && characterPage.state.variantIndex >= 0 && characterPage.state.variantIndex !== ch.leadIndex) {
        params.set("variant", String(characterPage.state.variantIndex + 1));
      }
      if (characterPage.state.bgMode === "original") params.set("bg", "original");
      if (characterPage.state.formNodeId) params.set("form", characterPage.state.formNodeId);
      if (characterPage.state.galleryFilter && characterPage.state.galleryFilter !== "all") {
        params.set("cfilter", characterPage.state.galleryFilter);
      }
      if (characterPage.state.artistFilter && characterPage.state.artistFilter !== "all") {
        params.set("cartist", characterPage.state.artistFilter);
      }
    }
    if (state.view === "artists" && artistTimeline) {
      if (artistTimeline.state.subView === "timeline") {
        params.set("sub", "timeline");
        if (artistTimeline.state.timelineCharId) params.set("tchar", artistTimeline.state.timelineCharId);
      } else if (artistTimeline.state.activeArtist) {
        params.set("artist", artistTimeline.state.activeArtist);
      }
    }
    if (["couples", "videos", "memes", "comics", "derivatives"].includes(state.view)) {
      if (state.mediaChar !== "all") params.set("mediaChar", state.mediaChar);
      if (state.mediaStyle !== "all") params.set("mediaStyle", state.mediaStyle);
      if (state.mediaOrigin !== "all") params.set("mediaOrigin", state.mediaOrigin);
      if (state.view === "videos" && state.mediaSort !== "latest") params.set("sort", state.mediaSort);
    }
    url.hash = params.toString();
    if (location.href !== url.href) {
      try {
        if (!replace) history.replaceState({ ...history.state, scroll: window.scrollY }, "", location.href);
        const entry = { scroll: window.scrollY };
        if (params.has("preview")) entry.readerFrom = replace ? history.state?.readerFrom : location.href;
        history[replace ? "replaceState" : "pushState"](entry, "", url);
      } catch {
        // Some local file viewers disallow history changes.
      }
    }
    lastRoute = location.href;
  }

  function highlightAndScrollCard(targetEl) {
    if (!targetEl) return;
    targetEl.scrollIntoView({ block: "center" });
    targetEl.querySelector("img[tabindex]")?.focus({ preventScroll: true });
    targetEl.classList.add("is-highlighted");
    setTimeout(() => targetEl.classList.remove("is-highlighted"), 2400);
  }

  // ---- View switching & filtering ----

  function switchView(nextView, opts = {}) {
    let targetView = nextView;
    let extraStyle = opts.mediaStyle;

    // Preserve compatibility with legacy routes (#tab=lineage, #tab=realistic3d).
    if (targetView === "lineage") {
      targetView = "gallery";
      setGalleryMode("lineage");
    } else if (targetView === "realistic3d") {
      targetView = "derivatives";
      extraStyle = extraStyle || "真人写实定妆";
    } else if (targetView === "gallery" && opts.galleryMode) {
      setGalleryMode(opts.galleryMode);
    } else if (targetView === "gallery" && state.galleryMode === "lineage" && !opts.keepLineage) {
      setGalleryMode("standard");
    }

    const resolvedView = isViewAvailable(targetView) ? targetView : "hub";
    const viewChanged = state.view !== resolvedView;
    if (viewChanged && state.view === "artworks" && artworkGallery) {
      artworkGallery.saveScrollPosition();
    }
    if (viewChanged && resolvedView === "artworks" && artworkGallery && !opts.fromSearch) {
      artworkGallery.prepareScrollRestore();
    }
    state.view = resolvedView;

    if (resolvedView === "hub" && opts.hubSection && HUB_SECTIONS.has(opts.hubSection)) {
      state.hubSection = opts.hubSection;
    }
    if (resolvedView === "gallery") {
      if (opts.origin) state.origin = opts.origin;
      if (opts.category) state.category = opts.category;
      if (opts.lineage) state.lineage = opts.lineage;
    }
    if (resolvedView !== "couples") {
      state.activeCoupleId = null;
    } else if (typeof opts.cpId === "string") {
      state.activeCoupleId = opts.cpId;
    }

    state.mediaChar = opts.mediaChar ?? (viewChanged ? "all" : state.mediaChar);
    state.mediaStyle = extraStyle ?? (viewChanged ? "all" : state.mediaStyle);
    state.mediaOrigin = opts.mediaOrigin ?? (viewChanged ? "all" : state.mediaOrigin);
    if (opts.mediaSort) state.mediaSort = opts.mediaSort;
    if (viewChanged) state.expandedGroups.clear();

    document.querySelectorAll("[data-view]").forEach((b) => {
      const isTarget = b.dataset.view === resolvedView;
      selectTab(b, isTarget);
      if (isTarget && window.innerWidth <= 920 && typeof b.scrollIntoView === "function") {
        b.scrollIntoView({ inline: "nearest", block: "nearest", behavior: "smooth" });
      }
    });
    render(false);
    syncUrlState();
  }

  async function loadData() {
    if (window.ATLAS_DATA) return window.ATLAS_DATA;
    if (location.protocol === "file:") throw new Error("缺少离线数据，请先运行同步脚本。");
    const res = await fetch("./data/characters.json");
    if (!res.ok) throw new Error("无法加载角色数据文件");
    return res.json();
  }

  function populateLineages(characters) {
    const lineages = Array.from(new Set(characters.map((c) => c.lineage)));
    lineages.forEach((lineage) => {
      const opt = document.createElement("option");
      opt.value = lineage;
      opt.textContent = lineage;
      els.lineageSelect.appendChild(opt);
    });
  }

  function renderArtFilters(buttons, select, variants, key, onChange) {
    const counts = new Map([["all", variants.length]]);
    for (const v of variants) {
      for (const id of [v.artType, artParents.get(v.artType)]) counts.set(id, (counts.get(id) || 0) + 1);
    }
    const parent = artParents.get(key) || key;
    const focused = buttons.contains(document.activeElement);
    buttons.replaceChildren();
    select.replaceChildren(new Option("全部细分", parent));
    for (const id of ["all", ...ART_GROUPS.map(g => g.id)]) {
      if (!counts.has(id) && id !== parent) continue;
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.group = id;
      button.setAttribute("aria-pressed", String(parent === id));
      const count = document.createElement("span");
      count.className = "tab-count";
      count.textContent = counts.get(id) || 0;
      button.append(artNames.get(id), count);
      button.onclick = () => onChange(id);
      buttons.append(button);
      if (focused && id === parent) button.focus({ preventScroll: true });
    }
    buttons.hidden = buttons.children.length < 3 && key === "all";
    for (const group of ART_GROUPS) {
      if (parent !== "all" && parent !== group.id) continue;
      const options = document.createElement("optgroup");
      options.label = group.name;
      for (const [id, name] of Object.entries(group.types)) {
        if (counts.has(id) || id === key) options.append(new Option(`${name} · ${counts.get(id) || 0}`, id));
      }
      if (options.children.length) select.append(options);
    }
    select.value = key;
    select.hidden = select.options.length < 3 && key === parent && buttons.hidden;
    select.onchange = () => onChange(select.value);
  }

  function matchesGalleryTags(v) {
    return !TAX || TAX.matchesTagFilters(v, state.tagFilters, state.onlyNeedsReview);
  }

  function galleryVariants(c) {
    if (state.view !== "gallery") return c.variants;
    const hasArt = state.galleryArt !== "all";
    const hasTags = TAX && (TAX.countActiveTags(state.tagFilters) > 0 || state.onlyNeedsReview);
    if (!hasArt && !hasTags) return c.variants;
    return c.variants.filter(v => (!hasArt || matchesArt(v, state.galleryArt)) && matchesGalleryTags(v));
  }

  function searchCharacters(words) {
    return window.AtlasShared.searchIndex(state.data.characters, words,
      c => [c.id, c.name, c.model, ...(c.aliases || [])]);
  }

  function getFilteredCharacters() {
    return searchCharacters(searchWords()).items.filter((c) => {
      if (state.favoritesOnly && !state.favorites.has(c.id)) return false;
      if (state.origin !== "all" && c.originGroup !== state.origin) return false;
      if (state.category !== "all" && c.category !== state.category) return false;
      if (state.lineage !== "all" && c.lineage !== state.lineage) return false;
      return true;
    });
  }

  function getSectionSourceItems(viewKey) {
    if (viewKey === "derivatives") return state.combinedDerivatives;
    return state.data[viewKey] || [];
  }

  function sortVideos(items, sortKey) {
    const list = [...items];
    if (sortKey === "views") {
      return list.sort((a, b) => (Number(b.views) || 0) - (Number(a.views) || 0));
    }
    return list.sort((a, b) => String(b.publishedAt || "").localeCompare(String(a.publishedAt || "")));
  }

  function searchMedia(viewKey, words, sort = "views") {
    let list = getSectionSourceItems(viewKey);
    if (viewKey === "videos") list = sortVideos(list, sort);
    if (viewKey === "memes") {
      list = [...list].sort((a, b) => Number(isZzpWork(b)) - Number(isZzpWork(a)));
    }
    return window.AtlasShared.searchIndex(list, words, item => [item.title, item.bvid, item.id]);
  }

  function getFilteredSectionItems(viewKey) {
    return searchMedia(viewKey, searchWords(), state.mediaSort).items.filter((item) => {
      const charIds = getMediaCharacterIds(item);
      if (state.mediaChar !== "all" && !charIds.includes(state.mediaChar)) return false;
      if (state.mediaStyle !== "all" && getItemCategory(viewKey, item) !== state.mediaStyle) return false;
      if (state.mediaOrigin === "zipzippipe" && !isZzpWork(item)) return false;
      if (state.mediaOrigin === "community" && isZzpWork(item)) return false;
      return true;
    });
  }

  function updateOriginTabCounts() {
    const chars = state.data.characters || [];
    const counts = { all: chars.length, zipzippipe: 0, fuzhu: 0, community: 0 };
    for (const c of chars) counts[c.originGroup] = (counts[c.originGroup] || 0) + 1;
    const labels = {
      all: `全部画师 ${counts.all}`,
      zipzippipe: `ZipZipPipe 原设 ${counts.zipzippipe}`,
      fuzhu: `@甶丶 设计 ${counts.fuzhu}`,
      community: `社区与开源 ${counts.community}`
    };
    for (const btn of els.originTabs.children) {
      btn.textContent = labels[btn.dataset.origin] || btn.textContent;
    }
  }

  function renderMediaFilterBar(viewKey) {
    const {
      mediaFilterBar,
      mediaCategoryTabs,
      mediaOriginSelect,
      mediaSortSelect,
      mediaCharSelect,
      mediaCharPills,
      mediaPillsStack
    } = els;
    const items = getSectionSourceItems(viewKey);

    if (mediaFilterBar.dataset.section !== viewKey) {
      mediaFilterBar.dataset.section = viewKey;
      const charCounts = new Map();
      const catCounts = new Map();
      const order = getCategoryOrder(viewKey);
      order.forEach(cat => catCounts.set(cat, 0));

      for (const item of items) {
        for (const id of getMediaCharacterIds(item)) {
          if (state.charMap.has(id)) charCounts.set(id, (charCounts.get(id) || 0) + 1);
        }
        const cat = getItemCategory(viewKey, item);
        if (cat) catCounts.set(cat, (catCounts.get(cat) || 0) + 1);
      }

      // Build category segmented control tabs.
      mediaCategoryTabs.replaceChildren();
      const makeCatTab = (value, label) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "segmented-item";
        btn.setAttribute("role", "tab");
        btn.dataset.style = value;
        btn.textContent = label;
        btn.onclick = () => {
          state.mediaStyle = value;
          state.expandedGroups.clear();
          render();
        };
        mediaCategoryTabs.appendChild(btn);
      };
      makeCatTab("all", `全部 ${items.length}`);
      for (const [cat, count] of catCounts) {
        if (count > 0) makeCatTab(cat, `${cat} ${count}`);
      }
      mediaCategoryTabs.hidden = mediaCategoryTabs.children.length <= 2;

      // Origin filter only where both ZipZipPipe and community have meaningful counts.
      const zzpCount = items.filter(isZzpWork).length;
      const showOrigin = (viewKey === "memes" || viewKey === "couples") && zzpCount > 0 && zzpCount < items.length;
      mediaOriginSelect.hidden = !showOrigin;
      if (showOrigin) {
        mediaOriginSelect.replaceChildren(
          new Option("全部来源", "all"),
          new Option(`仅看 ZipZipPipe（${zzpCount}）`, "zipzippipe"),
          new Option(`社区与同人（${items.length - zzpCount}）`, "community")
        );
      }

      // Sort dropdown for videos.
      mediaSortSelect.hidden = viewKey !== "videos";
      if (els.memeLayoutSwitch) els.memeLayoutSwitch.hidden = viewKey !== "memes";

      // Character dropdown & quick pills.
      const name = id => state.charMap.get(id).name;
      const chars = [...charCounts].sort(([a, n], [b, m]) => m - n || name(a).localeCompare(name(b), "zh-CN"));
      mediaCharSelect.hidden = !chars.length;
      mediaCharSelect.replaceChildren(new Option("全部关联角色", "all"));
      for (const [id, count] of chars) mediaCharSelect.add(new Option(`${name(id)}（${count}）`, id));

      mediaCharPills.replaceChildren();
      mediaPillsStack.hidden = chars.length === 0;
      for (const [id, count] of chars.slice(0, 8)) {
        const pill = document.createElement("button");
        pill.type = "button";
        pill.className = "media-pill";
        pill.dataset.id = id;
        pill.textContent = `${name(id)} · ${count}`;
        pill.onclick = () => {
          state.mediaChar = state.mediaChar === id ? "all" : id;
          render();
        };
        mediaCharPills.append(pill);
      }
    }

    for (const btn of mediaCategoryTabs.children) {
      selectTab(btn, btn.dataset.style === state.mediaStyle);
    }
    mediaCharSelect.value = state.mediaChar;
    if (mediaCharSelect.selectedIndex < 0) state.mediaChar = mediaCharSelect.value = "all";
    mediaOriginSelect.value = state.mediaOrigin;
    if (mediaOriginSelect.selectedIndex < 0) state.mediaOrigin = mediaOriginSelect.value = "all";
    mediaSortSelect.value = state.mediaSort;
    for (const button of mediaCharPills.children) {
      const selected = state.mediaChar === button.dataset.id;
      button.classList.toggle("is-active", selected);
      button.setAttribute("aria-pressed", String(selected));
    }
  }

  function updateSummary(filteredCount, extraDetail = "") {
    const view = state.view;
    let active = state.query.trim() !== "";
    let summaryText = "";

    if (view === "hub") {
      if (state.query.trim()) {
        summaryText = filteredCount ? `${filteredCount} 个分区有结果` : "没有匹配结果";
      } else {
        const zzpChars = state.data.characters.filter(c => c.originGroup === "zipzippipe").length;
        const zzpVideos = (state.data.videos || []).filter(isZzpWork).length;
        const zzpMemes = (state.data.memes || []).filter(isZzpWork).length;
        summaryText = `${zzpChars} 位原设角色`;
        extraDetail = ` · ${state.zzpMilestones.length} 张里程碑贺图 · ${zzpVideos} 部视频 · ${zzpMemes} 组原画表情`;
      }
    } else if (view === "gallery") {
      const total = state.data.characters.length;
      const shown = filteredCount === total ? total : `${filteredCount} / ${total}`;
      summaryText = `${shown} 组角色`;
      const hasTags = TAX && (TAX.countActiveTags(state.tagFilters) > 0 || state.onlyNeedsReview);
      active ||= state.origin !== "all" || state.category !== "all" || state.lineage !== "all" || state.galleryArt !== "all" || state.favoritesOnly || Boolean(hasTags);
    } else if (view === "artworks") {
      const total = artworkGallery ? artworkGallery.state.catalog.length : 0;
      const shown = filteredCount === total ? total : `${filteredCount} / ${total}`;
      summaryText = `${shown} 张立绘作品`;
      active ||= Boolean(artworkGallery && artworkGallery.hasActiveFilters());
    } else if (view === "artists") {
      summaryText = `${filteredCount}`;
    } else if (view === "character") {
      summaryText = "";
    } else {
      const meta = VIEW_META[view];
      const total = getSectionSourceItems(view).length;
      const shown = filteredCount === total ? total : `${filteredCount} / ${total}`;
      summaryText = `${shown} ${meta.summaryUnit}`;
      active ||= state.mediaChar !== "all" || state.mediaStyle !== "all" || state.mediaOrigin !== "all";
    }

    const detail = document.createElement("span");
    detail.className = "summary-detail";
    detail.textContent = extraDetail;
    els.resultsSummary.replaceChildren(summaryText, detail);
    els.resetFilters.hidden = !active;
  }

  // ---- Shared card builders ----

  function createSectionShell(title, countText, subtitle, actionCfg = null) {
    const section = document.createElement("section");
    section.className = "atlas-section";

    const header = document.createElement("div");
    header.className = "atlas-section-head";

    const titleWrap = document.createElement("div");
    titleWrap.className = "atlas-section-title-group";
    const h2 = document.createElement("h2");
    h2.textContent = title;
    titleWrap.appendChild(h2);
    if (countText) {
      const count = document.createElement("span");
      count.className = "atlas-section-count";
      count.textContent = countText;
      titleWrap.appendChild(count);
    }
    if (subtitle) {
      const p = document.createElement("p");
      p.className = "atlas-section-desc";
      p.textContent = subtitle;
      titleWrap.appendChild(p);
    }
    header.appendChild(titleWrap);

    if (actionCfg) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "section-link-btn";
      btn.append(document.createTextNode(actionCfg.label), icon("arrow-right"));
      btn.addEventListener("click", actionCfg.onClick);
      header.appendChild(btn);
    }

    section.appendChild(header);
    return section;
  }

  function createCharacterCard(c, index = 99) {
    const variants = galleryVariants(c);
    const filtered = variants !== c.variants;
    const lead = filtered ? variants[0] : c.lead;
    const hasCutout = Boolean(lead && lead.cutoutFile);
    const card = document.createElement("article");
    card.className = "char-card";
    card.dataset.id = c.id;
    card.style.setProperty("--char-accent", c.accent || "var(--accent)");

    const open = document.createElement("button");
    open.type = "button";
    open.className = "card-open";
    open.setAttribute("aria-label", `查看 ${c.name} 角色档案`);
    open.setAttribute("aria-haspopup", "dialog");
    open.addEventListener("click", () => openModal(c, c.variants.indexOf(lead), "cutout", filtered ? state.galleryArt : "all"));

    const favorite = document.createElement("button");
    favorite.type = "button";
    favorite.className = "favorite-btn";
    favorite.dataset.favoriteChar = c.id;
    favorite.append(icon("heart"));
    syncFavoriteButton(favorite, c);
    favorite.addEventListener("click", () => toggleFavorite(c));

    const media = document.createElement("div");
    media.className = hasCutout ? "card-media is-cutout" : "card-media";
    media.classList.toggle("is-art-preview", filtered);
    const img = document.createElement("img");
    img.referrerPolicy = "no-referrer";
    img.alt = `${c.name} ${lead ? lead.label : ""}`;
    img.loading = index < 4 ? "eager" : "lazy";
    if (index < 2) img.fetchPriority = "high";
    if (lead) {
      applyImageFallback(img, lead, true, true, (stage) => {
        if (hasCutout && (stage === "file" || stage === "remoteUrl" || stage === "placeholder")) {
          media.classList.remove("is-cutout");
        }
      });
    }
    media.appendChild(img);

    const body = document.createElement("div");
    body.className = "card-body";

    const titleRow = document.createElement("div");
    titleRow.className = "card-title-row";
    const dot = document.createElement("span");
    dot.className = "swatch-dot";
    dot.style.backgroundColor = c.accent;
    const title = document.createElement("h3");
    title.textContent = c.name;
    title.className = "card-title";
    const count = document.createElement("span");
    count.className = "card-count";
    count.append(icon("stack"), artCount(variants));
    titleRow.append(dot, title, count);

    const subtitle = document.createElement("p");
    subtitle.className = "card-subtitle";
    subtitle.textContent = filtered ? lead.label : c.archetype;
    const lineage = document.createElement("span");
    lineage.textContent = " · " + c.lineage;
    if (!filtered) subtitle.append(lineage);

    const summary = document.createElement("p");
    summary.className = "card-summary";
    summary.textContent = c.summary;

    const foot = document.createElement("div");
    foot.className = "card-foot";
    const dev = document.createElement("span");
    dev.textContent = ((filtered || publicEdition) && lead?.creator) || c.creator || c.developer;
    dev.title = dev.textContent;
    foot.append(icon("artist"), dev);

    body.append(titleRow, subtitle, summary, foot);
    card.append(media, body, open, favorite);
    return card;
  }

  function buildMediaFooter(item, maxMembers = 6) {
    const charMap = state.charMap;
    const foot = document.createElement("div");
    foot.className = "couple-foot";

    const membersWrap = document.createElement("div");
    membersWrap.className = "couple-members";
    const memberIds = getMediaCharacterIds(item).filter(cid => charMap.has(cid));
    memberIds.slice(0, maxMembers).forEach((cid) => {
      const targetChar = charMap.get(cid);
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "member-jump";
      btn.textContent = targetChar.name;
      btn.setAttribute("aria-label", "查看 " + targetChar.name);
      btn.addEventListener("click", () => openModal(targetChar));
      membersWrap.appendChild(btn);
    });
    if (memberIds.length > maxMembers) {
      const more = document.createElement("span");
      more.className = "member-overflow";
      more.textContent = `+${memberIds.length - maxMembers}`;
      membersWrap.appendChild(more);
    }
    foot.appendChild(membersWrap);

    const cleanUrl = (item.sourceUrl || "").trim();
    if (cleanUrl) {
      const srcLink = document.createElement("a");
      srcLink.className = "card-source-link";
      srcLink.href = cleanUrl;
      srcLink.target = "_blank";
      srcLink.rel = "noopener noreferrer";
      srcLink.textContent = item.sourceLabel || "原帖";
      foot.appendChild(srcLink);
    } else if (isOriginalSiteCreator(item.creator)) {
      const note = document.createElement("span");
      note.className = "card-source-muted";
      note.textContent = "本站原创企划";
      foot.appendChild(note);
    }
    return foot;
  }

  function createCoupleCard(cp) {
    const card = document.createElement("article");
    card.className = "couple-card";
    card.dataset.id = cp.id;
    card.id = `couple-${cp.id}`;

    const stage = document.createElement("div");
    if (cp.displayMode === "single-scene") stage.className = "couple-stage is-scene";
    else if (cp.displayMode === "single-cutout") stage.className = "couple-stage is-single-cutout";
    else if (cp.displayMode === "trio-cutout") stage.className = "couple-stage is-trio";
    else stage.className = "couple-stage is-duo";

    const previews = cp.displayMode === "single-scene" || !cp.images.some(isBundled)
      ? cp.images.slice(0, 1)
      : cp.images;
    previews.forEach((src, idx) => {
      const thumbSrc = (cp.thumbFiles && cp.thumbFiles[idx]) || (cp.images.length === 1 ? cp.thumbFile : null);
      const img = document.createElement("img");
      img.referrerPolicy = "no-referrer";
      img.alt = `${cp.title} ${cp.subtitle} 图 ${idx + 1}`;
      img.loading = "lazy";
      img.tabIndex = 0;
      img.setAttribute("role", "button");
      img.setAttribute("aria-label", `查看作品 ${cp.title}`);
      applyPathFallback(img, src, thumbSrc);
      img.addEventListener("click", () => openCoupleLightbox(cp, idx));
      img.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          openCoupleLightbox(cp, idx);
        }
      });
      stage.appendChild(img);
    });

    if (cp.displayMode === "single-scene" && cp.images.length > 1) {
      const countLabel = document.createElement("span");
      countLabel.className = "stage-counter";
      countLabel.textContent = `${cp.images.length} 张`;
      stage.appendChild(countLabel);
    }

    const body = document.createElement("div");
    body.className = "couple-body";

    const h3 = document.createElement("h3");
    h3.className = "card-item-title";
    h3.textContent = cp.title;

    const meta = document.createElement("p");
    meta.className = "card-item-meta";
    const metaParts = [cp.subtitle, cp.creator].filter(Boolean);
    meta.textContent = metaParts.join(" · ");

    const desc = document.createElement("p");
    desc.className = "couple-desc";
    desc.textContent = cp.description || "";
    desc.hidden = !desc.textContent;

    body.append(h3, meta, desc, buildMediaFooter(cp));
    card.append(stage, body);
    return card;
  }

  function createMilestoneCard(item, allMilestones, index) {
    const card = document.createElement("article");
    card.className = "milestone-card";

    const stage = document.createElement("div");
    stage.className = "milestone-stage";
    const img = document.createElement("img");
    img.alt = item.title;
    img.loading = "lazy";
    img.tabIndex = 0;
    img.setAttribute("role", "button");
    img.setAttribute("aria-label", `查看大图：${item.title}`);
    applyPathFallback(img, item.file, item.thumbFile);

    const openAll = () => {
      const lbItems = allMilestones.map((m, i) => ({
        src: m.file,
        creator: m.creator,
        sourceUrl: m.sourceUrl,
        alt: m.title,
        caption: `${m.title} · ${m.creator}（${i + 1} / ${allMilestones.length}）`,
        isCutout: false
      }));
      openLightboxWithItems(lbItems, index, "milestone");
    };
    img.addEventListener("click", openAll);
    img.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        openAll();
      }
    });
    stage.appendChild(img);

    const body = document.createElement("div");
    body.className = "milestone-body";
    if (item.nodeLabel) {
      const node = document.createElement("span");
      node.className = "milestone-node";
      node.textContent = item.nodeLabel;
      body.appendChild(node);
    }
    const h3 = document.createElement("h3");
    h3.className = "card-item-title";
    h3.textContent = item.title;

    body.append(h3, buildMediaFooter(item, 5));
    card.append(stage, body);
    return card;
  }

  function openRandomCharacter() {
    const pool = (state.data?.characters || []).filter(c => isBundled(c.lead?.file));
    if (!pool.length) return;
    const candidates = pool.length > 1 ? pool.filter(c => c.id !== state.lastRandomCharId) : pool;
    const picked = candidates[Math.floor(Math.random() * candidates.length)];
    if (!picked) return;
    state.lastRandomCharId = picked.id;
    openModal(picked);
  }

  function createCastShowcase(zzpChars, zzpVideos, milestones, setHubTab) {
    const featuredIds = ["kimi", "claude", "deepseek", "gpt", "gemini"];
    const cast = featuredIds.map(id => state.charMap.get(id)).filter(c => c && c.lead?.cutoutFile);
    if (cast.length < 3) return null;

    const showcase = document.createElement("section");
    showcase.className = "cast-showcase";
    showcase.setAttribute("aria-label", "ZipZipPipe 代表角色原设阵容");

    const copyCol = document.createElement("div");
    copyCol.className = "cast-showcase-copy";

    const heading = document.createElement("h2");
    heading.className = "cast-showcase-title";
    heading.textContent = "从蓝色大肥鱼到全站 AI 娘宇宙";

    const desc = document.createElement("p");
    desc.className = "cast-showcase-desc";
    desc.textContent = "点击任意悬浮立绘直达角色设定档案，浏览全站 AI 娘角色与衍生宇宙。";

    const actionRow = document.createElement("div");
    actionRow.className = "cast-showcase-actions";
    const primaryBtn = document.createElement("button");
    primaryBtn.type = "button";
    primaryBtn.className = "primary-action-btn";
    primaryBtn.textContent = `探索 ${zzpChars.length} 位原设角色`;
    primaryBtn.addEventListener("click", () => setHubTab("characters"));

    const randomBtn = document.createElement("button");
    randomBtn.type = "button";
    randomBtn.className = "section-link-btn";
    randomBtn.append(icon("shuffle"), document.createTextNode("随机漫游一位"));
    randomBtn.addEventListener("click", openRandomCharacter);
    actionRow.append(primaryBtn, randomBtn);

    copyCol.append(heading, desc, actionRow);

    const stage = document.createElement("div");
    stage.className = "cast-stage";
    cast.forEach((c, idx) => {
      const isCenter = c.id === "deepseek" || idx === Math.floor(cast.length / 2);
      const figure = document.createElement("button");
      figure.type = "button";
      figure.className = isCenter ? "cast-figure is-center" : "cast-figure";
      figure.style.setProperty("--char-accent", c.accent || "var(--accent)");
      figure.setAttribute("aria-label", `查看 ${c.name} 原设档案`);

      const img = document.createElement("img");
      img.alt = c.name;
      img.loading = "eager";
      if (isCenter) img.fetchPriority = "high";
      applyImageFallback(img, c.lead, true, true);

      const label = document.createElement("span");
      label.className = "cast-figure-name";
      label.textContent = c.name;

      figure.append(img, label);
      figure.addEventListener("click", () => openModal(c));
      stage.appendChild(figure);
    });

    showcase.append(copyCol, stage);
    return showcase;
  }

  function createMemeCard(item, visibleList) {
    const card = document.createElement("article");
    card.className = "media-card meme-card";
    card.dataset.id = item.id;
    card.id = `media-memes-${item.id}`;

    const itemImages = Array.isArray(item.images) && item.images.length ? item.images : null;
    const coverObj = itemImages
      ? {
          file: itemImages[0],
          thumbFile: (Array.isArray(item.thumbFiles) && item.thumbFiles[0]) || item.thumbFile,
          cutoutFile: item.cutoutFile,
          remoteUrl: item.remoteUrl
        }
      : item;

    const stage = document.createElement("div");
    stage.className = item.cutoutFile ? "media-stage meme-stage is-cutout" : "media-stage meme-stage";
    const img = document.createElement("img");
    img.alt = item.title;
    img.loading = "lazy";
    img.tabIndex = 0;
    img.setAttribute("role", "button");
    img.setAttribute("aria-label", `查看表情包 ${item.title}`);
    applyImageFallback(img, coverObj, true, true);

    const triggerOpen = () => {
      if (itemImages?.length > 1) openItemImagesLightbox(item, "memes", 0);
      else {
        const list = visibleList && visibleList.includes(item) ? visibleList : getFilteredSectionItems("memes");
        openMediaLightbox(list, Math.max(0, list.indexOf(item)), "memes");
      }
    };
    img.addEventListener("click", triggerOpen);
    img.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        triggerOpen();
      }
    });
    stage.appendChild(img);

    if (itemImages && itemImages.length > 1) {
      const countLabel = document.createElement("span");
      countLabel.className = "stage-counter";
      countLabel.textContent = `${itemImages.length} 张`;
      stage.appendChild(countLabel);
    }

    const body = document.createElement("div");
    body.className = "meme-body";

    const h3 = document.createElement("h3");
    h3.className = "meme-title";
    h3.textContent = item.title;

    const meta = document.createElement("p");
    meta.className = "meme-meta";
    meta.textContent = item.creator || "社区表情包";

    body.append(h3, meta, buildMediaFooter(item, 3));
    card.append(stage, body);
    return card;
  }

  function createDerivativeCard(item, visibleList) {
    const sourceSection = item._sourceSection || "derivatives";
    const isPortrait3d = sourceSection === "realistic3d";
    const card = document.createElement("article");
    card.className = [
      "media-card",
      isPortrait3d ? "is-realistic3d" : "is-derivative",
      item.layout === "wide" ? "is-wide" : ""
    ].filter(Boolean).join(" ");
    card.dataset.id = item.id;
    card.id = `media-${sourceSection}-${item.id}`;

    const itemImages = Array.isArray(item.images) && item.images.length ? item.images : null;
    const coverObj = itemImages
      ? {
          file: itemImages[0],
          thumbFile: (Array.isArray(item.thumbFiles) && item.thumbFiles[0]) || item.thumbFile,
          cutoutFile: item.cutoutFile,
          remoteUrl: item.remoteUrl
        }
      : item;

    const stage = document.createElement("div");
    stage.className = item.cutoutFile ? "media-stage is-cutout" : "media-stage";
    const img = document.createElement("img");
    img.alt = item.title;
    img.loading = "lazy";
    img.tabIndex = 0;
    img.setAttribute("role", "button");
    img.setAttribute("aria-label", `查看作品 ${item.title}`);
    applyImageFallback(img, coverObj, true, true);

    const triggerOpen = () => {
      if (itemImages?.length > 1) {
        openItemImagesLightbox(item, sourceSection, 0);
      } else {
        const list = visibleList && visibleList.includes(item) ? visibleList : getFilteredSectionItems("derivatives");
        openMediaLightbox(list, Math.max(0, list.indexOf(item)), sourceSection);
      }
    };
    img.addEventListener("click", triggerOpen);
    img.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        triggerOpen();
      }
    });
    stage.appendChild(img);

    if (itemImages && itemImages.length > 1) {
      const countLabel = document.createElement("span");
      countLabel.className = "stage-counter";
      countLabel.textContent = isPortrait3d ? `${itemImages.length} 张定妆照` : `${itemImages.length} 张`;
      stage.appendChild(countLabel);
    }

    const body = document.createElement("div");
    body.className = "media-body";

    const h3 = document.createElement("h3");
    h3.className = "card-item-title";
    h3.textContent = item.title;

    const meta = document.createElement("p");
    meta.className = "card-item-meta";
    meta.textContent = [item.styleType || classifyDerivative(item), item.creator].filter(Boolean).join(" · ");

    const caption = document.createElement("p");
    caption.className = "media-caption";
    caption.textContent = item.caption || "";
    caption.hidden = !caption.textContent;

    body.append(h3, meta, caption, buildMediaFooter(item, 4));
    card.append(stage, body);
    return card;
  }

  function formatVideoViews(views) {
    const num = Number(views);
    if (!Number.isFinite(num) || num <= 0) return "";
    if (num >= 10000) return `${(num / 10000).toFixed(1).replace(/\.0$/, "")} 万播放`;
    return `${num} 播放`;
  }

  function formatVideoMetaLine(item) {
    const parts = [];
    if (item.creator) parts.push(item.creator);
    if (item.publishedAt) parts.push(item.publishedAt);
    const viewsText = formatVideoViews(item.views);
    if (viewsText) parts.push(viewsText);
    if (item.duration) parts.push(item.duration);
    return parts.join(" · ");
  }

  function createVideoCard(item, playlist) {
    const card = document.createElement("article");
    card.className = "media-card video-card";
    card.dataset.id = item.id;
    card.id = `media-videos-${item.id}`;

    const triggerPlay = () => {
      const list = Array.isArray(playlist) && playlist.includes(item) ? playlist : getFilteredSectionItems("videos");
      const idx = list.indexOf(item);
      openVideoModal(idx >= 0 ? list : [item], Math.max(0, idx));
    };

    const stage = document.createElement("div");
    stage.className = "video-cover-stage";
    const img = document.createElement("img");
    img.alt = `${item.title} 视频封面`;
    img.loading = "lazy";
    img.tabIndex = 0;
    img.setAttribute("role", "button");
    img.setAttribute("aria-label", `站内播放视频：${item.title}`);
    applyImageFallback(img, item, false, true);
    img.addEventListener("click", triggerPlay);
    img.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        triggerPlay();
      }
    });
    stage.appendChild(img);

    const playOverlay = document.createElement("span");
    playOverlay.className = "video-play-overlay";
    playOverlay.setAttribute("aria-hidden", "true");
    playOverlay.appendChild(icon("play"));
    stage.appendChild(playOverlay);

    if (item.duration) {
      const durBadge = document.createElement("span");
      durBadge.className = "stage-counter video-duration-badge";
      durBadge.textContent = item.duration;
      stage.appendChild(durBadge);
    }

    const body = document.createElement("div");
    body.className = "media-body";

    const titleBtn = document.createElement("button");
    titleBtn.type = "button";
    titleBtn.className = "video-title-trigger";
    titleBtn.textContent = item.title;
    titleBtn.addEventListener("click", triggerPlay);

    const meta = document.createElement("p");
    meta.className = "card-item-meta";
    const metaParts = [item.creator, item.publishedAt, formatVideoViews(item.views)].filter(Boolean);
    meta.textContent = metaParts.join(" · ");

    const caption = document.createElement("p");
    caption.className = "media-caption";
    caption.textContent = item.caption || "";
    caption.hidden = !caption.textContent;

    body.append(titleBtn, meta, caption, buildMediaFooter(item, 4));
    card.append(stage, body);
    return card;
  }

  function createVideoSpotlight(videos, showViewAll = false, initialMode = null) {
    if (!videos.length) return null;
    if (initialMode) state.videoSpotlightMode = initialMode;
    const latestSorted = sortVideos(videos, "latest");
    const popularSorted = sortVideos(videos, "views");

    const wrap = document.createElement("section");
    wrap.className = "video-spotlight";

    function paintSpotlight() {
      wrap.replaceChildren();
      const mode = state.videoSpotlightMode;
      const playList = mode === "popular" ? popularSorted : latestSorted;
      const featured = playList[0];
      const queue = playList.filter(v => v.id !== featured.id).slice(0, 4);

      const topBar = document.createElement("div");
      topBar.className = "atlas-section-head";
      const titleGroup = document.createElement("div");
      titleGroup.className = "atlas-section-title-group";
      const h2 = document.createElement("h2");
      h2.textContent = "精选剧场放映";
      const count = document.createElement("span");
      count.className = "atlas-section-count";
      count.textContent = `${videos.length} 部可站内播放`;
      titleGroup.append(h2, count);

      const controls = document.createElement("div");
      controls.className = "spotlight-controls";
      const modeSwitch = document.createElement("div");
      modeSwitch.className = "segmented segmented-compact";
      modeSwitch.setAttribute("role", "tablist");
      modeSwitch.setAttribute("aria-label", "焦点视频切换");
      [["popular", "最高播放"], ["latest", "最新上线"]].forEach(([key, label]) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "segmented-item";
        b.setAttribute("role", "tab");
        selectTab(b, mode === key);
        b.textContent = label;
        b.onclick = () => {
          if (state.videoSpotlightMode === key) return;
          state.videoSpotlightMode = key;
          paintSpotlight();
        };
        modeSwitch.appendChild(b);
      });
      controls.appendChild(modeSwitch);

      if (showViewAll) {
        const goAll = document.createElement("button");
        goAll.type = "button";
        goAll.className = "section-link-btn";
        goAll.append(document.createTextNode("全部视频"), icon("arrow-right"));
        goAll.onclick = () => switchView("videos");
        controls.appendChild(goAll);
      }

      topBar.append(titleGroup, controls);
      wrap.appendChild(topBar);

      const grid = document.createElement("div");
      grid.className = "spotlight-grid";

      const hero = document.createElement("article");
      hero.className = "spotlight-featured";
      const playFeatured = () => openVideoModal(playList, 0);

      const heroStage = document.createElement("div");
      heroStage.className = "video-cover-stage spotlight-stage";
      const heroImg = document.createElement("img");
      heroImg.alt = `${featured.title} 封面`;
      heroImg.loading = "eager";
      heroImg.tabIndex = 0;
      heroImg.setAttribute("role", "button");
      heroImg.setAttribute("aria-label", `站内播放：${featured.title}`);
      applyImageFallback(heroImg, featured, false, false);
      heroImg.addEventListener("click", playFeatured);
      heroImg.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          playFeatured();
        }
      });
      heroStage.appendChild(heroImg);

      const playOverlay = document.createElement("span");
      playOverlay.className = "video-play-overlay is-large";
      playOverlay.setAttribute("aria-hidden", "true");
      playOverlay.appendChild(icon("play"));
      heroStage.appendChild(playOverlay);

      if (featured.duration) {
        const dur = document.createElement("span");
        dur.className = "stage-counter video-duration-badge";
        dur.textContent = featured.duration;
        heroStage.appendChild(dur);
      }

      const heroBody = document.createElement("div");
      heroBody.className = "spotlight-body";
      const heroMeta = document.createElement("p");
      heroMeta.className = "card-item-meta";
      heroMeta.textContent = [featured.styleType, featured.creator, featured.publishedAt, formatVideoViews(featured.views)].filter(Boolean).join(" · ");

      const heroTitle = document.createElement("h3");
      heroTitle.className = "spotlight-title";
      heroTitle.textContent = featured.title;

      const heroCaption = document.createElement("p");
      heroCaption.className = "spotlight-caption";
      heroCaption.textContent = featured.caption || "";

      const heroActions = document.createElement("div");
      heroActions.className = "spotlight-actions";
      const playBtn = document.createElement("button");
      playBtn.type = "button";
      playBtn.className = "primary-action-btn";
      playBtn.append(icon("play"), document.createTextNode(" 立即站内播放"));
      playBtn.addEventListener("click", playFeatured);
      heroActions.appendChild(playBtn);

      heroBody.append(heroMeta, heroTitle, heroCaption, heroActions, buildMediaFooter(featured, 6));
      hero.append(heroStage, heroBody);

      const queueWrap = document.createElement("div");
      queueWrap.className = "spotlight-queue";
      queue.forEach((v) => {
        const row = document.createElement("button");
        row.type = "button";
        row.className = "spotlight-queue-item";
        const thumbWrap = document.createElement("div");
        thumbWrap.className = "spotlight-queue-thumb";
        const qImg = document.createElement("img");
        qImg.alt = "";
        qImg.loading = "lazy";
        applyImageFallback(qImg, v, false, true);
        thumbWrap.appendChild(qImg);
        if (v.duration) {
          const d = document.createElement("span");
          d.className = "queue-dur";
          d.textContent = v.duration;
          thumbWrap.appendChild(d);
        }

        const info = document.createElement("div");
        info.className = "spotlight-queue-info";
        const t = document.createElement("span");
        t.className = "spotlight-queue-title";
        t.textContent = v.title;
        const m = document.createElement("span");
        m.className = "spotlight-queue-meta";
        m.textContent = [v.creator, formatVideoViews(v.views) || v.publishedAt].filter(Boolean).join(" · ");
        info.append(t, m);

        row.append(thumbWrap, info);
        row.addEventListener("click", () => {
          const idx = playList.indexOf(v);
          openVideoModal(playList, Math.max(0, idx));
        });
        queueWrap.appendChild(row);
      });

      grid.append(hero, queueWrap);
      wrap.appendChild(grid);
    }

    paintSpotlight();
    return wrap;
  }

  function createComicCard(comic) {
    const pages = comic.pages || [];
    const coverSrc = comic.cover || (pages[0] && pages[0].file) || "";
    const coverThumb = comic.coverThumb || (pages[0] && pages[0].thumbFile) || null;
    const totalPages = pages.length || 1;
    const savedIdx = getSavedComicPage(comic.id, totalPages);

    const card = document.createElement("article");
    card.className = "comic-card";
    card.dataset.id = comic.id;
    card.id = `media-comics-${comic.id}`;
    card.dataset.totalPages = String(totalPages);

    const stage = document.createElement("div");
    stage.className = "comic-cover-stage";
    const img = document.createElement("img");
    img.referrerPolicy = "no-referrer";
    img.alt = `${comic.title} 封面`;
    img.loading = "lazy";
    img.tabIndex = 0;
    img.setAttribute("role", "button");
    img.setAttribute(
      "aria-label",
      savedIdx > 0 ? `继续浏览 ${comic.title}（第 ${savedIdx + 1} 页）` : `从第 1 页浏览 ${comic.title}`
    );
    applyPathFallback(img, coverSrc, coverThumb);
    img.addEventListener("click", () => openComicLightbox(comic));
    img.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        openComicLightbox(comic);
      }
    });
    stage.appendChild(img);

    const pageBadge = document.createElement("span");
    pageBadge.className = "stage-counter";
    pageBadge.textContent = `共 ${totalPages} 页`;
    stage.appendChild(pageBadge);

    const body = document.createElement("div");
    body.className = "media-body";

    const h3 = document.createElement("h3");
    h3.className = "card-item-title";
    h3.textContent = comic.title;

    const meta = document.createElement("p");
    meta.className = "card-item-meta";
    meta.textContent = [comic.creator || "社区同人漫画", comic.tag].filter(Boolean).join(" · ");

    const summary = document.createElement("p");
    summary.className = "media-caption";
    summary.textContent = comic.summary || (publicEdition ? "按页码查看作品出处与署名，本版未附漫画图像。" : "");

    const actionsRow = document.createElement("div");
    actionsRow.className = "media-actions-row";
    const readBtn = document.createElement("button");
    readBtn.type = "button";
    readBtn.className = "comic-read-btn";
    readBtn.dataset.comicReadBtn = comic.id;
    readBtn.textContent = savedIdx > 0
      ? `继续阅读（第 ${savedIdx + 1} / ${totalPages} 页）`
      : `${publicEdition ? "查看页码与出处" : "开始阅读"}（${totalPages} 页）`;
    readBtn.addEventListener("click", () => openComicLightbox(comic));
    actionsRow.appendChild(readBtn);

    const restartCardBtn = document.createElement("button");
    restartCardBtn.type = "button";
    restartCardBtn.className = "comic-restart-btn";
    restartCardBtn.dataset.comicRestartBtn = comic.id;
    restartCardBtn.textContent = "回到第 1 页";
    restartCardBtn.hidden = savedIdx <= 0;
    restartCardBtn.addEventListener("click", () => openComicLightbox(comic, 0));
    actionsRow.appendChild(restartCardBtn);

    const pagesStrip = document.createElement("div");
    pagesStrip.className = "comic-pages-strip";
    function pageButton(page, pIdx) {
      const pBtn = document.createElement("button");
      pBtn.type = "button";
      pBtn.className = "comic-page-btn";
      const pThumb = document.createElement("img");
      pThumb.referrerPolicy = "no-referrer";
      pThumb.alt = page.caption || `第 ${pIdx + 1} 页`;
      pThumb.loading = "lazy";
      applyPathFallback(pThumb, page.file, page.thumbFile);
      const pLabel = document.createElement("span");
      pLabel.textContent = page.episode ? page.caption : `P${pIdx + 1}`;
      pBtn.append(pThumb, pLabel);
      pBtn.addEventListener("click", () => openComicLightbox(comic, pIdx));
      return pBtn;
    }

    body.append(h3, meta, summary, actionsRow);
    if (pages.length > 1) {
      const limit = 4;
      const preview = pages.slice(0, limit).map(pageButton);
      pagesStrip.append(...preview);
      if (pages.length > limit) {
        const expand = document.createElement("button");
        expand.type = "button";
        expand.className = "comic-restart-btn";
        expand.setAttribute("aria-expanded", "false");
        expand.textContent = "全部页码";
        expand.onclick = () => {
          const open = expand.getAttribute("aria-expanded") === "false";
          expand.setAttribute("aria-expanded", String(open));
          expand.textContent = open ? "收起页码" : "全部页码";
          if (open) {
            pagesStrip.append(...pages.slice(limit).map((page, i) => pageButton(page, i + limit)));
          } else {
            pagesStrip.replaceChildren(...preview);
          }
          pagesStrip.scrollTop = 0;
        };
        actionsRow.append(expand);
      }
      body.append(pagesStrip);
    }
    body.appendChild(buildMediaFooter(comic, 5));
    card.append(stage, body);
    return card;
  }

  // ---- Render: ZipZipPipe Hub (centerpiece view) ----

  function openSearchSection(key) {
    // A jump from global search carries the query, never an old section filter.
    if (key === "gallery") resetCharacterFilters();
    if (key === "artworks") artworkGallery.resetFilters();
    if (key === "artists") artistTimeline.selectDirectory();
    switchView(key, { mediaSort: key === "videos" ? "views" : undefined, fromSearch: true });
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  function globalSearchGroups(words) {
    const media = key => searchMedia(key, words);
    return [
      { key: "gallery", label: "角色", title: "角色档案", unit: "组", limit: 4,
        grid: "gallery-grid", card: createCharacterCard, ...searchCharacters(words) },
      { key: "artworks", label: "立绘", title: "立绘作品", unit: "张", limit: 4,
        grid: "gallery-grid search-artworks", card: artworkGallery.createPreviewCard, ...artworkGallery.searchCatalog(words) },
      { key: "artists", label: "画师", title: "画师与创作者", unit: "位", limit: 3,
        ...artistTimeline.searchDirectory(words) },
      { key: "videos", label: "视频", title: "AI 娘视频", unit: "部", limit: 6,
        grid: "media-grid videos-grid", card: (v, i, list) => createVideoCard(v, list), ...media("videos") },
      { key: "couples", label: "CP 群像", title: "CP 与群像", unit: "组", limit: 4,
        grid: "couples-grid", card: createCoupleCard, ...media("couples") },
      { key: "comics", label: "漫画", title: "同人漫画", unit: "部", limit: 4,
        grid: "comics-grid", card: createComicCard, ...media("comics") },
      { key: "memes", label: "表情包", title: "表情包与梗图", unit: "组", limit: 10,
        grid: "memes-grid", card: (m, i, list) => createMemeCard(m, list), ...media("memes") },
      { key: "derivatives", label: "衍生", title: "衍生周边与真人立体", unit: "件", limit: 6,
        grid: "derivatives-grid", card: (d, i, list) => createDerivativeCard(d, list), ...media("derivatives") }
    ].filter(group => group.items.length).sort((a, b) => b.rank - a.rank);
  }

  function updateSearchNavigation() {
    if (state.view !== "hub" || !state.query.trim()) return;
    const nav = els.hubView.querySelector(".search-jumps");
    if (!nav) return;
    const top = nav.getBoundingClientRect().bottom + 48;
    let current = 0;
    els.hubView.querySelectorAll("[data-search-group] > .atlas-section-head h2").forEach((heading, index) => {
      if (heading.getBoundingClientRect().top <= top) current = index;
    });
    if (window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2) {
      current = nav.children.length - 1;
    }
    const button = nav.children[current];
    if (button.hasAttribute("aria-current")) return;
    nav.querySelector("[aria-current]")?.removeAttribute("aria-current");
    button.setAttribute("aria-current", "location");
    if (button.offsetLeft < nav.scrollLeft || button.offsetLeft + button.offsetWidth > nav.scrollLeft + nav.clientWidth) {
      nav.scrollLeft = button.offsetLeft - 12;
    }
  }

  function renderGlobalSearchResults() {
    const groups = globalSearchGroups(searchWords());
    const container = els.hubView;
    container.replaceChildren();
    container.classList.toggle("search-pair", groups.length === 2 &&
      groups.every(g => g.items.length === 1 && ["artworks", "gallery", "derivatives"].includes(g.key)));
    updateSummary(groups.length);
    els.emptyState.hidden = groups.length > 0;
    container.hidden = !groups.length;
    if (!groups.length) {
      els.emptyState.querySelector("h2").textContent = "全站未找到匹配内容";
      els.emptyState.querySelector("p").textContent = "请尝试更换角色名、画师或作品关键词，或清除搜索查看原设中心。";
      return;
    }

    const jumps = document.createElement("nav");
    jumps.className = "search-jumps";
    jumps.setAttribute("aria-label", "跳转到搜索结果分区");
    if (groups.length > 1) container.append(jumps);
    for (const { key, label, title, unit, items, limit, grid, card } of groups) {
      const section = createSectionShell(title, `${items.length} ${unit}`, "", items.length > limit ? {
        label: "查看全部" + label,
        onClick: () => openSearchSection(key)
      } : null);
      section.dataset.searchGroup = key;
      const heading = section.querySelector("h2");
      heading.tabIndex = -1;
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = label;
      const count = document.createElement("span");
      count.textContent = items.length;
      button.append(count);
      button.addEventListener("click", () => {
        heading.focus({ preventScroll: true });
        heading.scrollIntoView({ block: "start" });
      });
      jumps.append(button);

      const preview = items.slice(0, limit);
      if (key === "artists") {
        artistTimeline.renderArtistCards(section, preview, openArtistView);
      } else {
        const row = document.createElement("div");
        row.className = grid;
        preview.forEach((item, i) => row.append(card(item, i, items)));
        section.append(row);
      }
      container.append(section);
    }
    updateSearchNavigation();
  }

  function renderHub() {
    if (state.query.trim()) {
      renderGlobalSearchResults();
      return;
    }

    const container = els.hubView;
    container.classList.remove("search-pair");
    container.replaceChildren();
    container.hidden = false;
    els.emptyState.hidden = true;

    const allChars = state.data.characters || [];
    const zzpChars = allChars.filter(c => c.originGroup === "zipzippipe");
    const zzpVideos = sortVideos((state.data.videos || []).filter(isZzpWork), state.mediaSort);
    const zzpCouples = (state.data.couples || []).filter(cp => classifyCouple(cp) === "ZipZipPipe 贺图与原设");
    const zzpMemes = (state.data.memes || []).filter(isZzpWork);
    const zzpDerivs = state.combinedDerivatives.filter(isZzpWork);
    const zzpComics = (state.data.comics || []).filter(isZzpWork);
    const milestones = state.zzpMilestones;

    updateSummary(zzpChars.length);

    const setHubTab = (tab) => {
      state.hubSection = tab;
      state.expandedGroups.clear();
      render();
      window.scrollTo({ top: 0, behavior: "instant" });
    };

    if (state.hubSection === "curations" && homeCurations) {
      homeCurations.renderCurationsHubTab(container);
      return;
    }

    if (state.hubSection === "overview") {
      // 0. Floating cutout cast showcase anchoring ZipZipPipe's universe.
      const showcase = createCastShowcase(zzpChars, zzpVideos, milestones, setHubTab);
      if (showcase) container.appendChild(showcase);

      // 0b. Daily Rotating Mascot (DeepSeek / Gemini / ChatGPT) & Atlas Scale Stats + 8 Curated Pavilions.
      if (homeCurations) {
        container.appendChild(homeCurations.createMascotAndStatsRow());
        container.appendChild(homeCurations.createCurationsSection(true));
      }

      // 1. Core ZipZipPipe character cast.
      const leadOrder = ["deepseek", "gpt", "claude", "gemini", "kimi", "glm", "qwen", "grok", "minimax", "seed", "ernie", "llama"];
      const zzpOrdered = [...zzpChars].sort((a, b) => {
        const ia = leadOrder.indexOf(a.id);
        const ib = leadOrder.indexOf(b.id);
        if (ia >= 0 && ib >= 0) return ia - ib;
        if (ia >= 0) return -1;
        if (ib >= 0) return 1;
        return Number(Boolean(b.lead?.cutoutFile)) - Number(Boolean(a.lead?.cutoutFile));
      });
      const charSec = createSectionShell(
        "ZipZipPipe 核心原设角色",
        `${zzpChars.length} 位原设`,
        "以大模型核心与高频出镜角色为起点，点击任意立绘查阅多形态设定与出处。",
        { label: `全部 ${zzpChars.length} 位原设角色`, onClick: () => setHubTab("characters") }
      );
      const charGrid = document.createElement("div");
      charGrid.className = "gallery-grid";
      zzpOrdered.slice(0, 12).forEach((c, i) => charGrid.appendChild(createCharacterCard(c, i)));
      charSec.appendChild(charGrid);
      container.appendChild(charSec);

      // 1b. Featured works, random discovery, recently updated characters & latest additions.
      if (homeCurations) {
        container.appendChild(homeCurations.createDiscoveryBlocks());
      }

      // 2. Video theater spotlight (highlights newly added video section).
      if (zzpVideos.length) {
        const spotlight = createVideoSpotlight(state.data.videos || [], true, "popular");
        if (spotlight) container.appendChild(spotlight);
      }

      // 3. Milestone celebration group illustrations.
      if (milestones.length) {
        const groupSec = createSectionShell(
          "粉丝里程碑与节日贺图",
          `${milestones.length} 张群像`,
          "按 65000 粉至 1000 粉里程碑及节日节点整理，记录 AI 娘宇宙的阵容扩容。",
          { label: "查看完整贺图时间线", onClick: () => setHubTab("groups") }
        );
        const mGrid = document.createElement("div");
        mGrid.className = "milestones-grid";
        milestones.slice(0, 6).forEach((m, i) => mGrid.appendChild(createMilestoneCard(m, milestones, i)));
        groupSec.appendChild(mGrid);
        container.appendChild(groupSec);
      }

      // 4. ZipZipPipe original stickers & memes preview.
      if (zzpMemes.length) {
        const memeSec = createSectionShell(
          "ZipZipPipe 原画表情与梗图",
          `${zzpMemes.length} 组原画`,
          "源自 B 站动态与 Pixiv 投稿的 Q 版大肥鱼及全员名场面。",
          { label: "查看全部原画表情与实物", onClick: () => setHubTab("extras") }
        );
        const memeGrid = document.createElement("div");
        memeGrid.className = "memes-grid";
        zzpMemes.slice(0, 10).forEach(m => memeGrid.appendChild(createMemeCard(m, zzpMemes)));
        memeSec.appendChild(memeGrid);
        container.appendChild(memeSec);
      }

      // 5. Ecosystem directory linking to community & derivative sections cleanly.
      const fuzhuCount = allChars.filter(c => c.originGroup === "fuzhu").length;
      const communityCount = allChars.filter(c => c.originGroup === "community").length;
      const ecoSec = createSectionShell(
        "社区扩展与全站分区",
        `${allChars.length} 组角色全览`,
        "在 ZipZipPipe 原设脉络之外，按画师与媒介类型清晰延展至更多社区二创。"
      );
      const ecoList = document.createElement("div");
      ecoList.className = "directory-rows";
      const rows = [
        {
          title: "@甶丶 独立角色设计",
          meta: `${fuzhuCount} 位角色 · 奇幻/科幻双造型与完整三视图`,
          action: () => switchView("gallery", { origin: "fuzhu", category: "all", lineage: "all" })
        },
        {
          title: "社区与开源扩展角色",
          meta: `${communityCount} 位角色 · 豆包官方、larcgpt 与开源社区补充`,
          action: () => switchView("gallery", { origin: "community", category: "all", lineage: "all" })
        },
        {
          title: "CP 同框与家族对照",
          meta: `${(state.data.couples || []).length} 组 · 极光StarrySkye、Cirnumia 等双人插画与多档家族图`,
          action: () => switchView("couples")
        },
        {
          title: "同人漫画与分话连载",
          meta: `${(state.data.comics || []).length} 部 · 长篇校园群像、剧情短漫与海外四格`,
          action: () => switchView("comics")
        },
        {
          title: "衍生周边与真人写实立体",
          meta: `${state.combinedDerivatives.length} 件 · FUMO 玩偶、手办、角色空间与写实定妆`,
          action: () => switchView("derivatives")
        },
        {
          title: "角色谱系地图",
          meta: `${new Set(allChars.map(c => c.lineage)).size} 条谱系 · 纵向梳理猫娘、龙娘、鲸鱼娘与各厂矩阵`,
          action: () => switchView("lineage")
        }
      ];
      rows.forEach((item) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "directory-row";
        const info = document.createElement("div");
        const t = document.createElement("strong");
        t.textContent = item.title;
        const m = document.createElement("span");
        m.textContent = item.meta;
        info.append(t, m);
        btn.append(info, icon("arrow-right"));
        btn.addEventListener("click", item.action);
        ecoList.appendChild(btn);
      });
      ecoSec.appendChild(ecoList);
      container.appendChild(ecoSec);
      return;
    }

    if (state.hubSection === "characters") {
      ["core-llm", "multimodal", "dev-tools"].forEach((catKey) => {
        const list = zzpChars.filter(c => c.category === catKey);
        if (!list.length) return;
        const sec = createSectionShell(
          CATEGORY_LABELS[catKey],
          `${list.length} 位`,
          ""
        );
        const grid = document.createElement("div");
        grid.className = "gallery-grid";
        list.forEach((c, i) => grid.appendChild(createCharacterCard(c, i)));
        sec.appendChild(grid);
        container.appendChild(sec);
      });
      return;
    }

    if (state.hubSection === "groups") {
      if (milestones.length) {
        const mSec = createSectionShell(
          "粉丝里程碑与节日贺图",
          `${milestones.length} 张`,
          "从 65000 粉马车合影一路回溯至 1000 粉最初四人组，点击任意画面进入高清画廊。"
        );
        const mGrid = document.createElement("div");
        mGrid.className = "milestones-grid";
        milestones.forEach((m, i) => mGrid.appendChild(createMilestoneCard(m, milestones, i)));
        mSec.appendChild(mGrid);
        container.appendChild(mSec);
      }
      if (zzpCouples.length) {
        const cSec = createSectionShell(
          "ZipZipPipe 原设组合与同框",
          `${zzpCouples.length} 组`,
          "包含龙鲸 CP、摸鱼外包组、哈基米五人组、代码托管三姐妹等核心同框组合。",
          { label: "查看全站 CP 群像", onClick: () => switchView("couples") }
        );
        const cGrid = document.createElement("div");
        cGrid.className = "couples-grid";
        zzpCouples.forEach(cp => cGrid.appendChild(createCoupleCard(cp)));
        cSec.appendChild(cGrid);
        container.appendChild(cSec);
      }
      return;
    }

    if (state.hubSection === "videos") {
      const spotlight = createVideoSpotlight(zzpVideos, false);
      if (spotlight) container.appendChild(spotlight);

      ["合集·AI娘们", "ZipZipPipe 番外与剧场", "ZipZipPipe 联合共创"].forEach((cat) => {
        const list = zzpVideos.filter(v => classifyVideo(v) === cat);
        if (!list.length) return;
        const sec = createSectionShell(cat, `${list.length} 部`, "");
        const grid = document.createElement("div");
        grid.className = "media-grid videos-grid";
        list.forEach(v => grid.appendChild(createVideoCard(v, list)));
        sec.appendChild(grid);
        container.appendChild(sec);
      });
      return;
    }

    if (state.hubSection === "extras") {
      if (zzpDerivs.length || zzpComics.length) {
        const physSec = createSectionShell(
          "实物周边、咖啡馆实景与原创漫画",
          `${zzpDerivs.length + zzpComics.length} 项`,
          "大肥鱼玩偶、亚克力立牌、GLM×DeepSeek 实景合影与原创短漫。"
        );
        if (zzpDerivs.length) {
          const dGrid = document.createElement("div");
          dGrid.className = "derivatives-grid";
          zzpDerivs.forEach(item => dGrid.appendChild(createDerivativeCard(item, zzpDerivs)));
          physSec.appendChild(dGrid);
        }
        if (zzpComics.length) {
          const cGrid = document.createElement("div");
          cGrid.className = "comics-grid hub-extra-comics";
          zzpComics.forEach(comic => cGrid.appendChild(createComicCard(comic)));
          physSec.appendChild(cGrid);
        }
        container.appendChild(physSec);
      }

      const byCat = [
        ["Q 版表情与贴纸", zzpMemes.filter(m => classifyMeme(m) === "Q 版表情与贴纸")],
        ["名场面与 B 站梗图", zzpMemes.filter(m => classifyMeme(m) === "名场面与 B 站梗图")]
      ];
      byCat.forEach(([label, list]) => {
        if (!list.length) return;
        const groupKey = `hub-meme-${label}`;
        let expanded = state.expandedGroups.has(groupKey);
        const initialCount = 15;
        const sec = createSectionShell(`ZipZipPipe · ${label}`, `${list.length} 组`, "");
        const grid = document.createElement("div");
        grid.className = "memes-grid";
        list.slice(0, expanded ? list.length : initialCount).forEach(m => grid.appendChild(createMemeCard(m, list)));
        sec.appendChild(grid);
        if (list.length > initialCount) {
          const toggle = document.createElement("button");
          toggle.type = "button";
          toggle.className = "section-expand-btn";
          toggle.textContent = expanded ? "收起本类" : `展开剩余 ${list.length - initialCount} 组`;
          toggle.onclick = () => {
            expanded = !expanded;
            if (expanded) {
              state.expandedGroups.add(groupKey);
              const frag = document.createDocumentFragment();
              list.slice(initialCount).forEach(m => frag.appendChild(createMemeCard(m, list)));
              grid.appendChild(frag);
              toggle.textContent = "收起本类";
            } else {
              state.expandedGroups.delete(groupKey);
              while (grid.children.length > initialCount) grid.lastElementChild.remove();
              toggle.textContent = `展开剩余 ${list.length - initialCount} 组`;
            }
          };
          sec.appendChild(toggle);
        }
        container.appendChild(sec);
      });
    }
  }

  // ---- Render: Gallery & Lineage ----

  function renderGallery(characters) {
    const container = els.galleryView;
    container.replaceChildren();
    const isCompact = state.galleryMode === "compact";

    const buildGrid = (list) => {
      const grid = document.createElement("div");
      grid.className = isCompact ? "gallery-grid is-compact" : "gallery-grid";
      list.forEach((c, i) => grid.appendChild(createCharacterCard(c, i)));
      return grid;
    };

    // Group cleanly by creator origin when viewing all origins without search,
    // or by domain category when inspecting a single origin.
    const searching = state.query.trim().length > 0;
    if (!searching && !state.favoritesOnly && state.origin === "all" && state.lineage === "all") {
      ["zipzippipe", "fuzhu", "community"].forEach((originKey) => {
        const group = characters.filter(c => c.originGroup === originKey);
        if (!group.length) return;
        const sec = createSectionShell(
          ORIGIN_LABELS[originKey],
          `${group.length} 组`,
          ORIGIN_DESCS[originKey]
        );
        sec.appendChild(buildGrid(group));
        container.appendChild(sec);
      });
    } else if (!searching && !state.favoritesOnly && state.category === "all" && state.lineage === "all") {
      ["core-llm", "multimodal", "dev-tools"].forEach((catKey) => {
        const group = characters.filter(c => c.category === catKey);
        if (!group.length) return;
        const sec = createSectionShell(CATEGORY_LABELS[catKey], `${group.length} 组`, "");
        sec.appendChild(buildGrid(group));
        container.appendChild(sec);
      });
    } else {
      container.appendChild(buildGrid(characters));
    }
  }

  function renderLegacyLineageList(container, characters) {
    const groups = new Map();
    characters.forEach((c) => {
      if (!groups.has(c.lineage)) groups.set(c.lineage, []);
      groups.get(c.lineage).push(c);
    });
    container.replaceChildren();

    for (const [lineageName, items] of groups) {
      const section = document.createElement("div");
      section.className = "lineage-group";

      const header = document.createElement("div");
      header.className = "lineage-header";
      const h2 = document.createElement("h2");
      h2.textContent = lineageName;
      const count = document.createElement("span");
      count.className = "lineage-count";
      count.textContent = `${items.length} 组角色`;
      header.append(h2, count);

      const row = document.createElement("div");
      row.className = "lineage-row";
      items.forEach((c) => {
        const variants = galleryVariants(c);
        const lead = variants === c.variants ? c.lead : variants[0];
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "lineage-item";

        const thumb = document.createElement("img");
        thumb.referrerPolicy = "no-referrer";
        thumb.className = lead?.cutoutFile ? "lineage-thumb is-cutout" : "lineage-thumb";
        thumb.alt = c.name;
        thumb.loading = "lazy";
        if (lead) applyImageFallback(thumb, lead, true, true);

        const info = document.createElement("div");
        const title = document.createElement("p");
        title.className = "lineage-item-title";
        title.textContent = c.name;
        const meta = document.createElement("p");
        meta.className = "lineage-item-meta";
        meta.textContent = `${variants === c.variants ? c.creator || c.archetype : lead.label} · ${artCount(variants)}`;
        info.append(title, meta);

        btn.append(thumb, info);
        btn.addEventListener("click", () => openModal(c, c.variants.indexOf(lead), "cutout", state.galleryArt));
        row.appendChild(btn);
      });

      section.append(header, row);
      container.appendChild(section);
    }
  }

  function renderLineage(characters) {
    if (relationGraph) {
      relationGraph.renderInto(els.lineageView, characters, renderLegacyLineageList);
      return;
    }
    renderLegacyLineageList(els.lineageView, characters);
  }

  // ---- Render: Grouped media sections ----

  function renderGroupedSection(container, items, viewKey, gridClass, createCardFn, collapseLimit = 0) {
    container.replaceChildren();
    const shouldGroup = state.mediaStyle === "all" && !state.query.trim() && state.mediaChar === "all";

    if (!shouldGroup) {
      const grid = document.createElement("div");
      grid.className = gridClass;
      items.forEach(item => grid.appendChild(createCardFn(item, items)));
      container.appendChild(grid);
      return;
    }

    const order = getCategoryOrder(viewKey);
    const buckets = new Map();
    order.forEach(k => buckets.set(k, []));
    for (const item of items) {
      const cat = getItemCategory(viewKey, item);
      if (!buckets.has(cat)) buckets.set(cat, []);
      buckets.get(cat).push(item);
    }

    for (const [cat, list] of buckets) {
      if (!list.length) continue;
      const groupKey = `${viewKey}-${cat}`;
      let expanded = state.expandedGroups.has(groupKey);
      const limit = collapseLimit > 0 && !expanded ? collapseLimit : list.length;
      const shown = list.slice(0, limit);

      const sec = createSectionShell(
        cat,
        `${list.length} ${viewKey === "comics" ? "部" : viewKey === "videos" ? "部" : viewKey === "derivatives" ? "件" : "组"}`,
        "",
        list.length > limit ? {
          label: `仅看本类全部 ${list.length}`,
          onClick: () => {
            state.mediaStyle = cat;
            render();
            window.scrollTo({ top: 0, behavior: "instant" });
          }
        } : null
      );

      const grid = document.createElement("div");
      grid.className = gridClass;
      shown.forEach(item => grid.appendChild(createCardFn(item, list)));
      sec.appendChild(grid);

      if (collapseLimit > 0 && list.length > collapseLimit) {
        const toggle = document.createElement("button");
        toggle.type = "button";
        toggle.className = "section-expand-btn";
        toggle.textContent = expanded ? `收起「${cat}」` : `展开「${cat}」剩余 ${list.length - collapseLimit} 组`;
        toggle.onclick = () => {
          expanded = !expanded;
          if (expanded) {
            state.expandedGroups.add(groupKey);
            const frag = document.createDocumentFragment();
            list.slice(collapseLimit).forEach(item => frag.appendChild(createCardFn(item, list)));
            grid.appendChild(frag);
            toggle.textContent = `收起「${cat}」`;
          } else {
            state.expandedGroups.delete(groupKey);
            while (grid.children.length > collapseLimit) grid.lastElementChild.remove();
            toggle.textContent = `展开「${cat}」剩余 ${list.length - collapseLimit} 组`;
          }
        };
        sec.appendChild(toggle);
      }

      container.appendChild(sec);
    }
  }

  function renderVideosView(items) {
    const container = els.videosView;
    container.replaceChildren();

    const showSpotlight = state.mediaStyle === "all" && state.mediaChar === "all" && !state.query.trim();
    if (showSpotlight && items.length > 1) {
      const spotlight = createVideoSpotlight(items, false, "latest");
      if (spotlight) container.appendChild(spotlight);
    }

    const bodyWrap = document.createElement("div");
    bodyWrap.className = "grouped-view";
    renderGroupedSection(bodyWrap, items, "videos", "media-grid videos-grid", createVideoCard, 0);
    container.appendChild(bodyWrap);
  }

  // ---- Main render orchestrator ----

  function render(updateUrl = true) {
    const view = state.view;
    const meta = VIEW_META[view];
    const isHub = view === "hub";
    const isGallery = view === "gallery";
    const isArtworks = view === "artworks";
    const isArtists = view === "artists";
    const isCharPage = view === "character";
    const isMedia = !isHub && !isGallery && !isArtworks && !isArtists && !isCharPage;

    const searchingHub = isHub && Boolean(state.query.trim());
    if (els.masthead) els.masthead.hidden = isCharPage;
    els.pageTitle.textContent = searchingHub ? "全站搜索" :
      isGallery && state.galleryMode === "lineage" ? "角色谱系地图" : meta.title;
    els.pageLead.textContent = searchingHub ? "" : meta.lead;
    els.pageLead.hidden = searchingHub;
    els.hubView.setAttribute("aria-label", searchingHub ? "全站搜索结果" : VIEW_META.hub.title);
    els.masthead.classList.toggle("is-searching", searchingHub);
    els.searchInput.placeholder = meta.searchPlaceholder;
    if (els.searchInput.value !== state.query) els.searchInput.value = state.query;

    els.hubToolbar.hidden = !isHub || searchingHub;
    els.filterToolbar.hidden = !isGallery;
    els.galleryArtFilters.hidden = !isGallery;
    if (els.galleryTagFilters) els.galleryTagFilters.hidden = !isGallery;
    if (els.artworksToolbar) els.artworksToolbar.hidden = !isArtworks;
    if (els.artistsToolbar) els.artistsToolbar.hidden = !isArtists;
    els.mediaFilterBar.hidden = !isMedia;
    if (els.randomCharBtn) els.randomCharBtn.hidden = !isGallery;

    if (isHub) {
      for (const btn of els.hubTabs.children) {
        selectTab(btn, btn.dataset.hub === state.hubSection);
      }
    }
    if (isGallery) {
      els.categorySelect.value = state.category;
      els.lineageSelect.value = state.lineage;
      els.favoriteFilter.setAttribute("aria-pressed", String(state.favoritesOnly));
      for (const btn of els.originTabs.children) {
        selectTab(btn, btn.dataset.origin === state.origin);
      }
      setGalleryMode(state.galleryMode);
    }
    if (isMedia) {
      renderMediaFilterBar(view);
    }

    if (updateUrl) syncUrlState(true);

    // Hide all view sections first.
    for (const el of [
      els.hubView, els.galleryView, els.artworksView, els.characterPageView, els.artistsView,
      els.lineageView, els.couplesView, els.videosView, els.memesView, els.comicsView, els.derivativesView
    ]) {
      if (el) el.hidden = true;
    }

    if (isHub) {
      renderHub();
      return;
    }

    if (isCharPage && characterPage) {
      els.emptyState.hidden = true;
      els.characterPageView.hidden = false;
      characterPage.render();
      return;
    }

    if (isArtists && artistTimeline) {
      els.emptyState.hidden = true;
      els.artistsView.hidden = false;
      artistTimeline.render();
      return;
    }

    if (isArtworks && artworkGallery) {
      els.artworksView.hidden = false;
      artworkGallery.render(updateUrl);
      return;
    }

    if (isGallery) {
      const candidates = getFilteredCharacters();
      const available = distinctArt(candidates);
      const tagMatchedForArt = available.filter(matchesGalleryTags);
      renderArtFilters(els.galleryArtGroups, els.galleryArtType, tagMatchedForArt, state.galleryArt, key => {
        state.galleryArt = key;
        render();
      });
      if (TAX && els.galleryTagFilters) {
        const artScoped = available.filter(v => matchesArt(v, state.galleryArt));
        TAX.renderTagFilterPanel(els.galleryTagFilters, artScoped, state.tagFilters, {
          onlyNeedsReview: state.onlyNeedsReview,
          expanded: state.tagFiltersOpen,
          onToggleExpand: (nextOpen) => {
            state.tagFiltersOpen = nextOpen;
            render(false);
          },
          onToggleTag: (dimKey, val) => {
            const list = state.tagFilters[dimKey] || [];
            state.tagFilters[dimKey] = list.includes(val)
              ? list.filter(x => x !== val)
              : [...list, val];
            render();
          },
          onToggleReview: (nextVal) => {
            state.onlyNeedsReview = nextVal;
            render();
          },
          onClearAll: () => {
            state.tagFilters = TAX.emptyTagFilters();
            state.onlyNeedsReview = false;
            render();
          }
        });
      }
      const filtered = candidates.filter(c => galleryVariants(c).length);
      const art = available.filter(v => matchesArt(v, state.galleryArt) && matchesGalleryTags(v));
      const extraDetail = publicEdition
        ? ` · ${art.length} 条去重记录 · ${art.filter(v => isBundled(v.file)).length} 张附图`
        : ` · ${art.length} 张作品（去重） · ${art.filter(v => v.cutoutFile).length} 张去背`;
      updateSummary(filtered.length, extraDetail);
      els.emptyState.hidden = filtered.length > 0;
      if (!filtered.length) {
        const noFavorites = state.favoritesOnly && !state.favorites.size;
        els.emptyState.querySelector("h2").textContent = noFavorites ? "还没有收藏角色" : "未找到匹配的角色";
        els.emptyState.querySelector("p").textContent = noFavorites
          ? "点击角色卡片或档案中的爱心，即可收藏到当前浏览器。"
          : "可以尝试切换画师来源、更换关键词或清除筛选。";
        return;
      }
      if (state.galleryMode === "lineage") {
        els.lineageView.hidden = false;
        renderLineage(filtered);
      } else {
        els.galleryView.hidden = false;
        renderGallery(filtered);
      }
      return;
    }

    const filtered = getFilteredSectionItems(view);
    let extraDetail = "";
    if (view === "memes") {
      const imgCount = filtered.flatMap(item => item.images || [item.file]).filter(isBundled).length;
      extraDetail = ` · ${imgCount} 张附图`;
    } else if (view === "comics") {
      const pageTotal = filtered.reduce((sum, c) => sum + ((c.pages && c.pages.length) || 0), 0);
      extraDetail = ` · 共 ${pageTotal} 页`;
    }
    updateSummary(filtered.length, extraDetail);

    els.emptyState.hidden = filtered.length > 0;
    if (!filtered.length) {
      els.emptyState.querySelector("h2").textContent = meta.emptyTitle;
      els.emptyState.querySelector("p").textContent = meta.emptyCopy;
      return;
    }

    if (view === "couples") {
      els.couplesView.hidden = false;
      renderGroupedSection(els.couplesView, filtered, "couples", "couples-grid", createCoupleCard, 0);
    } else if (view === "videos") {
      els.videosView.hidden = false;
      renderVideosView(filtered);
    } else if (view === "memes") {
      els.memesView.hidden = false;
      const memeGridClass = state.memeLayout === "wall" ? "memes-grid is-wall" : "memes-grid";
      const memeLimit = state.memeLayout === "wall" ? 24 : 15;
      renderGroupedSection(els.memesView, filtered, "memes", memeGridClass, createMemeCard, memeLimit);
    } else if (view === "comics") {
      els.comicsView.hidden = false;
      renderGroupedSection(els.comicsView, filtered, "comics", "comics-grid", createComicCard, 0);
    } else if (view === "derivatives") {
      els.derivativesView.hidden = false;
      renderGroupedSection(els.derivativesView, filtered, "derivatives", "derivatives-grid", createDerivativeCard, 0);
    }
  }

  // ---- Video modal ----

  function buildBiliEmbedUrl(item) {
    if (!item || !item.bvid) return "";
    return `https://player.bilibili.com/player.html?bvid=${encodeURIComponent(item.bvid)}&page=1&high_quality=1&danmaku=0&autoplay=0`;
  }

  function renderVideoModal() {
    const item = state.videoList[state.videoIndex];
    if (!item || !els.videoModal) return;
    state.activeVideoId = item.id;
    els.videoModalTitle.textContent = item.title;
    if (els.videoModalCounter) {
      els.videoModalCounter.textContent = state.videoList.length > 1
        ? `${state.videoIndex + 1} / ${state.videoList.length}`
        : (item.styleType || "");
    }
    els.videoModalMeta.textContent = [item.styleType, formatVideoMetaLine(item)].filter(Boolean).join(" · ");
    els.videoModalCaption.textContent = item.caption || "";
    els.videoModalCaption.hidden = !els.videoModalCaption.textContent;

    const cleanUrl = (item.sourceUrl || "").trim();
    els.videoModalSource.href = cleanUrl || "#";
    els.videoModalSource.hidden = !cleanUrl;
    els.videoFallbackLink.href = cleanUrl || "#";

    const isFileProto = window.location.protocol === "file:";
    const embedUrl = buildBiliEmbedUrl(item);
    if (!embedUrl || isFileProto) {
      els.videoPlayerFrame.hidden = true;
      els.videoPlayerFrame.src = "about:blank";
      els.videoPlayerFallback.hidden = false;
    } else {
      els.videoPlayerFallback.hidden = true;
      els.videoPlayerFrame.hidden = false;
      els.videoPlayerFrame.title = `${item.title} · B 站视频播放器`;
      els.videoPlayerFrame.src = embedUrl;
    }

    els.videoModalMembers.replaceChildren();
    getMediaCharacterIds(item).forEach((cid) => {
      const targetChar = state.charMap.get(cid);
      if (!targetChar) return;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "member-jump";
      btn.textContent = targetChar.name;
      btn.setAttribute("aria-label", "查看 " + targetChar.name);
      btn.addEventListener("click", () => {
        closeVideoModal(true);
        openModal(targetChar);
      });
      els.videoModalMembers.appendChild(btn);
    });

    const multi = state.videoList.length > 1;
    els.videoModalPrev.hidden = !multi;
    els.videoModalNext.hidden = !multi;

    if (els.shareVideoBtn) {
      if (videoShareTimer) {
        clearTimeout(videoShareTimer);
        videoShareTimer = null;
      }
      els.shareVideoBtn.textContent = "复制分享链接";
      els.shareVideoBtn.classList.remove("is-copied");
    }

    // Build cinema playlist sidebar when multiple videos exist in queue.
    if (els.videoPlaylistAside && els.videoPlaylistItems) {
      els.videoPlaylistAside.hidden = !multi;
      els.videoModalBody?.classList.toggle("has-playlist", multi);
      if (multi) {
        if (els.videoPlaylistCount) {
          els.videoPlaylistCount.textContent = `共 ${state.videoList.length} 部`;
        }
        const needRebuild = els.videoPlaylistItems.dataset.playlistSig !== state.videoList.map(v => v.id).join(",");
        if (needRebuild) {
          els.videoPlaylistItems.dataset.playlistSig = state.videoList.map(v => v.id).join(",");
          els.videoPlaylistItems.replaceChildren();
          state.videoList.forEach((v, idx) => {
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = "video-playlist-item";
            btn.dataset.index = String(idx);

            const thumb = document.createElement("div");
            thumb.className = "video-playlist-thumb";
            const img = document.createElement("img");
            img.alt = "";
            img.loading = "lazy";
            applyImageFallback(img, v, false, true);
            thumb.appendChild(img);
            if (v.duration) {
              const dur = document.createElement("span");
              dur.className = "queue-dur";
              dur.textContent = v.duration;
              thumb.appendChild(dur);
            }

            const info = document.createElement("div");
            info.className = "video-playlist-info";
            const t = document.createElement("span");
            t.className = "video-playlist-title";
            t.textContent = v.title;
            const m = document.createElement("span");
            m.className = "video-playlist-meta";
            m.textContent = [v.creator, formatVideoViews(v.views) || v.publishedAt].filter(Boolean).join(" · ");
            info.append(t, m);

            btn.append(thumb, info);
            btn.addEventListener("click", () => {
              if (state.videoIndex === idx) return;
              state.videoIndex = idx;
              renderVideoModal();
              syncUrlState(true);
            });
            els.videoPlaylistItems.appendChild(btn);
          });
        }
        for (const btn of els.videoPlaylistItems.children) {
          const active = Number(btn.dataset.index) === state.videoIndex;
          btn.classList.toggle("is-active", active);
          btn.setAttribute("aria-current", active ? "true" : "false");
          if (active) {
            requestAnimationFrame(() => btn.scrollIntoView({ block: "nearest", behavior: "smooth" }));
          }
        }
      }
    }
  }

  function openVideoModal(list, index = 0) {
    if (!els.videoModal || !Array.isArray(list) || !list.length) return;
    if (els.videoModal.hidden && document.activeElement instanceof HTMLElement && document.activeElement !== document.body) {
      state.videoTriggerEl = document.activeElement;
    }
    state.videoList = list;
    state.videoIndex = Math.max(0, Math.min(list.length - 1, index));
    els.videoModal.hidden = false;
    renderVideoModal();
    syncDialogState();
    syncUrlState();
    els.closeVideoModal?.focus();
  }

  function stepVideoModal(delta) {
    const len = state.videoList.length;
    if (len <= 1) return;
    state.videoIndex = (state.videoIndex + delta + len) % len;
    renderVideoModal();
    syncUrlState(true);
  }

  function closeVideoModal(skipFocus = false) {
    if (!els.videoModal || els.videoModal.hidden) return;
    els.videoModal.hidden = true;
    els.videoPlayerFrame.src = "about:blank";
    state.videoList = [];
    state.videoIndex = 0;
    state.activeVideoId = null;
    syncDialogState();
    syncUrlState();
    const trigger = state.videoTriggerEl;
    state.videoTriggerEl = null;
    if (skipFocus || state.suppressUrlSync) return;
    const target = trigger?.isConnected && trigger.getClientRects().length ? trigger
      : !els.detailModal.hidden ? els.closeModal : document.querySelector("[data-view].is-active");
    target?.focus({ preventScroll: true });
  }

  // ---- Comic progress & media lightbox helpers ----

  function loadComicProgressMap() {
    try {
      const raw = window.localStorage.getItem(COMIC_PROGRESS_STORAGE_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      return {};
    }
  }

  function getSavedComicPage(comicId, totalPages) {
    const map = loadComicProgressMap();
    const saved = Number(map[comicId]);
    if (!Number.isInteger(saved) || saved < 0) return 0;
    return Math.min(saved, Math.max(0, totalPages - 1));
  }

  function syncComicCardProgressUI(comicId, pageIdx, totalPages) {
    const readBtn = document.querySelector(`[data-comic-read-btn="${comicId}"]`);
    const restartBtn = document.querySelector(`[data-comic-restart-btn="${comicId}"]`);
    if (readBtn) {
      readBtn.textContent = pageIdx > 0
        ? `继续阅读（第 ${pageIdx + 1} / ${totalPages} 页）`
        : `${publicEdition ? "查看页码与出处" : "开始阅读"}（${totalPages} 页）`;
    }
    if (restartBtn) restartBtn.hidden = pageIdx <= 0;
  }

  function saveComicPage(comicId, pageIdx, totalPages) {
    if (!comicId || totalPages <= 0) return;
    const clamped = Math.max(0, Math.min(totalPages - 1, Math.trunc(pageIdx)));
    try {
      const map = loadComicProgressMap();
      map[comicId] = clamped;
      window.localStorage.setItem(COMIC_PROGRESS_STORAGE_KEY, JSON.stringify(map));
    } catch {
      // Ignore storage quota errors
    }
    syncComicCardProgressUI(comicId, clamped, totalPages);
  }

  function openComicLightbox(comic, startPageIdx) {
    const pages = comic.pages || [];
    if (!pages.length) return;
    const initialIdx = typeof startPageIdx === "number" && Number.isFinite(startPageIdx)
      ? Math.max(0, Math.min(pages.length - 1, Math.trunc(startPageIdx)))
      : getSavedComicPage(comic.id, pages.length);

    const items = pages.map((page, idx) => ({
      src: page.file,
      thumbFile: page.thumbFile,
      width: page.width,
      height: page.height,
      title: comic.title,
      episode: page.episode,
      creator: page.creator || comic.creator || "同人作者",
      sourceUrl: page.sourceUrl || comic.sourceUrl || "",
      alt: `${comic.title} ${page.caption || `第 ${idx + 1} 页`}`,
      caption: `${comic.title} · ${page.caption || `第 ${idx + 1} 页`}（${idx + 1} / ${pages.length}）`,
      isCutout: false
    }));
    openLightboxWithItems(items, initialIdx, "comic", comic.id);
  }

  function openCoupleLightbox(cp, startIdx) {
    state.activeCoupleId = cp.id;
    const total = cp.images.length;
    const items = cp.images.map((src, idx) => {
      const suffix = total > 1 ? `（${idx + 1} / ${total}）` : "";
      const isCutout = isBundled(src) && src.includes("/cutouts/");
      return {
        src,
        thumbFile: cp.thumbFiles?.[idx] || cp.thumbFile,
        creator: cp.creator,
        sourceUrl: cp.originalSources?.[idx] || cp.sourceUrl,
        alt: `${cp.title} · ${cp.subtitle}`,
        caption: `${cp.title} · ${cp.subtitle}${suffix}`,
        isCutout
      };
    });
    openLightboxWithItems(items, startIdx || 0, "couple");
  }

  function openItemImagesLightbox(item, sourceSection, startIdx) {
    const imgs = Array.isArray(item.images) && item.images.length
      ? item.images
      : [item.cutoutFile || item.file].filter(Boolean);
    const total = imgs.length;
    if (!total) return;
    const labels = Array.isArray(item.imageLabels) ? item.imageLabels : [];
    const creatorNote = item.creator ? ` · ${item.creator}` : "";
    const lbItems = imgs.map((src, idx) => {
      const label = labels[idx] && labels[idx] !== item.title ? ` · ${labels[idx]}` : "";
      return {
        src,
        thumbFile: item.thumbFiles?.[idx] || item.thumbFile,
        creator: item.creator,
        sourceUrl: item.originalSources?.[idx] || item.sourceUrl,
        workId: item.id,
        sourceSection,
        album: true,
        albumPage: idx,
        alt: labels[idx] ? `${item.title} · ${labels[idx]}` : item.title,
        caption: `${item.title}${label}${creatorNote}（${idx + 1} / ${total}）`,
        isCutout: false
      };
    });
    openLightboxWithItems(lbItems, startIdx || 0, sourceSection);
  }

  function openMediaLightbox(items, startIdx, sourceSection) {
    const lbItems = [];
    let resolvedStart = 0;
    items.forEach((item, itemIdx) => {
      if (itemIdx === (startIdx || 0)) resolvedStart = lbItems.length;
      const itemSec = item._sourceSection || sourceSection;
      const creatorNote = item.creator ? ` · ${item.creator}` : "";
      const imgs = Array.isArray(item.images) && item.images.length > 1 ? item.images : null;
      if (imgs) {
        const labels = Array.isArray(item.imageLabels) ? item.imageLabels : [];
        imgs.forEach((src, subIdx) => {
          const label = labels[subIdx] && labels[subIdx] !== item.title ? ` · ${labels[subIdx]}` : "";
          lbItems.push({
            src,
            thumbFile: item.thumbFiles?.[subIdx] || item.thumbFile,
            creator: item.creator,
            sourceUrl: item.originalSources?.[subIdx] || item.originalSource || item.sourceUrl,
            workId: item.id,
            sourceSection: itemSec,
            albumPage: subIdx,
            alt: labels[subIdx] ? `${item.title} · ${labels[subIdx]}` : item.title,
            caption: `${item.title}${label}${creatorNote}（组图 ${subIdx + 1} / ${imgs.length}）`,
            isCutout: false
          });
        });
      } else {
        const primarySrc = (Array.isArray(item.images) && item.images[0]) || item.cutoutFile || item.file;
        lbItems.push({
          src: primarySrc,
          thumbFile: item.thumbFile || item.thumbFiles?.[0],
          width: item.width,
          height: item.height,
          creator: item.creator,
          sourceUrl: item.originalSources?.[0] || item.originalSource || item.sourceUrl,
          workId: item.id,
          sourceSection: itemSec,
          albumPage: 0,
          alt: item.title,
          caption: `${item.title}${creatorNote}`,
          isCutout: Boolean(item.cutoutFile)
        });
      }
    });
    const total = lbItems.length;
    if (total > 1) {
      lbItems.forEach((entry, idx) => {
        entry.caption += ` · ${idx + 1} / ${total}`;
      });
    }
    openLightboxWithItems(lbItems, resolvedStart, sourceSection);
  }

  // ---- Character detail modal ----

  function renderModalVariant() {
    const c = state.activeChar;
    const v = state.activeVariants[state.activeVariantIndex];
    if (!c || !v) return;
    const hasCutout = Boolean(v.cutoutFile);
    const useCutout = hasCutout && state.bgMode === "cutout";

    const hasMulti = state.activeVariants.length > 1;
    if (els.prevVariantBtn) {
      els.prevVariantBtn.hidden = !hasMulti;
      els.prevVariantBtn.disabled = !hasMulti;
    }
    if (els.nextVariantBtn) {
      els.nextVariantBtn.hidden = !hasMulti;
      els.nextVariantBtn.disabled = !hasMulti;
    }

    els.bgModeToggle.hidden = !hasCutout;
    els.openLightbox.textContent = isBundled(v.file) ? "查看大图" : "查看索引";
    els.artworkFrame.classList.toggle("is-cutout", useCutout);

    els.bgModeToggle.querySelectorAll("[data-bgmode]").forEach((btn) => {
      selectTab(btn, btn.dataset.bgmode === state.bgMode);
    });

    els.modalImage.alt = `${c.name} ${v.label}`;
    applyImageFallback(els.modalImage, v, useCutout, false, (stage) => {
      if (hasCutout && (stage === "file" || stage === "remoteUrl" || stage === "placeholder")) {
        if (useCutout) {
          els.artworkFrame.classList.remove("is-cutout");
          els.bgModeToggle.hidden = true;
        }
      }
    });

    const creatorNote = v.creator ? ` · ${v.creator}` : "";
    els.variantKind.textContent = artNames.get(v.artType);
    els.variantCaption.textContent = `${v.label}${creatorNote}（${state.activeVariantIndex + 1} / ${state.activeVariants.length}）`;

    const cleanSourceUrl = (v.originalSource || v.sourceUrl || "").trim();
    if (!cleanSourceUrl) {
      els.variantCaption.append(isOriginalSiteCreator(v.creator) ? " · 本站原创企划" : " · 暂无公开链接");
    }

    const post = postKey(v);
    const comic = post && (state.data.comics || []).find(item =>
      getMediaCharacterIds(item).includes(c.id) && postKey(item) === post
    );
    els.variantComicLink.hidden = !comic;
    els.variantComicLink.onclick = comic ? () => openComicLightbox(comic) : null;
    if (comic) els.variantComicLink.textContent = `${publicEdition ? "漫画索引" : "连读漫画"} · ${comic.pages.length} 页`;

    const extraSources = v.additionalSources || [];
    els.variantSourceLink.textContent = extraSources.length ? `${v.creator} 原帖` : "查看原帖出处";
    els.variantExtraSources.hidden = !extraSources.length;
    els.variantExtraSources.replaceChildren();
    for (const source of extraSources) {
      const link = document.createElement("a");
      link.href = source.sourceUrl;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.className = "source-link";
      link.textContent = `${source.creator} 原帖`;
      els.variantExtraSources.appendChild(link);
    }
    if (cleanSourceUrl) {
      els.variantSourceLink.href = cleanSourceUrl;
      els.variantSourceLink.hidden = false;
    } else {
      els.variantSourceLink.removeAttribute("href");
      els.variantSourceLink.hidden = true;
    }

    if (TAX) {
      TAX.renderVariantMeta(els.variantFormPath, els.variantTagsRow, v, c, {
        onSelectFormNode: (nodeId) => {
          filterModalArt("all", "all", null, nodeId);
        },
        onClickTag: (dimKey, val) => {
          closeModal();
          resetFilters();
          state.tagFilters[dimKey] = [val];
          state.tagFiltersOpen = true;
          switchView("gallery");
        }
      });
    }

    if (els.modalCompareBtn && compareCtrl) {
      const inCompare = compareCtrl.has(v.workId || v.file);
      els.modalCompareBtn.dataset.compareWork = v.workId || v.file;
      els.modalCompareBtn.dataset.compareLabel = "加入对比";
      els.modalCompareBtn.setAttribute("aria-pressed", String(inCompare));
      els.modalCompareBtn.classList.toggle("is-active", inCompare);
      els.modalCompareBtn.textContent = inCompare ? "已在对比栏" : "加入对比";
    }

    const strip = els.variantStrip;
    strip.querySelectorAll(".variant-btn").forEach((btn, i) => selectTab(btn, i === state.activeVariantIndex));
    requestAnimationFrame(() => {
      const selected = strip.children[state.activeVariantIndex];
      if (!selected || !strip.clientHeight) return;
      const top = selected.offsetTop;
      const bottom = top + selected.offsetHeight;
      if (top < strip.scrollTop) strip.scrollTop = top;
      else if (bottom > strip.scrollTop + strip.clientHeight) strip.scrollTop = bottom - strip.clientHeight;
    });
  }

  function renderRelatedCouples(character) {
    const couples = state.data.couples || [];
    const matched = couples.filter((cp) => getMediaCharacterIds(cp).includes(character.id));
    els.modalCouplesList.innerHTML = "";
    if (!matched.length) {
      els.modalCouplesSection.hidden = true;
      return;
    }
    matched.forEach((cp) => {
      const row = document.createElement("div");
      row.className = "related-couple-row";

      const head = document.createElement("div");
      head.className = "related-couple-head";
      const title = document.createElement("span");
      title.className = "related-couple-title";
      title.textContent = cp.title;
      const sub = document.createElement("span");
      sub.className = "related-couple-sub";
      sub.textContent = cp.subtitle;
      head.append(title, sub);

      const actions = document.createElement("div");
      actions.className = "related-couple-actions";

      getMediaCharacterIds(cp).forEach((pid) => {
        if (pid === character.id) return;
        const partner = state.charMap.get(pid);
        if (!partner) return;
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "related-couple-action";
        btn.textContent = `查看搭档 ${partner.name}`;
        btn.addEventListener("click", () => openModal(partner));
        actions.appendChild(btn);
      });

      const goBtn = document.createElement("button");
      goBtn.type = "button";
      goBtn.className = "related-couple-action";
      goBtn.textContent = "前往 CP 群像页";
      goBtn.addEventListener("click", () => {
        closeModal();
        if (!matchesSearch(cp, searchWords())) state.query = "";
        switchView("couples", { cpId: cp.id, mediaChar: "all", mediaStyle: "all" });
        requestAnimationFrame(() => highlightAndScrollCard(document.getElementById(`couple-${cp.id}`)));
      });
      actions.appendChild(goBtn);

      row.append(head, actions);
      els.modalCouplesList.appendChild(row);
    });
    els.modalCouplesSection.hidden = false;
  }

  function renderRelatedPeers(character) {
    if (!els.modalPeersSection || !els.modalPeersList) return;
    els.modalPeersList.innerHTML = "";

    const company = (developer) => developer === "Google DeepMind" ? "Google" : developer;
    const sameCompany = (peer) =>
      Boolean(character.developer && company(peer.developer) === company(character.developer));
    const peers = (state.data.characters || [])
      .filter((c) => c.id !== character.id && ((character.lineage && c.lineage === character.lineage) || sameCompany(c)))
      .sort((a, b) => {
        const score = (c) => (sameCompany(c) ? 2 : 0) + (c.lineage === character.lineage ? 1 : 0);
        return score(b) - score(a) || a.name.localeCompare(b.name, "zh-CN");
      });

    if (!peers.length) {
      els.modalPeersSection.hidden = true;
      return;
    }

    const fragment = document.createDocumentFragment();
    peers.forEach((peer) => {
      const lead = peer.lead;
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "peer-chip";
      if (lead) {
        const avatar = document.createElement("img");
        avatar.className = lead.cutoutFile ? "peer-chip-avatar is-cutout" : "peer-chip-avatar";
        avatar.alt = peer.name;
        avatar.loading = "lazy";
        applyImageFallback(avatar, lead, true, true, (stage) => {
          if (stage === "file" || stage === "remoteUrl" || stage === "placeholder") {
            avatar.classList.remove("is-cutout");
          }
        });
        chip.appendChild(avatar);
      }
      const nameSpan = document.createElement("span");
      nameSpan.className = "peer-chip-name";
      nameSpan.textContent = peer.name;
      const sameDev = sameCompany(peer);
      const sameLin = Boolean(character.lineage && peer.lineage === character.lineage);
      const tagSpan = document.createElement("span");
      tagSpan.className = "peer-chip-tag";
      tagSpan.textContent = sameDev && sameLin ? "同厂同系" : sameDev ? "同厂" : "同系";
      chip.append(nameSpan, tagSpan);
      chip.addEventListener("click", () => openModal(peer));
      fragment.appendChild(chip);
    });
    els.modalPeersList.appendChild(fragment);
    els.modalPeersSection.hidden = false;
  }

  function renderRelatedMedia(character) {
    if (!els.modalMediaSection || !els.modalMediaList) return;
    els.modalMediaList.innerHTML = "";

    const types = {
      videos: "视频",
      comics: "漫画",
      memes: "表情包",
      couples: "CP 群像",
      derivatives: "衍生文化",
      realistic3d: "真人立体"
    };
    const works = [];
    const byView = new Map();
    for (const [viewKey, label] of Object.entries(types)) {
      const list = (state.data[viewKey] || []).filter(item => getMediaCharacterIds(item).includes(character.id));
      if (!list.length) continue;
      byView.set(viewKey, list);
      list.forEach((item, index) => works.push({ item, index, viewKey, label }));
    }
    els.modalMediaSection.hidden = !works.length;
    if (!works.length) return;
    els.modalMediaTitle.textContent = `TA 出镜的作品 · ${works.length}`;
    els.workFilters.replaceChildren();
    const filters = [["all", "全部", works.length], ...Array.from(byView, ([key, list]) => [key, types[key], list.length])];
    for (const [key, label, count] of filters) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "media-pill";
      button.dataset.work = key;
      button.textContent = `${label} ${count}`;
      button.onclick = () => showWorks(key);
      els.workFilters.appendChild(button);
    }

    function showWorks(key) {
      for (const btn of els.workFilters.children) {
        const active = btn.dataset.work === key;
        btn.setAttribute("aria-pressed", String(active));
        btn.classList.toggle("is-active", active);
      }
      const seenPaths = new Set(character.variants.flatMap(imagePaths));
      const posts = new Set(character.variants.flatMap(v =>
        [v, ...(v.additionalSources || [])].map(postKey).filter(Boolean)
      ));
      const entries = [];
      const buckets = new Map();
      for (const work of works) {
        const { item, viewKey } = work;
        if (key !== "all" && key !== viewKey) continue;
        const post = postKey(item);
        const candidates = viewKey === "comics"
          ? [{ file: item.cover, thumbFile: item.coverThumb }, ...(item.pages || [])]
          : item.images?.length
            ? item.images.map((file, i) => ({ file, thumbFile: item.thumbFiles?.[i] }))
            : [item];
        const preview = posts.has(post) ? null : candidates.find(v =>
          v.file && !imagePaths(v).some(p => seenPaths.has(p))
        );
        if (post) posts.add(post);
        if (preview) imagePaths(preview).forEach(p => seenPaths.add(p));
        if (!buckets.has(viewKey)) buckets.set(viewKey, []);
        buckets.get(viewKey).push({ ...work, preview });
      }
      const lists = Array.from(buckets.values());
      const longest = Math.max(0, ...lists.map(list => list.length));
      for (const list of lists) list.sort((a, b) => Number(!!b.preview) - Number(!!a.preview));
      for (let i = 0; i < longest; i++) {
        for (const list of lists) if (list[i]) entries.push(list[i]);
      }
      els.modalMediaList.replaceChildren();
      let offset = 0;
      const appendBatch = () => {
        for (const work of entries.slice(offset, offset + 6)) els.modalMediaList.appendChild(workCard(work));
        offset += 6;
        els.moreWorks.hidden = offset >= entries.length;
        els.moreWorks.textContent = `更多作品（剩余 ${Math.max(0, entries.length - offset)}）`;
      };
      els.moreWorks.onclick = appendBatch;
      appendBatch();
    }

    function workCard({ viewKey, item, index, preview, label }) {
      const card = document.createElement("button");
      card.type = "button";
      card.className = viewKey === "memes" ? "related-media-card is-meme" : "related-media-card";

      const thumbWrap = document.createElement("div");
      thumbWrap.className = "related-media-thumb-wrap";
      if (preview) {
        if (preview.cutoutFile || preview.file?.includes("/cutouts/")) thumbWrap.classList.add("is-cutout");
        const img = document.createElement("img");
        img.alt = "";
        img.loading = "lazy";
        const original = state.cutoutMap.get(preview.file);
        applyImageFallback(img, original || preview, true, true);
        thumbWrap.appendChild(img);
      } else {
        thumbWrap.classList.add("shared-work");
        thumbWrap.textContent = viewKey === "comics" ? "页码 ›" : viewKey === "videos" ? "播放 ›" : "查看 ›";
      }
      const badge = document.createElement("span");
      badge.className = "related-media-badge";
      const total = item.pages?.length || item.images?.length || 1;
      badge.textContent = total > 1 ? `${label} · ${total}${item.pages ? " 页" : " 张"}` : label;
      thumbWrap.appendChild(badge);

      const info = document.createElement("div");
      info.className = "related-media-info";
      const title = document.createElement("span");
      title.className = "related-media-title";
      title.textContent = item.title;
      const sub = document.createElement("span");
      sub.className = "related-media-sub";
      sub.textContent = item.creator || item.styleType || item.tag || label;
      info.append(title, sub);
      card.append(thumbWrap, info);
      card.addEventListener("click", () => {
        if (viewKey === "videos") openVideoModal(byView.get(viewKey), index);
        else if (viewKey === "comics") openComicLightbox(item);
        else if (viewKey === "couples") openCoupleLightbox(item, 0);
        else if (item.images?.length > 1) openItemImagesLightbox(item, viewKey, 0);
        else openMediaLightbox(byView.get(viewKey), index, viewKey);
      });
      return card;
    }
    showWorks("all");
  }

  function openModal(character, variantIdx, bgMode = "cutout", kind = "all", artist = "all", formNodeId = null) {
    const wasHidden = els.detailModal.hidden;
    if (wasHidden && document.activeElement && document.activeElement !== document.body) {
      state.modalTriggerEl = document.activeElement;
    }
    state.activeChar = character;
    state.bgMode = bgMode;
    state.formTreeCollapsed.clear();
    syncFavoriteButton(els.modalFavorite, character);
    document.getElementById("modalSummary").textContent = character.summary;

    els.modalPanel.style.setProperty("--char-accent", character.accent || "#1d4ed8");
    els.modalTitle.textContent = character.name;
    els.modalAliases.textContent = character.aliases && character.aliases.length
      ? `常见称呼：${character.aliases.join(" / ")}`
      : character.model;

    const specs = [
      ["对应模型", character.model],
      ["研发方", character.developer],
      ["画师 / 设定来源", character.creator || "资料待补"],
      ["所属谱系", `${character.lineage} · ${character.archetype}`]
    ];
    els.modalSpecs.innerHTML = "";
    specs.forEach(([label, value]) => {
      const wrap = document.createElement("div");
      wrap.className = "spec-item";
      const dt = document.createElement("dt");
      dt.textContent = label;
      const dd = document.createElement("dd");
      dd.textContent = value;
      wrap.append(dt, dd);
      els.modalSpecs.appendChild(wrap);
    });

    for (const [element, value] of [
      [els.modalAppearance, character.appearance],
      [els.modalPersonality, character.personality],
      [els.modalComparison, character.comparison]
    ]) {
      element.closest(".dossier-section").hidden = !value;
      element.textContent = value || "";
    }
    els.modalCouplesSection.open = false;
    renderRelatedCouples(character);
    renderRelatedPeers(character);
    renderRelatedMedia(character);

    const credits = new Set(character.variants.filter(v => v.licenseNote).map(v => v.creator + " · " + v.licenseNote));
    if (character.designSource) {
      credits.add("首批设计和设定摘要来自 @甶丶，按 CC BY-NC-SA 4.0 共享。图谱摘编设定、去背并制作缩略图。");
    }
    els.modalAttribution.textContent = character.attribution || [...credits].join(" ｜ ") ||
      "此档案只列索引。署名和链接沿用作品记录。";

    els.modalVideos.replaceChildren();
    if (character.designSource) {
      for (const [name, url] of [
        ["角色设定原文", character.designSource],
        ["CC BY-NC-SA 4.0", "https://creativecommons.org/licenses/by-nc-sa/4.0/"]
      ]) {
        const a = document.createElement("a");
        a.textContent = name;
        a.href = url;
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        els.modalVideos.appendChild(a);
      }
    }
    if (character.videos && character.videos.length > 0) {
      const videoByBv = new Map((state.data.videos || []).map(v => [v.bvid, v]));
      character.videos.forEach((url, idx) => {
        const cleanVideoUrl = (url || "").trim();
        if (!cleanVideoUrl) return;
        const bvMatch = /BV[0-9A-Za-z]+/.exec(cleanVideoUrl);
        const matchedVideo = bvMatch && videoByBv.get(bvMatch[0]);
        if (matchedVideo) {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "modal-video-play-link";
          btn.textContent = `▶ 站内播放：${matchedVideo.title}`;
          btn.addEventListener("click", () => openVideoModal([matchedVideo], 0));
          els.modalVideos.appendChild(btn);
        } else {
          const a = document.createElement("a");
          a.href = cleanVideoUrl;
          a.target = "_blank";
          a.rel = "noopener noreferrer";
          a.textContent = `相关 B 站视频 ${idx + 1}`;
          els.modalVideos.appendChild(a);
        }
      });
    }

    const initial = character.variants[variantIdx] || character.lead;
    const validKind = character.variants.some(v => matchesArt(v, kind)) ? kind : "all";
    const validForm = formNodeId && TAX && TAX.findNodeById(character.formTree, formNodeId) ? formNodeId : null;
    els.variantFilters.hidden = character.variants.length < 2;
    filterModalArt(validKind, artist, initial, validForm);
    finishOpenModal();
  }

  function writeVariantParams(params) {
    const activeVar = state.activeVariants[state.activeVariantIndex];
    const index = state.activeChar.variants.indexOf(activeVar);
    if (activeVar && index >= 0 && index !== state.activeChar.leadIndex) {
      if (activeVar.workId) params.set("work", activeVar.workId);
      else params.set("variant", index + 1);
    }
    if (state.bgMode === "original") params.set("bg", "original");
    if (state.modalArt !== "all") params.set("kind", state.modalArt);
    if (state.modalArtist !== "all") params.set("artist", state.modalArtist);
    if (state.modalFormNode) params.set("form", state.modalFormNode);
  }

  function filterModalArt(key, artist, initial, formNodeId = state.modalFormNode) {
    const variants = state.activeChar.variants;
    const activeNode = formNodeId && TAX ? TAX.findNodeById(state.activeChar.formTree, formNodeId) : null;
    state.modalFormNode = activeNode ? activeNode.id : null;
    const formWorkIds = activeNode ? TAX.collectNodeWorkIds(activeNode) : null;
    const formScoped = formWorkIds ? variants.filter(v => formWorkIds.has(v.workId)) : variants;

    const subset = formScoped.filter(v => matchesArt(v, key));
    const artists = new Map();
    for (const v of subset) artists.set(v.artist, (artists.get(v.artist) || 0) + 1);
    state.modalArt = key;
    state.modalArtist = artists.has(artist) ? artist : "all";
    const nextList = subset.filter(v => state.modalArtist === "all" || v.artist === state.modalArtist);
    const preferred = initial
      || (activeNode?.leadWorkId && !nextList.includes(state.activeVariants[state.activeVariantIndex])
        ? nextList.find(v => v.workId === activeNode.leadWorkId)
        : null)
      || state.activeVariants[state.activeVariantIndex];
    state.activeVariants = nextList.length ? nextList : formScoped;
    state.activeVariantIndex = Math.max(0, state.activeVariants.indexOf(preferred));

    renderArtFilters(els.variantGroups, els.variantType, formScoped, key, next => {
      filterModalArt(next, state.modalArtist, null, state.modalFormNode);
    });
    const select = els.variantArtist;
    select.replaceChildren(new Option("全部绘制者", "all"));
    for (const [name, count] of artists) select.add(new Option(`${name} · ${count}`, name));
    select.hidden = artists.size < 2;
    select.value = state.modalArtist;
    select.onchange = () => filterModalArt(key, select.value, null, state.modalFormNode);

    if (TAX && els.modalFormTreeSection) {
      const currentModalWorkId = state.activeVariants[state.activeVariantIndex]?.workId || null;
      TAX.renderFormTree(els.modalFormTreeSection, state.activeChar, {
        selectedNodeId: state.modalFormNode,
        activeWorkId: currentModalWorkId,
        collapsedSet: state.formTreeCollapsed,
        applyImageFallback,
        onSelectNode: (nextNodeId) => {
          filterModalArt("all", "all", null, nextNodeId);
        }
      });
    }

    renderVariantStrip();
    renderModalVariant();
    if (!initial) syncUrlState(true);
  }

  function renderVariantStrip() {
    els.variantStrip.innerHTML = "";
    els.variantPanel.hidden = els.variantStrip.hidden = state.activeVariants.length < 2;
    if (els.variantStrip.hidden) return;
    state.activeVariants.forEach((v, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "variant-btn";
      btn.role = "option";
      btn.title = v.label;
      const img = document.createElement("img");
      img.loading = "lazy";
      img.alt = "";
      if (v.cutoutFile) img.className = "is-cutout";
      applyImageFallback(img, v, true, true);
      const label = document.createElement("span");
      label.textContent = v.label;
      btn.append(img, label);
      btn.addEventListener("click", () => {
        state.activeVariantIndex = idx;
        renderModalVariant();
        syncUrlState(true);
      });
      els.variantStrip.appendChild(btn);
    });
    els.variantStrip.scrollTop = 0;
  }

  function finishOpenModal() {
    if (els.shareCharBtn) {
      if (shareBtnTimer) {
        clearTimeout(shareBtnTimer);
        shareBtnTimer = null;
      }
      els.shareCharBtn.textContent = "复制分享链接";
      els.shareCharBtn.classList.remove("is-copied");
    }
    els.detailModal.hidden = false;
    syncDialogState();
    els.modalBody.scrollTop = 0;
    requestAnimationFrame(() => {
      if (!els.detailModal.hidden && els.closeModal && typeof els.closeModal.focus === "function") {
        els.closeModal.focus({ preventScroll: true });
      }
    });
    syncUrlState();
  }

  function closeModal() {
    if (els.detailModal.hidden) return;
    els.detailModal.hidden = true;
    state.activeChar = null;
    syncDialogState();
    syncUrlState();
    const trigger = state.modalTriggerEl;
    state.modalTriggerEl = null;
    if (state.suppressUrlSync) return;
    const target = trigger?.isConnected && trigger.getClientRects().length
      ? trigger
      : document.querySelector("[data-view].is-active");
    target?.focus({ preventScroll: true });
  }

  // ---- Lightbox & comic reader ----

  function prepareComicControls(items) {
    const select = els.episodeSelect;
    select.replaceChildren();
    const episodes = new Map();
    items.forEach((item, i) => {
      const key = item.episode ?? i;
      if (!episodes.has(key)) {
        episodes.set(key, { start: i, count: 0 });
        select.add(new Option(item.episode ? `第 ${item.episode} 话` : `第 ${i + 1} 页`, i));
      }
      item.chapter = episodes.get(key);
      item.chapter.count++;
    });
    select.setAttribute("aria-label", items[0].episode ? "切换话数" : "快速跳页");
    els.lightboxPageSlider.max = els.lightboxPageInput.max = String(items.length);
    els.lightboxPageTotal.textContent = items.length;
  }

  let artworkGallery = null;
  let artworkLibrary = null;
  let proLightbox = null;
  let compareCtrl = null;
  let characterPage = null;
  let artistTimeline = null;
  let relationGraph = null;
  let homeCurations = null;

  function openCharacterFullPage(character, opts = {}) {
    if (!character || !characterPage) return;
    if (!els.detailModal.hidden) {
      els.detailModal.hidden = true;
      state.activeChar = null;
      syncDialogState();
    }
    characterPage.openCharacterPage(character, opts);
    switchView("character");
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  function openArtistView(artistName) {
    if (!artistTimeline) return;
    if (!els.detailModal.hidden) closeModal();
    if (!els.lightbox.hidden) closeLightbox();
    artistTimeline.openArtistProfile(artistName, false);
    switchView("artists");
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  function resolvePreferredHdSrc(rawSrc) {
    if (!rawSrc) return "";
    if (!isLocalAssetEnv()) {
      const webp = toWebpAsset(rawSrc);
      if (webp) return webp;
    }
    return rawSrc;
  }

  function sizeReaderImage() {
    if (proLightbox) return;
    const img = els.lightboxImage;
    const area = els.lightboxMedia;
    if (!area.classList.contains("is-zoomed") || !img.naturalWidth) {
      img.style.removeProperty("width");
      return;
    }
    const fit = Math.min(area.clientWidth, area.clientHeight * img.naturalWidth / img.naturalHeight);
    img.style.width = Math.ceil(Math.max(area.clientWidth, fit * 2)) + "px";
    area.scrollLeft = (area.scrollWidth - area.clientWidth) / 2;
    area.scrollTop = 0;
  }

  function setReaderZoom(zoomed) {
    if (proLightbox) {
      if (zoomed) proLightbox.zoomTo(2);
      else proLightbox.resetTransform();
      return;
    }
    els.lightboxMedia.classList.toggle("is-zoomed", zoomed);
    els.lightboxZoom.textContent = zoomed ? "适应屏幕" : "放大细节";
    els.lightboxZoom.setAttribute("aria-pressed", String(zoomed));
    sizeReaderImage();
  }

  function bindReaderControls() {
    const { episodeSelect, lightboxPageSlider: slider, lightboxPageInput: input } = els;
    episodeSelect.addEventListener("change", () => {
      jumpLightboxTo(Number(episodeSelect.value));
      els.lightboxZoom.focus({ preventScroll: true });
    });
    slider.addEventListener("input", () => jumpLightboxTo(Number(slider.value) - 1));
    input.addEventListener("change", () => {
      if (!input.value) input.value = state.lightboxIndex + 1;
      else jumpLightboxTo(Number(input.value) - 1);
    });
    input.addEventListener("keydown", event => {
      if (event.key === "Enter") input.blur();
    });
    els.lightboxRestartBtn.addEventListener("click", () => jumpLightboxTo(0));
    if (!proLightbox) {
      els.lightboxZoom.addEventListener("click", () => setReaderZoom(!els.lightboxMedia.classList.contains("is-zoomed")));
    }
    window.addEventListener("resize", () => {
      if (!els.lightbox.hidden) sizeReaderImage();
      updateBackToTopVisibility();
    });
  }

  function renderLightboxItem() {
    const items = state.lightboxItems;
    if (!items.length) return;
    const item = items[state.lightboxIndex];
    const multi = items.length > 1;
    const isCutout = Boolean(item.isCutout);
    const isComic = state.lightboxSource === "comic";

    els.lightboxPrev.hidden = !multi;
    els.lightboxNext.hidden = !multi;
    els.lightboxPrev.disabled = isComic && state.lightboxIndex === 0;
    els.lightboxNext.disabled = isComic && state.lightboxIndex === items.length - 1;
    els.lightboxBgToggle.hidden = !isCutout;
    els.lightboxMedia.classList.toggle("is-cutout", isCutout);
    els.lightboxMedia.classList.toggle("is-checker", isCutout && state.lightboxBgMode === "checker");

    els.lightboxBgToggle.querySelectorAll("[data-lbbg]").forEach((btn) => {
      selectTab(btn, btn.dataset.lbbg === state.lightboxBgMode);
    });

    els.lightboxImage.alt = item.alt;
    const hasImage = isBundled(item.variant?.file || item.src);
    els.readerTitle.textContent = isComic ? item.title : hasImage ? "高清预览" : "作品索引";
    els.lightboxZoom.hidden = !hasImage;
    els.lightboxCaption.textContent = item.caption;
    if (!isComic && item.sourceUrl) {
      const link = document.createElement("a");
      link.href = item.sourceUrl;
      link.rel = "noopener noreferrer";
      link.target = "_blank";
      link.textContent = "作品出处 ↗";
      els.lightboxCaption.appendChild(link);
    } else if (!isComic && isOriginalSiteCreator(item.creator || item.variant?.creator)) {
      els.lightboxCaption.append(" · 本站原创企划");
    } else if (!isComic && !hasImage) {
      els.lightboxCaption.append(" · 暂无公开链接");
    }

    els.lightboxComicControls.hidden = !isComic || !multi;
    if (isComic) {
      const page = state.lightboxIndex + 1;
      const progress = item.episode
        ? `第 ${item.episode} 话 / 共 ${els.episodeSelect.length} 话 · ${page - item.chapter.start} / ${item.chapter.count} 页`
        : `第 ${page} / ${items.length} 页`;
      els.lightboxCaption.textContent = progress;
      const credit = document.createElement(item.sourceUrl ? "a" : "span");
      if (item.sourceUrl) {
        credit.href = item.sourceUrl;
        credit.target = "_blank";
        credit.rel = "noopener noreferrer";
      }
      const source = /pixiv\.net\//i.test(item.sourceUrl) ? "Pixiv 原帖" : "作品出处";
      credit.textContent = item.creator + (item.sourceUrl ? ` · ${source} ↗` : "");
      els.lightboxCaption.appendChild(credit);
      els.episodeSelect.value = String(item.chapter.start);
      els.lightboxPageSlider.value = els.lightboxPageInput.value = String(page);
      els.lightboxPageSlider.style.setProperty("--progress", `${100 * page / items.length}%`);
      els.lightboxPageSlider.setAttribute("aria-valuetext", progress);
      els.lightboxRestartBtn.disabled = page === 1;
      if (state.lightboxComicId) saveComicPage(state.lightboxComicId, state.lightboxIndex, items.length);
    }

    const updateDownloadLink = (stage, src) => {
      if (!els.lightboxDownload) return;
      const canDownload = Boolean(src && stage !== "placeholder" && stage !== "remoteUrl");
      els.lightboxDownload.hidden = !canDownload;
      if (canDownload) {
        els.lightboxDownload.href = encodeRelativeAsset(src);
        const base = src.split("/").pop() || "ai-atlas-image.webp";
        els.lightboxDownload.setAttribute("download", base);
      }
    };

    if (item.variant) {
      applyImageFallback(els.lightboxImage, item.variant, Boolean(item.useCutout), false, (stage, src) => {
        if (isCutout && (stage === "file" || stage === "remoteUrl" || stage === "placeholder")) {
          els.lightboxMedia.classList.remove("is-cutout");
        }
        updateDownloadLink(stage, src);
      });
    } else {
      const variant = state.cutoutMap.get(item.src) || { file: item.src };
      applyImageFallback(els.lightboxImage, variant, true, false, updateDownloadLink);
    }

    artworkLibrary?.onItem(item);
    if (proLightbox) {
      proLightbox.onItemRendered(items, state.lightboxIndex, item);
    }

    if (els.lightboxCompareBtn && compareCtrl) {
      const canCompare = Boolean(item.variant && isBundled(item.variant.file));
      els.lightboxCompareBtn.hidden = !canCompare;
      if (canCompare) {
        const wid = item.workId || item.variant.workId || item.variant.file;
        const active = compareCtrl.has(wid);
        els.lightboxCompareBtn.dataset.compareWork = wid;
        els.lightboxCompareBtn.dataset.compareLabel = "加入对比";
        els.lightboxCompareBtn.setAttribute("aria-pressed", String(active));
        els.lightboxCompareBtn.textContent = active ? "已在对比栏" : "加入对比";
      }
    }
  }

  function openLightboxWithItems(items, startIndex, source, comicId) {
    if (!items || !items.length) return;
    const wasHidden = els.lightbox.hidden;
    if (wasHidden && document.activeElement && document.activeElement !== document.body) {
      state.lightboxTriggerEl = document.activeElement;
    }
    if (source === "comic") prepareComicControls(items);
    state.lightboxItems = items;
    state.lightboxIndex = Math.max(0, Math.min(items.length - 1, Math.trunc(startIndex || 0)));
    state.lightboxSource = source || null;
    state.lightboxComicId = source === "comic" ? (comicId || null) : null;
    state.lightboxBgMode = "float";
    els.lightbox.hidden = false;
    syncDialogState();
    setReaderZoom(false);
    renderLightboxItem();
    requestAnimationFrame(() => {
      if (!els.lightbox.hidden && els.closeLightbox && typeof els.closeLightbox.focus === "function") {
        els.closeLightbox.focus({ preventScroll: true });
      }
    });
    syncUrlState(!wasHidden && source === "artworks");
  }

  function openModalLightbox() {
    if (!state.activeChar) return;
    const c = state.activeChar;
    const total = state.activeVariants.length;
    const items = state.activeVariants.map((v, idx) => {
      const useCutout = Boolean(v.cutoutFile) && state.bgMode === "cutout";
      const suffix = total > 1 ? `（${idx + 1} / ${total}）` : "";
      return {
        workId: v.workId,
        variant: v,
        character: c,
        artType: v.artType,
        tags: v.tags,
        width: v.width,
        height: v.height,
        creator: v.creator,
        license: v.license || v.licenseNote || "",
        sourceUrl: v.originalSource || v.sourceUrl,
        useCutout,
        isCutout: useCutout,
        alt: `${c.name} ${v.label}`,
        caption: `${c.name} · ${v.label} · ${v.creator}${suffix}`
      };
    });
    openLightboxWithItems(items, state.activeVariantIndex, "modal");
  }

  function jumpLightboxTo(targetIdx) {
    const len = state.lightboxItems.length;
    if (!len) return;
    const clamped = Math.max(0, Math.min(len - 1, Math.trunc(targetIdx)));
    if (clamped === state.lightboxIndex) {
      if (els.lightboxPageInput) els.lightboxPageInput.value = String(clamped + 1);
      return;
    }
    state.lightboxIndex = clamped;
    if (state.lightboxSource === "modal" && state.activeChar) {
      state.activeVariantIndex = state.lightboxIndex;
      renderModalVariant();
    } else if (state.lightboxSource === "charpage" && characterPage?.getActiveCharacter()) {
      const lbWorkId = state.lightboxItems[state.lightboxIndex]?.workId;
      if (lbWorkId) characterPage.selectWorkById(lbWorkId, false);
    }
    renderLightboxItem();
    syncUrlState(true);
  }

  function stepLightbox(delta) {
    const len = state.lightboxItems.length;
    if (len <= 1) return;
    const next = state.lightboxIndex + delta;
    jumpLightboxTo(state.lightboxSource === "comic" ? next : (next + len) % len);
  }

  function closeLightbox() {
    const wasArtwork = state.lightboxSource === "artworks";
    if (document.fullscreenElement === els.lightbox) {
      document.exitFullscreen?.().catch(() => {});
    }
    artworkLibrary?.cleanup();
    if (proLightbox) proLightbox.cleanup();
    els.lightbox.hidden = true;
    syncDialogState();
    els.lightboxImage.removeAttribute("src");
    state.lightboxItems = [];
    state.lightboxSource = null;
    state.lightboxComicId = null;
    if (els.lightboxComicControls) els.lightboxComicControls.hidden = true;
    if (wasArtwork && !state.suppressUrlSync && history.state?.readerFrom) {
      // The list is still mounted. Pop only an entry we created ourselves.
      lastRoute = history.state.readerFrom;
      history.back();
    } else {
      syncUrlState(wasArtwork);
    }
    const trigger = state.lightboxTriggerEl;
    state.lightboxTriggerEl = null;
    if (state.suppressUrlSync) return;
    const target = trigger?.isConnected && trigger.getClientRects().length ? trigger
      : !els.detailModal.hidden ? els.closeModal : document.querySelector("[data-view].is-active");
    target?.focus({ preventScroll: true });
  }

  // ---- Focus, scroll & events ----

  function updateBackToTopVisibility() {
    if (!els.backToTop) return;
    const visible = window.scrollY > window.innerHeight;
    els.backToTop.classList.toggle("is-visible", visible);
    els.backToTop.setAttribute("aria-hidden", String(!visible));
    els.backToTop.tabIndex = visible ? 0 : -1;
  }

  function activeDialog() {
    const compareModal = document.getElementById("compareModal");
    return [els.lightbox, compareModal, els.videoModal, els.contributeModal, els.detailModal].find(dialog => dialog && !dialog.hidden);
  }

  function syncDialogState() {
    const current = activeDialog();
    const compareModal = document.getElementById("compareModal");
    document.body.style.overflow = current ? "hidden" : "";
    for (const element of [
      els.header, document.querySelector("main"), document.querySelector("footer"),
      els.backToTop, els.detailModal, els.contributeModal, els.videoModal, compareModal
    ]) {
      if (element) element.inert = Boolean(current && element !== current);
    }
  }

  function handleDialogTab(event, dialog) {
    const focusable = [...dialog.querySelectorAll("button, a[href], input, select, summary, [tabindex]")]
      .filter(el => !el.disabled && el.tabIndex >= 0 && el.getClientRects().length);
    const first = focusable[0];
    const last = focusable.at(-1);
    if (!first) return;
    if (!dialog.contains(document.activeElement) || document.activeElement === (event.shiftKey ? first : last)) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
    }
  }

  function resetCharacterFilters() {
    state.galleryArt = "all";
    if (TAX) state.tagFilters = TAX.emptyTagFilters();
    state.onlyNeedsReview = false;
    state.origin = state.category = state.lineage = "all";
    state.favoritesOnly = false;
  }

  function resetFilters(allTabs = false) {
    state.query = "";
    if (allTabs || state.view === "gallery") resetCharacterFilters();
    if ((allTabs || state.view === "artworks") && artworkGallery) {
      artworkGallery.resetFilters();
    }
    if (allTabs || ["couples", "videos", "memes", "comics", "derivatives"].includes(state.view)) {
      state.mediaChar = state.mediaStyle = state.mediaOrigin = "all";
    }
    state.expandedGroups.clear();
  }

  function bindEvents() {
    if ("ResizeObserver" in window) {
      new ResizeObserver(() => {
        els.hubView.style.setProperty("--atlas-header-height", els.header.offsetHeight + "px");
        updateSearchNavigation();
      }).observe(els.header);
    }
    window.addEventListener("storage", event => {
      if (event.key !== FAVORITES_KEY && event.key !== null) return;
      try { readCharacterFavorites(); } catch { return; }
      if (state.activeChar) syncFavoriteButton(els.modalFavorite, state.activeChar);
      document.querySelectorAll("[data-favorite-char]").forEach(btn => {
        const c = state.charMap.get(btn.dataset.favoriteChar);
        if (c) syncFavoriteButton(btn, c);
      });
      if (state.view === "gallery" && state.favoritesOnly) render(false);
    });

    window.addEventListener("scroll", () => {
      els.header.classList.toggle("is-scrolled", window.scrollY > 8);
      updateBackToTopVisibility();
      updateSearchNavigation();
    }, { passive: true });

    if (els.backToTop) {
      els.backToTop.addEventListener("click", () => window.scrollTo({ top: 0 }));
      updateBackToTopVisibility();
    }

    if (els.themeToggleBtn) {
      els.themeToggleBtn.addEventListener("click", () => {
        const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
        setTheme(next);
        try { localStorage.setItem(THEME_KEY, next); } catch { /* session only */ }
      });
    }

    els.brandHome.addEventListener("click", (e) => {
      e.preventDefault();
      if (!els.lightbox.hidden) closeLightbox();
      if (els.videoModal && !els.videoModal.hidden) closeVideoModal();
      if (!els.detailModal.hidden) closeModal();
      if (els.contributeModal && !els.contributeModal.hidden) closeContributeModal();
      resetFilters();
      state.hubSection = "overview";
      switchView("hub");
      window.scrollTo({ top: 0 });
    });

    document.querySelectorAll("[data-view]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (btn.dataset.view === "hub") state.hubSection = "overview";
        switchView(btn.dataset.view);
        window.scrollTo({ top: 0, behavior: "instant" });
      });
    });

    for (const button of els.hubTabs.children) {
      button.onclick = () => {
        state.query = "";
        state.hubSection = button.dataset.hub;
        state.expandedGroups.clear();
        render();
      };
    }

    for (const button of els.originTabs.children) {
      button.onclick = () => {
        state.origin = button.dataset.origin;
        render();
      };
    }

    els.categorySelect.addEventListener("change", () => {
      state.category = els.categorySelect.value;
      render();
    });

    els.lineageSelect.addEventListener("change", () => {
      state.lineage = els.lineageSelect.value;
      render();
    });

    els.favoriteFilter.onclick = () => {
      state.favoritesOnly = !state.favoritesOnly;
      render();
    };

    els.modalFavorite.onclick = () => toggleFavorite(state.activeChar);

    for (const button of els.densitySwitch.children) {
      button.onclick = () => {
        const mode = button.dataset.density;
        setGalleryMode(mode);
        if (mode !== "lineage") {
          try { localStorage.setItem(DENSITY_KEY, mode); } catch { /* session only */ }
        }
        render();
      };
    }

    els.bgModeToggle.querySelectorAll("[data-bgmode]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.bgMode = btn.dataset.bgmode;
        renderModalVariant();
        syncUrlState(true);
      });
    });

    const refreshSearch = debounce(() => render(), 90);
    function handleSearchInput(event) {
      if (event.isComposing || els.searchInput.value === state.query) return;
      state.query = els.searchInput.value;
      if (state.view === "artists") artistTimeline.selectDirectory();
      refreshSearch();
    }
    els.searchInput.addEventListener("input", handleSearchInput);
    els.searchInput.addEventListener("compositionend", handleSearchInput);

    els.mediaOriginSelect.addEventListener("change", () => {
      state.mediaOrigin = els.mediaOriginSelect.value;
      render();
    });

    els.mediaSortSelect.addEventListener("change", () => {
      state.mediaSort = els.mediaSortSelect.value;
      render();
    });

    els.mediaCharSelect.addEventListener("change", () => {
      state.mediaChar = els.mediaCharSelect.value;
      render();
    });

    if (els.memeLayoutSwitch) {
      for (const button of els.memeLayoutSwitch.children) {
        button.onclick = () => {
          const mode = button.dataset.memelayout;
          if (state.memeLayout === mode) return;
          setMemeLayout(mode);
          try { localStorage.setItem(MEME_LAYOUT_KEY, mode); } catch { /* session only */ }
          if (state.view === "memes") render(false);
        };
      }
    }

    if (els.randomCharBtn) {
      els.randomCharBtn.addEventListener("click", openRandomCharacter);
    }

    const stepModalVariant = (delta) => {
      const len = state.activeVariants.length;
      if (len <= 1) return;
      state.activeVariantIndex = (state.activeVariantIndex + delta + len) % len;
      renderModalVariant();
      syncUrlState(true);
    };
    els.prevVariantBtn?.addEventListener("click", (e) => {
      e.stopPropagation();
      stepModalVariant(-1);
    });
    els.nextVariantBtn?.addEventListener("click", (e) => {
      e.stopPropagation();
      stepModalVariant(1);
    });

    // Touch swipe on modal artwork frame switches variants cleanly.
    let modalSwipeX = 0;
    let modalSwipeY = 0;
    let modalSwipeActive = false;
    els.artworkFrame.addEventListener("touchstart", (e) => {
      if (!e.touches || e.touches.length !== 1 || state.activeVariants.length <= 1) {
        modalSwipeActive = false;
        return;
      }
      modalSwipeX = e.touches[0].clientX;
      modalSwipeY = e.touches[0].clientY;
      modalSwipeActive = true;
    }, { passive: true });
    els.artworkFrame.addEventListener("touchend", (e) => {
      if (!modalSwipeActive || !e.changedTouches || e.changedTouches.length !== 1) {
        modalSwipeActive = false;
        return;
      }
      modalSwipeActive = false;
      const dx = e.changedTouches[0].clientX - modalSwipeX;
      const dy = e.changedTouches[0].clientY - modalSwipeY;
      if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy)) {
        stepModalVariant(dx < 0 ? 1 : -1);
      }
    }, { passive: true });

    const clear = () => {
      resetFilters();
      render();
      els.searchInput.focus({ preventScroll: true });
    };
    els.resetFilters.onclick = clear;
    document.getElementById("emptyReset").onclick = clear;

    if (els.shareCharBtn) {
      els.shareCharBtn.addEventListener("click", async () => {
        if (!state.activeChar) return;
        const shareUrlObj = new URL(location.pathname, location.href);
        const character = state.activeChar;
        const variant = state.activeVariants[state.activeVariantIndex];
        const params = new URLSearchParams({ char: character.id });
        writeVariantParams(params);
        shareUrlObj.hash = params.toString();
        const offline = location.protocol === "file:";
        const copied = await copyTextToClipboard(offline ? "index.html" + shareUrlObj.hash : shareUrlObj.href);
        if (state.activeChar !== character || state.activeVariants[state.activeVariantIndex] !== variant) return;
        if (copied) {
          els.shareCharBtn.textContent = "已复制链接";
          els.shareCharBtn.classList.add("is-copied");
          showToast(offline ? "已复制相对链接，需配合图谱文件打开" : `已复制 ${state.activeChar.name} 的分享链接`);
          if (shareBtnTimer) clearTimeout(shareBtnTimer);
          shareBtnTimer = setTimeout(() => {
            if (els.shareCharBtn) {
              els.shareCharBtn.textContent = "复制分享链接";
              els.shareCharBtn.classList.remove("is-copied");
            }
            shareBtnTimer = null;
          }, 1800);
        } else {
          showToast("复制失败，请重试");
        }
      });
    }

    els.openCharPageBtn?.addEventListener("click", () => {
      if (!state.activeChar) return;
      const v = state.activeVariants[state.activeVariantIndex];
      const origIdx = Math.max(0, state.activeChar.variants.indexOf(v));
      openCharacterFullPage(state.activeChar, {
        variantIndex: origIdx,
        bgMode: state.bgMode,
        formNodeId: state.modalFormNode
      });
    });

    els.modalCompareBtn?.addEventListener("click", (e) => {
      e.stopPropagation();
      if (!state.activeChar || !compareCtrl) return;
      const v = state.activeVariants[state.activeVariantIndex];
      if (!v) return;
      compareCtrl.toggle({ character: state.activeChar, variant: v, workId: v.workId });
    });

    els.lightboxCompareBtn?.addEventListener("click", () => {
      const cur = state.lightboxItems[state.lightboxIndex];
      if (!cur?.variant || !compareCtrl) return;
      compareCtrl.toggle({
        character: cur.character || state.activeChar || null,
        variant: cur.variant,
        workId: cur.workId || cur.variant.workId
      });
    });

    els.closeModal.addEventListener("click", closeModal);
    els.detailModal.addEventListener("click", (e) => {
      if (e.target === els.detailModal) closeModal();
    });

    function openContributeModal() {
      if (!els.contributeModal) return;
      state.contributeTriggerEl = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      els.contributeModal.hidden = false;
      syncDialogState();
      els.closeContributeModal?.focus();
    }

    function closeContributeModal() {
      if (!els.contributeModal || els.contributeModal.hidden) return;
      els.contributeModal.hidden = true;
      syncDialogState();
      if (state.contributeTriggerEl && typeof state.contributeTriggerEl.focus === "function") {
        state.contributeTriggerEl.focus();
      }
      state.contributeTriggerEl = null;
    }

    els.openContributeBtn?.addEventListener("click", openContributeModal);
    els.closeContributeModal?.addEventListener("click", closeContributeModal);
    els.contributeModal?.addEventListener("click", (e) => {
      if (e.target === els.contributeModal) closeContributeModal();
    });
    els.closeVideoModal?.addEventListener("click", () => closeVideoModal());
    els.videoModal?.addEventListener("click", (e) => {
      if (e.target === els.videoModal) closeVideoModal();
    });
    els.videoModalPrev?.addEventListener("click", () => stepVideoModal(-1));
    els.videoModalNext?.addEventListener("click", () => stepVideoModal(1));
    els.shareVideoBtn?.addEventListener("click", async () => {
      const item = state.videoList[state.videoIndex];
      if (!item) return;
      const shareUrlObj = new URL(location.pathname, location.href);
      const params = new URLSearchParams({ tab: "videos", video: item.id });
      shareUrlObj.hash = params.toString();
      const offline = location.protocol === "file:";
      const copied = await copyTextToClipboard(offline ? "index.html" + shareUrlObj.hash : shareUrlObj.href);
      if (copied) {
        els.shareVideoBtn.textContent = "已复制链接";
        els.shareVideoBtn.classList.add("is-copied");
        showToast(offline ? "已复制相对视频链接" : `已复制视频《${item.title}》的分享链接`);
        if (videoShareTimer) clearTimeout(videoShareTimer);
        videoShareTimer = setTimeout(() => {
          if (els.shareVideoBtn) {
            els.shareVideoBtn.textContent = "复制分享链接";
            els.shareVideoBtn.classList.remove("is-copied");
          }
          videoShareTimer = null;
        }, 1800);
      } else {
        showToast("复制失败，请重试");
      }
    });

    els.copyContributeTemplateBtn?.addEventListener("click", async () => {
      const copied = await copyTextToClipboard(CONTRIBUTE_TEMPLATE);
      if (copied) {
        els.copyContributeTemplateBtn.textContent = "已复制";
        els.copyContributeTemplateBtn.classList.add("is-copied");
        showToast("已复制投稿格式模板");
        if (contributeCopyTimer) clearTimeout(contributeCopyTimer);
        contributeCopyTimer = setTimeout(() => {
          if (els.copyContributeTemplateBtn) {
            els.copyContributeTemplateBtn.textContent = "一键复制投稿格式模板";
            els.copyContributeTemplateBtn.classList.remove("is-copied");
          }
          contributeCopyTimer = null;
        }, 1800);
      } else {
        showToast("复制失败，请手动选中上方模板复制");
      }
    });

    bindReaderControls();
    els.openLightbox.addEventListener("click", openModalLightbox);
    els.modalImage.addEventListener("click", openModalLightbox);
    els.modalImage.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        openModalLightbox();
      }
    });
    els.lightboxPrev.addEventListener("click", () => stepLightbox(-1));
    els.lightboxNext.addEventListener("click", () => stepLightbox(1));
    els.closeLightbox.addEventListener("click", closeLightbox);
    if (!proLightbox) {
      els.lightboxBgToggle.querySelectorAll("[data-lbbg]").forEach((btn) => {
        btn.addEventListener("click", () => {
          state.lightboxBgMode = btn.dataset.lbbg;
          renderLightboxItem();
        });
      });
      els.lightbox.addEventListener("click", (e) => {
        if (e.target === els.lightbox || (e.target === els.lightboxMedia && !els.lightboxMedia.classList.contains("is-zoomed"))) {
          closeLightbox();
        }
      });
    }

    window.addEventListener("keydown", (e) => {
      if (document.getElementById("workLibrary")?.open) return;
      if (e.altKey || e.ctrlKey || e.metaKey || e.isComposing || e.defaultPrevented || !(e.target instanceof Element)) return;
      const dialog = activeDialog();
      if (e.key === "Tab" && dialog) return handleDialogTab(e, dialog);
      if (e.key === "/" && !dialog && !e.target.matches("input, textarea, select, [contenteditable]")) {
        e.preventDefault();
        els.searchInput.focus();
        els.searchInput.select();
        return;
      }
      const tabs = e.target.closest('[role="tablist"]');
      if (tabs && ["ArrowRight", "ArrowLeft", "Home", "End"].includes(e.key)) {
        e.preventDefault();
        const buttons = [...tabs.querySelectorAll('[role="tab"]:not([hidden])')];
        const delta = e.key === "ArrowRight" ? 1 : -1;
        const index = e.key === "Home" ? 0 : e.key === "End" ? buttons.length - 1 :
          (buttons.indexOf(e.target) + delta + buttons.length) % buttons.length;
        buttons[index]?.click();
        buttons[index]?.focus({ preventScroll: true });
        return;
      }
      if (e.key === "Escape") {
        if (!els.lightbox.hidden) closeLightbox();
        else if (compareCtrl && compareCtrl.isOpen()) compareCtrl.closeModal();
        else if (els.videoModal && !els.videoModal.hidden) closeVideoModal();
        else if (els.contributeModal && !els.contributeModal.hidden) closeContributeModal();
        else if (!els.detailModal.hidden) closeModal();
      } else if ((e.key === "z" || e.key === "Z") && !els.lightbox.hidden && !els.lightboxZoom.hidden) {
        if (!e.target.matches("input, textarea, select")) {
          e.preventDefault();
          const isZoomed = proLightbox
            ? proLightbox.getScale() > 1.05
            : els.lightboxMedia.classList.contains("is-zoomed");
          setReaderZoom(!isZoomed);
        }
      } else if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
        const tag = e.target && e.target.tagName ? e.target.tagName.toUpperCase() : "";
        if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
        const delta = e.key === "ArrowRight" ? 1 : -1;
        if (!els.lightbox.hidden) {
          if (state.lightboxItems.length > 1) {
            e.preventDefault();
            stepLightbox(delta);
          }
        } else if (els.videoModal && !els.videoModal.hidden) {
          if (state.videoList.length > 1) {
            e.preventDefault();
            stepVideoModal(delta);
          }
        } else if (!els.detailModal.hidden && state.activeChar) {
          const len = state.activeVariants.length;
          if (len > 1) {
            e.preventDefault();
            state.activeVariantIndex = (state.activeVariantIndex + delta + len) % len;
            renderModalVariant();
            if (els.variantStrip.contains(e.target)) els.variantStrip.querySelector(".is-active")?.focus();
            syncUrlState(true);
          }
        }
      }
    });
  }

  // ---- URL restore & contribution gaps ----

  function restoreFromUrl() {
    if (!state.data || lastRoute === location.href) return;
    const hash = new URLSearchParams(location.hash.slice(1));
    const params = hash.size ? hash : new URLSearchParams(location.search);
    const find = (list, key) => list?.find(item => item.id.toLowerCase() === params.get(key)?.toLowerCase());
    let character = find(state.data.characters, "char");
    let requestedWorkId = (!params.has("media") && params.get("work")) ? params.get("work") : null;
    let variantIndex = Number(params.get("variant")) - 1;

    if (character && requestedWorkId) {
      const byWork = character.variants.findIndex(v => v.workId === requestedWorkId);
      if (byWork >= 0) variantIndex = byWork;
    }

    if (character?.id === "azure" && !character.variants[variantIndex]) {
      const file = [null, "assets/images/infra-group.png", "assets/images/groups/bilibili-1281244437288058884.webp"][variantIndex];
      const windows = state.charMap.get("windows");
      const moved = file && windows?.variants.findIndex(v => v.file === file);
      if (moved != null && moved >= 0) {
        character = windows;
        variantIndex = moved;
      }
    }

    const comic = find(state.data.comics, "comic");
    const cp = find(state.data.couples, "cp");
    const video = find(state.data.videos, "video");
    const page = Number(params.get("page"));
    const pageIndex = Number.isInteger(page) && page > 0 ? page - 1 : undefined;
    const rawTab = params.get("tab") || params.get("view") ||
      (video ? "videos" : comic ? "comics" : cp ? "couples" : character ? "gallery" : "hub");
    const scroll = history.state?.scroll;

    state.suppressUrlSync = true;
    try {
      if (!els.lightbox.hidden) closeLightbox();
      if (els.videoModal && !els.videoModal.hidden) closeVideoModal(true);
      if (!els.detailModal.hidden) closeModal();

      state.query = params.get("q") || "";

      // Support direct stable workId links (#work=art-xxxxxxxxxx) without breaking media work links.
      if (!character && requestedWorkId) {
        for (const c of state.data.characters) {
          const hitIdx = c.variants.findIndex(v => v.workId === requestedWorkId);
          if (hitIdx >= 0) {
            character = c;
            variantIndex = hitIdx;
            break;
          }
        }
      }

      const effectiveTab = rawTab === "character" && !character ? "gallery" : rawTab;
      const isGalleryRoute = effectiveTab === "gallery" || effectiveTab === "lineage";

      // Strict per-tab filter isolation: only restore character-gallery params on gallery/lineage routes.
      if (isGalleryRoute) {
        state.favoritesOnly = params.get("saved") === "1";
        state.galleryArt = artNames.has(params.get("art")) ? params.get("art") : "all";
        if (TAX) {
          state.tagFilters = TAX.parseTagFilters(params.get("tags") || "");
          state.onlyNeedsReview = params.get("review") === "1";
          if (TAX.countActiveTags(state.tagFilters) > 0) state.tagFiltersOpen = true;
        }
        const origin = params.get("origin");
        state.origin = ["all", "zipzippipe", "fuzhu", "community"].includes(origin) ? origin : "all";
        const category = params.get("category");
        state.category = ["all", "core-llm", "multimodal", "dev-tools"].includes(category) ? category : "all";
        const lineage = params.get("lineage");
        state.lineage = [...els.lineageSelect.options].some(o => o.value === lineage) ? lineage : "all";
      }

      const hubSec = params.get("hub");
      if (effectiveTab === "hub") {
        state.hubSection = HUB_SECTIONS.has(hubSec) ? hubSec : "overview";
        if (homeCurations) {
          homeCurations.state.activeCurationId = state.hubSection === "curations" ? (params.get("curation") || null) : null;
        }
      }

      if (effectiveTab === "artworks" && artworkGallery) {
        artworkGallery.readUrlParams(params);
        artworkGallery.prepareScrollRestore();
      }

      if (effectiveTab === "artists" && artistTimeline) {
        const sub = params.get("sub");
        const targetArtist = params.get("artist");
        if (sub === "timeline") {
          artistTimeline.state.subView = "timeline";
          artistTimeline.state.activeArtist = null;
          if (params.get("tchar")) artistTimeline.state.timelineCharId = params.get("tchar");
        } else if (targetArtist) {
          artistTimeline.openArtistProfile(targetArtist, false);
        } else {
          artistTimeline.selectDirectory();
        }
      }

      if (effectiveTab === "character" && character && characterPage) {
        characterPage.openCharacterPage(character, {
          workId: requestedWorkId || undefined,
          variantIndex: Number.isInteger(variantIndex) && variantIndex >= 0 ? variantIndex : character.leadIndex,
          bgMode: params.get("bg") === "original" ? "original" : "cutout",
          formNodeId: params.get("form") || null,
          galleryFilter: params.get("cfilter") || "all",
          artistFilter: params.get("cartist") || "all"
        });
      }

      switchView(effectiveTab, {
        cpId: cp?.id,
        hubSection: state.hubSection,
        mediaChar: params.get("mediaChar") || "all",
        mediaStyle: params.get("mediaStyle") || (effectiveTab === "realistic3d" ? "真人写实定妆" : "all"),
        mediaOrigin: params.get("mediaOrigin") || "all",
        mediaSort: params.get("sort") === "views" ? "views" : "latest"
      });

      if (character && effectiveTab !== "character") openModal(character, variantIndex, params.get("bg") === "original" ? "original" : "cutout",
        params.get("kind") || "all", params.get("artist") || "all", params.get("form") || null);
      if (video) {
        const videoList = getFilteredSectionItems("videos");
        const vIdx = videoList.indexOf(video);
        openVideoModal(vIdx >= 0 ? videoList : [video], Math.max(0, vIdx));
      } else if (comic) {
        openComicLightbox(comic, pageIndex);
      } else if (cp && hash.has("cp")) {
        openCoupleLightbox(cp, pageIndex);
      } else if (character && params.has("zoom")) {
        openModalLightbox();
      } else if (params.has("preview") && (effectiveTab === "artworks" || effectiveTab === "hub")) {
        const workId = params.get("preview");
        const list = effectiveTab === "artworks" ? artworkGallery.state.filtered
          : artworkGallery.searchCatalog(searchWords()).items;
        const index = list.findIndex(item => item.workId === workId);
        // A library or related-work link can point outside the current search.
        const items = index >= 0 ? list : artworkGallery.state.catalog.filter(item => item.workId === workId);
        if (items.length) artworkGallery.openItemInLightbox(items, Math.max(index, 0), {
          restoring: true, original: params.get("previewBg") === "original"
        });
      } else if (params.has("work") && params.has("media")) {
        const section = params.get("media");
        if (["memes", "derivatives", "realistic3d"].includes(section)) {
          const sourceList = section === "memes"
            ? (state.data.memes || [])
            : state.combinedDerivatives.filter(item => item._sourceSection === section);
          const items = character
            ? sourceList.filter(item => getMediaCharacterIds(item).includes(character.id))
            : sourceList;
          const index = items.findIndex(item => item.id === params.get("work"));
          if (index >= 0) {
            if (items[index].images?.length > 1) openItemImagesLightbox(items[index], section, pageIndex ?? 0);
            else openMediaLightbox(items, index, section);
          }
        }
      }

      if (effectiveTab !== "artworks" && Number.isFinite(scroll)) {
        window.scrollTo({ top: scroll, behavior: "instant" });
      } else if (cp && !character) {
        highlightAndScrollCard(document.getElementById(`couple-${cp.id}`));
      }
    } finally {
      state.suppressUrlSync = false;
    }
    syncUrlState(true);
  }

  function renderContributionGaps(characters) {
    const list = document.getElementById("contributeGaps");
    const archived = new Map(characters.map(c => [c.id.toLowerCase(), c]));
    const targetedOriginalGaps = [
      ["cursor", "Cursor 娘", "已收录两款单人图，继续征集画师发布的公开白底单人原画与三视图。"],
      ["nvidia", "NVIDIA 娘", "已有自制及社区单人版，继续征集 ZipZipPipe 系高清单人立绘原帖。"],
      ["trae", "Trae 娘", "已有单人图与社区桌宠，继续征集独立画师发布的高清单人原图。"],
      ["sora", "Sora 娘", "已有自制单人立绘，征集画师公开发布的独立设定原画。"],
      ["docker", "Docker 娘", "已有船长版与贺图补绘，继续征集独立单人原画或与 DeepSeek 的双人同框。"]
    ];
    const unarchivedCandidates = [
      ["windsurf", "Windsurf 娘", "征集 AI 编程工具角色设定与单人立绘。"],
      ["vidu", "Vidu 娘", "征集视频生成模型角色设定与单人立绘。"],
      ["manus", "Manus 娘", "征集通用 AI 智能体角色设定与单人立绘。"],
      ["ollama", "Ollama 娘", "征集本地模型运行工具角色设定与单人立绘。"],
      ["seedream", "即梦 Seedream 娘", "征集图像生成模型角色设定与单人立绘。"]
    ];
    list.replaceChildren();
    for (const [id, name, desc] of targetedOriginalGaps) {
      const targetChar = archived.get(id);
      if (!targetChar) continue;
      const item = document.createElement("li");
      item.className = "contribute-gap-item";
      const titleRow = document.createElement("div");
      titleRow.className = "contribute-gap-title";
      const strong = document.createElement("strong");
      strong.textContent = name;
      const note = document.createElement("span");
      note.className = "gap-status is-high";
      note.textContent = "征集原画";
      titleRow.append(strong, note);
      const p = document.createElement("p");
      p.textContent = desc;
      const jump = document.createElement("button");
      jump.type = "button";
      jump.className = "contribute-gap-jump";
      jump.textContent = "查看现存档案 ›";
      jump.addEventListener("click", () => {
        if (els.contributeModal && !els.contributeModal.hidden) {
          els.contributeModal.hidden = true;
          syncDialogState();
        }
        openModal(targetChar);
      });
      item.append(titleRow, p, jump);
      list.append(item);
    }
    for (const [id, name, desc] of unarchivedCandidates) {
      if (archived.has(id)) continue;
      const item = document.createElement("li");
      item.className = "contribute-gap-item";
      const titleRow = document.createElement("div");
      titleRow.className = "contribute-gap-title";
      const strong = document.createElement("strong");
      strong.textContent = name;
      const note = document.createElement("span");
      note.className = "gap-status";
      note.textContent = "待建档";
      titleRow.append(strong, note);
      const p = document.createElement("p");
      p.textContent = desc;
      item.append(titleRow, p);
      list.append(item);
    }
    list.closest("section").hidden = !list.childElementCount;
  }

  async function init() {
    // An older, cached HTML shell may still reference unversioned app.js or miss new module hooks.
    // Refresh the document once, keeping the user's route and avoiding loops.
    if ((!els.galleryArtFilters || !els.galleryTagFilters || !els.artworksView || !els.characterPageView || !els.artistsView || !window.AtlasShared?.searchIndex || !window.AtlasTaxonomy || !window.AtlasArtworkGallery || !window.AtlasArtworkLibrary || !document.getElementById("workLibrary") || !window.AtlasLightboxPro || !window.AtlasCompare || !window.AtlasCharacterPage || !window.AtlasArtists || !window.AtlasRelationGraph || !window.AtlasHomeCurations) && /^https?:$/.test(location.protocol)) {
      const url = new URL(location.href);
      if (!url.searchParams.has("refresh")) {
        url.searchParams.set("refresh", Date.now());
        location.replace(url.href);
        return;
      }
    }
    restoreEarlyTheme();
    document.getElementById("cutoutCheckLink").hidden = !isLocalDevHost();
    document.querySelector(".edition-note").hidden = !publicEdition;
    document.getElementById("publicCredits").hidden = !publicEdition;
    document.getElementById("localCredits").hidden = publicEdition;
    try {
      const data = await loadData();
      if (publicEdition) (await window.atlasMediaReady)?.(data);
      state.data = { ...data, characters: data.characters.map(prepareCharacter) };
      state.data.characters.sort((a, b) => Number(isBundled(b.lead?.file)) - Number(isBundled(a.lead?.file)));
      state.data.memes?.sort((a, b) => Number(isBundled(b.file)) - Number(isBundled(a.file)));
      state.cutoutMap = new Map(state.data.characters.flatMap(c =>
        c.variants.filter(v => v.cutoutFile).map(v => [v.cutoutFile, v])
      ));
      state.zzpMilestones = collectZzpMilestones(state.data.characters);
      buildSearchIndexes(state.data);
      // The merged view copies each record, including its search index.
      state.combinedDerivatives = buildCombinedDerivatives(state.data);

      if (window.AtlasLightboxPro) {
        proLightbox = window.AtlasLightboxPro.createProLightbox({
          lightbox: els.lightbox,
          mediaEl: els.lightboxMedia,
          imgEl: els.lightboxImage,
          zoomBtn: els.lightboxZoom,
          actualSizeBtn: els.lightboxActualSize,
          fullscreenBtn: els.lightboxFullscreen,
          cutoutSwitchBtn: els.lightboxCutoutSwitch,
          bgToggleEl: els.lightboxBgToggle,
          customColorInput: els.lightboxCustomColor,
          zoomBadgeEl: els.lightboxZoomBadge,
          thumbRailEl: els.lightboxThumbRail,
          metaBarEl: els.lightboxMetaBar,
          artNames,
          applyImageFallback,
          encodeRelativeAsset,
          resolvePreferredHdSrc,
          showToast,
          onStep: (delta) => stepLightbox(delta),
          onJump: (idx) => jumpLightboxTo(idx),
          onClose: () => closeLightbox(),
          onSourceModeChange: () => {
            const cur = state.lightboxItems[state.lightboxIndex];
            if (!cur?.variant?.cutoutFile) return;
            cur.useCutout = !cur.useCutout;
            cur.isCutout = cur.useCutout;
            renderLightboxItem();
            if (state.lightboxSource === "artworks") syncUrlState(true);
          }
        });
      }

      if (window.AtlasCompare) {
        compareCtrl = window.AtlasCompare.createCompareController({
          artNames,
          illustrator,
          applyImageFallback,
          showToast,
          syncDialogState
        });
        window.AtlasCompare.createAddButton = compareCtrl.createAddButton;
      }

      if (window.AtlasArtists) {
        artistTimeline = window.AtlasArtists.createArtistTimelineController({
          viewEl: els.artistsView,
          toolbarEl: els.artistsToolbar,
          normalizeTerm,
          searchWords,
          applyImageFallback,
          copyTextToClipboard,
          showToast,
          syncUrlState,
          getCharacters: () => state.data.characters,
          getVideos: () => state.data.videos || [],
          updateSummary: (count, extra) => updateSummary(count, extra),
          onStateChange: () => {
            render();
            window.scrollTo({ top: 0, behavior: "instant" });
          },
          openCharacterPage: (ch) => openCharacterFullPage(ch),
          openCharacterVariant: (ch, vIdx) => openCharacterFullPage(ch, { variantIndex: vIdx, galleryFilter: "all", artistFilter: "all" }),
          openVideo: (vid) => openVideoModal([vid], 0),
          openArtistWork: (w) => {
            if (w.kind === "artworks" && w.character) {
              openCharacterFullPage(w.character, { variantIndex: w.variantIndex });
            } else if (w.kind === "videos" && w.item) {
              openVideoModal([w.item], 0);
            } else if (w.kind === "comics" && w.item) {
              openComicLightbox(w.item);
            } else if (w.kind === "couples" && w.item) {
              openCoupleLightbox(w.item, 0);
            } else if (w.item) {
              openMediaLightbox([w.item], 0, w.sourceSection || "memes");
            }
          }
        });
        artistTimeline.refresh(state.data);
        window.AtlasArtists.renderCharacterTimeline = artistTimeline.renderCharacterTimeline;
      }

      if (window.AtlasCharacterPage) {
        characterPage = window.AtlasCharacterPage.createCharacterPageController({
          viewEl: els.characterPageView,
          artNames,
          illustrator,
          icon,
          applyImageFallback,
          syncFavoriteButton,
          toggleFavorite,
          copyTextToClipboard,
          showToast,
          syncUrlState,
          onBack: () => switchView("gallery"),
          openArtist: (artistName) => openArtistView(artistName),
          openArtworkTag: (dimKey, val) => {
            if (artworkGallery && TAX) {
              artworkGallery.resetFilters();
              artworkGallery.state.tagFilters[dimKey] = [val];
              artworkGallery.state.tagFiltersOpen = true;
            }
            switchView("artworks");
          },
          findVideoByUrl: (url) => {
            const m = /BV[0-9A-Za-z]+/.exec(url || "");
            return m ? (state.data.videos || []).find(v => v.bvid === m[0]) : null;
          },
          openVideo: (vid) => openVideoModal([vid], 0),
          openVariantsLightbox: (c, list, idx, bgMode) => {
            const total = list.length;
            const lbItems = list.map((v, i) => {
              const useCutout = Boolean(v.cutoutFile) && bgMode === "cutout";
              return {
                workId: v.workId,
                variant: v,
                character: c,
                artType: v.artType,
                tags: v.tags,
                width: v.width,
                height: v.height,
                creator: v.creator,
                license: v.license || v.licenseNote || "",
                sourceUrl: v.originalSource || v.sourceUrl,
                useCutout,
                isCutout: useCutout,
                alt: `${c.name} ${v.label}`,
                caption: `${c.name} · ${v.label} · ${v.creator}（${i + 1} / ${total}）`
              };
            });
            openLightboxWithItems(lbItems, idx, "charpage");
          },
          renderRelatedBundle: (container, character) => {
            // Render peers, CPs, videos, and comics featuring this character.
            const company = d => d === "Google DeepMind" ? "Google" : d;
            const peers = state.data.characters
              .filter(c => c.id !== character.id && ((character.lineage && c.lineage === character.lineage) || (character.developer && company(c.developer) === company(character.developer))))
              .slice(0, 12);
            if (peers.length) {
              const h3 = document.createElement("h3");
              h3.textContent = `同系 / 同厂关联角色（${peers.length}）`;
              const row = document.createElement("div");
              row.className = "peer-chips";
              for (const peer of peers) {
                const chip = document.createElement("button");
                chip.type = "button";
                chip.className = "peer-chip";
                if (peer.lead) {
                  const av = document.createElement("img");
                  av.className = peer.lead.cutoutFile ? "peer-chip-avatar is-cutout" : "peer-chip-avatar";
                  av.alt = peer.name;
                  av.loading = "lazy";
                  applyImageFallback(av, peer.lead, true, true);
                  chip.appendChild(av);
                }
                const span = document.createElement("span");
                span.textContent = peer.name;
                chip.appendChild(span);
                chip.addEventListener("click", () => openCharacterFullPage(peer));
                row.appendChild(chip);
              }
              container.append(h3, row);
            }

            const relatedGroups = [
              ["couples", "关联 CP 与群像", state.data.couples || []],
              ["videos", "出镜 B 站视频", state.data.videos || []],
              ["comics", "关联同人漫画", state.data.comics || []]
            ];
            for (const [key, label, source] of relatedGroups) {
              const matched = source.filter(it => getMediaCharacterIds(it).includes(character.id));
              if (!matched.length) continue;
              const h3 = document.createElement("h3");
              h3.textContent = `${label}（${matched.length}）`;
              const grid = document.createElement("div");
              grid.className = "related-media-grid";
              for (let i = 0; i < matched.length; i++) {
                const item = matched[i];
                const card = document.createElement("button");
                card.type = "button";
                card.className = "related-media-card";
                const thumb = document.createElement("div");
                thumb.className = "related-media-thumb";
                const img = document.createElement("img");
                img.alt = item.title;
                img.loading = "lazy";
                const coverObj = key === "comics"
                  ? { file: item.cover || item.pages?.[0]?.file, thumbFile: item.coverThumb || item.pages?.[0]?.thumbFile }
                  : key === "couples"
                    ? { file: item.images?.[0], thumbFile: item.thumbFiles?.[0] || item.thumbFile }
                    : item;
                applyImageFallback(img, coverObj, false, true);
                thumb.appendChild(img);
                const info = document.createElement("div");
                info.className = "related-media-info";
                const t = document.createElement("span");
                t.className = "related-media-title";
                t.textContent = item.title;
                const s = document.createElement("span");
                s.className = "related-media-sub";
                s.textContent = item.creator || item.subtitle || item.styleType || "";
                info.append(t, s);
                card.append(thumb, info);
                card.addEventListener("click", () => {
                  if (key === "videos") openVideoModal(matched, i);
                  else if (key === "comics") openComicLightbox(item);
                  else openCoupleLightbox(item, 0);
                });
                grid.appendChild(card);
              }
              container.append(h3, grid);
            }
          }
        });
      }

      if (window.AtlasArtworkGallery) {
        artworkGallery = window.AtlasArtworkGallery.createController({
          viewEl: els.artworksView,
          toolbarEl: els.artworksToolbar,
          emptyState: els.emptyState,
          artNames,
          illustrator,
          isBundled,
          normalizeTerm,
          matchesArt,
          searchWords,
          applyImageFallback,
          renderArtFilters,
          syncUrlState,
          copyTextToClipboard,
          showToast,
          icon,
          openLightboxWithItems,
          openLibrary: window.AtlasArtworkLibrary ? () => artworkLibrary?.showLibrary() : null,
          confirmUnsave: id => artworkLibrary?.confirmUnsave(id),
          onUnsave: id => artworkLibrary?.removeFromFolders(id),
          getChar: (id) => state.charMap.get(id),
          openCharacter: (character, variantIdx) => {
            if (artworkGallery) artworkGallery.saveScrollPosition();
            openCharacterFullPage(character, { variantIndex: variantIdx });
          },
          isActiveView: () => state.view === "artworks",
          updateSummary: (count, extra) => updateSummary(count, extra)
        });
        artworkGallery.refreshCatalog(state.data.characters);
      }

      if (window.AtlasRelationGraph) {
        relationGraph = window.AtlasRelationGraph.createRelationGraphController({
          normalizeTerm,
          applyImageFallback,
          showToast,
          openCharacterPage: (ch) => openCharacterFullPage(ch),
          openEdgeWork: (w) => {
            if (w.kind === "couple" && w.item) openCoupleLightbox(w.item, 0);
            else if (w.kind === "video" && w.item) openVideoModal([w.item], 0);
            else if (w.kind === "comic" && w.item) openComicLightbox(w.item);
            else if (w.kind === "variant" && w.variant) {
              openLightboxWithItems([{
                workId: w.id,
                variant: w.variant,
                src: w.file,
                thumbFile: w.thumbFile,
                creator: w.creator,
                sourceUrl: w.variant.originalSource || w.variant.sourceUrl || "",
                useCutout: Boolean(w.variant.cutoutFile),
                isCutout: Boolean(w.variant.cutoutFile),
                alt: w.title,
                caption: `${w.title}${w.creator ? " · " + w.creator : ""}`
              }], 0, "graph");
            }
          }
        });
        relationGraph.refresh(state.data);
      }

      if (window.AtlasHomeCurations) {
        homeCurations = window.AtlasHomeCurations.createHomeCurationsController({
          getData: () => state.data,
          getChar: (id) => state.charMap.get(id),
          getZzpMilestones: () => state.zzpMilestones,
          getCatalog: () => artworkGallery ? artworkGallery.state.catalog : [],
          applyImageFallback,
          switchView: (v) => switchView(v),
          openCharacterPage: (ch) => openCharacterFullPage(ch),
          openRelationGraph: () => switchView("lineage"),
          openVideo: (list, idx) => openVideoModal(list, idx),
          openCatalogLightbox: (list, idx) => artworkGallery && artworkGallery.openItemInLightbox(list, idx),
          openCurationsTab: (curationId) => {
            homeCurations.state.activeCurationId = curationId || null;
            state.hubSection = "curations";
            switchView("hub", { hubSection: "curations" });
            window.scrollTo({ top: 0, behavior: "instant" });
          }
        });
      }

      restorePreferences();
      if (window.AtlasArtworkLibrary && artworkGallery && document.getElementById("workLibrary")) {
        artworkLibrary = window.AtlasArtworkLibrary.createLibrary({
          gallery: artworkGallery,
          applyImageFallback,
          favorites: state.favorites,
          characters: state.charMap,
          toggleFavorite,
          pause: () => proLightbox?.pauseSlides(),
          getReader: () => ({ items: state.lightboxItems, index: state.lightboxIndex, source: state.lightboxSource }),
          openReader: openLightboxWithItems
        });
      }
      updateOriginTabCounts();
      renderContributionGaps(state.data.characters);
      updateAvailableViewTabs();
      populateLineages(state.data.characters);

      const totalArt = distinctArt(state.data.characters);
      const footerParts = [
        `收录 ${state.data.characters.length} 组角色`,
        `${artCount(totalArt)}角色作品（已去重）`
      ];
      const optionalFooterLabels = [
        ["couples", "组 CP"],
        ["videos", "部视频"],
        ["memes", "组表情包"],
        ["comics", "部漫画"],
        ["derivatives", "件衍生"],
        ["realistic3d", "组写实立体"]
      ];
      optionalFooterLabels.forEach(([key, suffix]) => {
        const count = (state.data[key] || []).length;
        if (count > 0) footerParts.push(`${count} ${suffix}`);
      });
      footerParts.push(`更新于 ${state.data.meta.updatedAt}`);
      els.footerMeta.textContent = footerParts.join(" · ");

      bindEvents();
      window.addEventListener("popstate", restoreFromUrl);
      window.addEventListener("hashchange", restoreFromUrl);
      restoreFromUrl();
    } catch (err) {
      console.error("图谱初始化失败", err);
      els.resultsSummary.textContent = "图谱加载失败，请刷新页面重试。";
      if (location.protocol !== "file:") {
        const retry = document.createElement("a");
        const url = new URL(location.href);
        url.searchParams.set("refresh", Date.now());
        retry.href = url.href;
        retry.textContent = "重新加载";
        els.resultsSummary.append(" ", retry);
      } else {
        els.resultsSummary.append(err.message);
      }
    }
  }

  init();
})();
