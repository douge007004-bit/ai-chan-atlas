(function () {
  const state = {
    data: null,
    charMap: new Map(),
    cutoutMap: new Map(),
    view: "gallery",
    category: "all",
    lineage: "all",
    query: "",
    favorites: new Set(),
    favoritesOnly: false,
    mediaChar: "all",
    mediaStyle: "all",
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
  const VALID_VIEWS = new Set(["gallery", "couples", "lineage", "memes", "derivatives", "realistic3d", "comics", "videos"]);
  const OPTIONAL_DATA_VIEWS = ["couples", "memes", "derivatives", "realistic3d", "comics", "videos"];
  const FAVORITES_KEY = "ai_girls_atlas_favorites_v1";
  const DENSITY_KEY = "ai_girls_atlas_density";
  const THEME_KEY = "ai_girls_atlas_theme";
  const CONTRIBUTE_TEMPLATE = [
    "【AI 娘图谱 · 投稿线索】",
    "- 角色名：",
    "- 目标分区：（图鉴立绘 / CP 互动 / 表情包 / AI 衍生文化 / 真人立体 / 同人漫画 / AI 娘视频）",
    "- 画师昵称：",
    "- 原始出处链接 sourceUrl：",
    "- 补充说明：（如是否纯白底单人立绘、授权协议、设定亮点或关联角色等）"
  ].join("\n");

  let toastEl = null;
  let toastTimer = null;
  let shareBtnTimer = null;
  let contributeCopyTimer = null;

  function isLocalDevHost() {
    return (
      window.location.protocol !== "file:" &&
      (window.location.hostname === "127.0.0.1" || window.location.hostname === "localhost")
    );
  }

  function isLocalAssetEnv() {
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
  const MEDIA_VIEWS = {
    memes: {
      key: "memes",
      label: "表情包",
      summaryUnit: "组表情包",
      emptyTitle: "未找到匹配的表情包",
      emptyCopy: "请尝试其他关键词，或清除筛选查看全部作品。"
    },
    derivatives: {
      key: "derivatives",
      label: "AI衍生文化",
      summaryUnit: "件 AI 衍生文化作品",
      hasStyleFilter: true,
      emptyTitle: "未找到匹配的 AI 衍生文化作品",
      emptyCopy: "可以切换风格标签、筛选角色或清空关键词查看全部衍生周边。"
    },
    realistic3d: {
      key: "realistic3d",
      label: "真人立体",
      summaryUnit: "组真人立体作品",
      hasStyleFilter: true,
      emptyTitle: "未找到匹配的真人立体作品",
      emptyCopy: "请尝试其他关键词，或清除筛选查看全部作品。"
    },
    comics: {
      key: "comics",
      label: "同人漫画",
      summaryUnit: "部同人漫画",
      emptyTitle: "未找到匹配的同人漫画",
      emptyCopy: "请尝试其他关键词，或清除筛选查看全部作品。"
    },
    videos: {
      key: "videos",
      label: "AI 娘视频",
      summaryUnit: "部视频",
      hasStyleFilter: true,
      emptyTitle: "未找到匹配的视频",
      emptyCopy: "可以切换合集分类、筛选角色或清空关键词查看全部视频。"
    }
  };

  const els = {
    header: document.getElementById("siteHeader"),
    brandHome: document.getElementById("brandHome"),
    themeToggleBtn: document.getElementById("themeToggleBtn"),
    themeToggleIcon: document.getElementById("themeToggleIcon"),
    themeColorMeta: document.getElementById("themeColorMeta"),
    zzpSpecialLink: document.getElementById("zzpSpecialLink"),
    openContributeBtn: document.getElementById("openContributeBtn"),
    filterToolbar: document.getElementById("filterToolbar"),
    categoryTabs: document.getElementById("categoryTabs"),
    mediaFilterBar: document.getElementById("mediaFilterBar"),
    pageTitle: document.getElementById("pageTitle"),
    favoriteFilter: document.getElementById("favoriteFilter"),
    modalFavorite: document.getElementById("modalFavorite"),
    densitySwitch: document.getElementById("densitySwitch"),
    mediaStyleSelect: document.getElementById("mediaStyleSelect"),
    mediaCharPills: document.getElementById("mediaCharPills"),
    mediaCharSelect: document.getElementById("mediaCharSelect"),
    galleryView: document.getElementById("galleryView"),
    couplesView: document.getElementById("couplesView"),
    lineageView: document.getElementById("lineageView"),
    memesView: document.getElementById("memesView"),
    derivativesView: document.getElementById("derivativesView"),
    realistic3dView: document.getElementById("realistic3dView"),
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
    shareCharBtn: document.getElementById("shareCharBtn"),
    modalAliases: document.getElementById("modalAliases"),
    artworkFrame: document.getElementById("artworkFrame"),
    modalImage: document.getElementById("modalImage"),
    bgModeToggle: document.getElementById("bgModeToggle"),
    variantCaption: document.getElementById("variantCaption"),
    variantSourceLink: document.getElementById("variantSourceLink"),
    variantExtraSources: document.getElementById("variantExtraSources"),
    variantStrip: document.getElementById("variantStrip"),
    variantComicLink: document.getElementById("variantComicLink"),
    variantGroups: document.getElementById("variantGroups"),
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
    videoModalTag: document.getElementById("videoModalTag"),
    videoModalMeta: document.getElementById("videoModalMeta"),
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
    lightboxBgToggle: document.getElementById("lightboxBgToggle"),
    lightboxMedia: document.getElementById("lightboxMedia"),
    lightboxPrev: document.getElementById("lightboxPrev"),
    lightboxNext: document.getElementById("lightboxNext"),
    closeLightbox: document.getElementById("closeLightbox"),
    lightboxImage: document.getElementById("lightboxImage"),
    lightboxCaption: document.getElementById("lightboxCaption"),
    readerTitle: document.getElementById("readerTitle"),
    lightboxZoom: document.getElementById("lightboxZoom"),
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
    if (preferThumb && variant.thumbFile) {
      pushAsset("thumb", variant.thumbFile);
    }
    if (preferCutout && variant.cutoutFile) {
      pushAsset("cutout", variant.cutoutFile);
    }
    if (variant.file) {
      pushAsset("file", variant.file);
    }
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
        img.animate([{ opacity: 0.68 }, { opacity: 1 }], { duration: 180, easing: "ease-out" });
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
    // Reuse the actual original instead of guessing a PNG/JPG fallback for a cutout.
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

  // View and dialog changes are history entries. Scrubbing a comic only updates its entry.
  let lastRoute = "";
  function syncUrlState(replace = false) {
    if (state.suppressUrlSync || !state.data) return;
    const url = new URL(location.href);
    for (const key of ["view", "tab", "char", "comic", "cp", "video", "page", "q", "category", "lineage",
      "mediaChar", "mediaStyle", "variant", "zoom", "bg", "media", "work", "saved"]) url.searchParams.delete(key);
    const params = new URLSearchParams();
    if (state.view !== "gallery") params.set("tab", state.view);
    if (state.activeChar) {
      params.set("char", state.activeChar.id);
      const index = state.activeChar.variants.indexOf(state.activeVariants[state.activeVariantIndex]);
      if (index !== state.activeChar.leadIndex) params.set("variant", index + 1);
      if (state.bgMode === "original") params.set("bg", "original");
    }
    if (state.activeVideoId) params.set("video", state.activeVideoId);
    if (state.lightboxComicId) params.set("comic", state.lightboxComicId);
    if (state.lightboxSource === "modal") params.set("zoom", "1");
    if (state.lightboxSource === "couple") params.set("cp", state.activeCoupleId);
    if (state.lightboxComicId || state.lightboxSource === "couple") params.set("page", state.lightboxIndex + 1);
    if (MEDIA_VIEWS[state.lightboxSource]) {
      const current = state.lightboxItems[state.lightboxIndex];
      params.set("media", state.lightboxSource);
      params.set("work", current.workId);
      if (current.album || current.albumPage > 0) {
        params.set("page", (current.albumPage ?? state.lightboxIndex) + 1);
      }
    }
    if (state.query) params.set("q", state.query);
    if (state.favoritesOnly && !els.filterToolbar.hidden) params.set("saved", "1");
    for (const key of ["category", "lineage", "mediaChar", "mediaStyle"]) {
      if (state[key] !== "all") params.set(key, state[key]);
    }
    url.hash = params.toString();
    if (location.href !== url.href) {
      try {
        if (!replace) history.replaceState({ ...history.state, scroll: window.scrollY }, "", location.href);
        history[replace ? "replaceState" : "pushState"]({ scroll: window.scrollY }, "", url);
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

  function getMediaCharacterIds(item) {
    return [...new Set([
      ...(item.characters || []), ...(item.members || []),
      ...(item.pages || []).flatMap(page => page.characters || [])
    ])];
  }

  // Repository and artist pages are shared credits, not individual works.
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
    });
    // Gallery, lineage, peer chips and modal all use the same lead.
    variants.sort((a, b) => Number(a.group === "fanart") - Number(b.group === "fanart"));
    const leadIndex = Math.max(0, variants.findIndex(v => isBundled(v.file)));
    const labels = [...new Set(variants.map(v => v.label))];
    const summary = character.summary || labels.slice(0, 3).join(" · ") + (labels.length > 3 ? " …" : "");
    return { ...character, summary, variants, lead: variants[leadIndex], leadIndex };
  }

  // Shared artwork appears in several dossiers but counts once in a selection.
  function distinctArt(characters) {
    return [...new Map(characters.flatMap(c => c.variants.map(v => [v.file, v]))).values()];
  }

  function artCount(variants) {
    return variants.length + (variants.every(v => isBundled(v.file)) ? " 张" : " 条");
  }

  // Keep field boundaries while accepting full-width forms and optional spaces/hyphens.
  function normalizeTerm(value) {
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
        c.lineage,
        c.archetype,
        c.summary,
        c.appearance,
        c.comparison,
        c.personality,
        ...(c.aliases || []),
        ...(c.variants || []).flatMap(v => [v.label, v.creator, ...(v.additionalSources || []).map(s => s.creator)])
      ]
        .map(normalizeTerm).join(" ");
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
        cp.description || "",
        cp.creator || "",
        cp.sourceLabel || "",
        ...memberNames
      ]
        .map(normalizeTerm).join(" ");
    });

    Object.keys(MEDIA_VIEWS).forEach((viewKey) => {
      (data[viewKey] || []).forEach((item) => {
        const charNames = getMediaCharacterIds(item)
          .map((id) => state.charMap.get(id))
          .filter(Boolean)
          .flatMap((c) => [c.id, c.name, c.model, ...(c.aliases || [])]);
        const pageCaptions = (item.pages || []).flatMap(p => [p.caption, p.creator]);
        item._searchIndex = [
          item.id || "",
          item.bvid || "",
          item.publishedAt || "",
          item.title || "",
          item.styleType || "",
          item.tag || "",
          item.medium || "",
          item.creator || "",
          item.caption || "",
          item.summary || "",
          ...charNames,
          ...(item.imageLabels || []),
          ...pageCaptions
        ]
          .map(normalizeTerm).join(" ");
      });
    });
    for (const key of ["couples", ...Object.keys(MEDIA_VIEWS)]) {
      for (const work of data[key] || []) {
        const terms = [work.title, work.creator, ...(work.imageLabels || []),
          ...(work.pages || []).map(p => p.creator)].map(normalizeTerm).join(" ");
        for (const id of getMediaCharacterIds(work)) {
          const character = state.charMap.get(id);
          if (character) character._searchIndex += " " + terms;
        }
      }
    }
  }

  function matchesSearch(item, words) {
    return words.every(word => item._searchIndex.includes(word));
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

  function setTheme(mode) {
    const isDark = mode === "dark";
    if (isDark) document.documentElement.dataset.theme = "dark";
    else delete document.documentElement.dataset.theme;
    if (els.themeColorMeta) {
      els.themeColorMeta.setAttribute("content", isDark ? "#0b1120" : "#ffffff");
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

  function setDensity(mode) {
    els.galleryView.classList.toggle("is-compact", mode === "compact");
    for (const button of els.densitySwitch.children) {
      button.setAttribute("aria-pressed", String(button.dataset.density === mode));
    }
  }

  function restorePreferences() {
    try {
      setDensity(localStorage.getItem(DENSITY_KEY) === "compact" ? "compact" : "standard");
      const ids = JSON.parse(localStorage.getItem(FAVORITES_KEY));
      if (Array.isArray(ids)) state.favorites = new Set(ids.filter(id => state.charMap.has(id)));
    } catch { /* Browsing still works without storage. */ }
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
    if (state.activeChar) syncFavoriteButton(els.modalFavorite, character);
    const cardButton = document.getElementById("favorite-" + character.id);
    if (cardButton) syncFavoriteButton(cardButton, character);
    if (state.favoritesOnly && !els.filterToolbar.hidden) {
      const fallback = cardButton?.closest(".char-card")?.nextElementSibling?.querySelector(".favorite-btn");
      render(false);
      if (!state.activeChar) (fallback || els.favoriteFilter).focus({ preventScroll: true });
    }
  }

  function selectTab(button, active) {
    button.classList.toggle("is-active", active);
    button.setAttribute("aria-selected", String(active));
    button.tabIndex = active ? 0 : -1;
  }

  function isViewAvailable(viewName) {
    if (!VALID_VIEWS.has(viewName)) return false;
    if (OPTIONAL_DATA_VIEWS.includes(viewName)) {
      const list = state.data && state.data[viewName];
      return Array.isArray(list) && list.length > 0;
    }
    return true;
  }

  function updateAvailableViewTabs() {
    OPTIONAL_DATA_VIEWS.forEach((viewKey) => {
      const btn = document.querySelector(`[data-view="${viewKey}"]`);
      if (btn) {
        btn.hidden = !isViewAvailable(viewKey);
      }
    });
  }

  function switchView(nextView, opts = {}) {
    const resolvedView = isViewAvailable(nextView) ? nextView : "gallery";
    const viewChanged = state.view !== resolvedView;
    state.view = resolvedView;
    if (resolvedView !== "couples") {
      state.activeCoupleId = null;
    } else if (typeof opts.cpId === "string") {
      state.activeCoupleId = opts.cpId;
    }
    state.mediaChar = opts.mediaChar ?? (viewChanged ? "all" : state.mediaChar);
    state.mediaStyle = opts.mediaStyle ?? (viewChanged ? "all" : state.mediaStyle);
    document.querySelectorAll("[data-view]").forEach((b) => {
      const active = b.dataset.view === resolvedView;
      selectTab(b, active);
    });
    render(false);
    syncUrlState();
  }

  async function loadData() {
    if (window.ATLAS_DATA) {
      return window.ATLAS_DATA;
    }
    if (location.protocol === "file:") throw new Error("缺少离线数据，请先运行同步脚本。");
    const res = await fetch("./data/characters.json");
    if (!res.ok) {
      throw new Error("无法加载角色数据文件");
    }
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

  function getFilteredCharacters() {
    const q = searchWords();
    const results = state.data.characters.filter((c) => {
      if (state.favoritesOnly && !state.favorites.has(c.id)) return false;
      if (state.category !== "all" && c.category !== state.category) return false;
      if (state.lineage !== "all" && c.lineage !== state.lineage) return false;
      return matchesSearch(c, q);
    });
    // Rank a name/alias hit ahead of a passing mention in another dossier.
    if (q.length) {
      const direct = new Set(results.filter(c => [c.id, c.name, ...(c.aliases || [])].some(name =>
        q.every(word => normalizeTerm(name).includes(word)))));
      results.sort((a, b) => Number(direct.has(b)) - Number(direct.has(a)));
    }
    return results;
  }

  function getCoupleCategory(cp) {
    const count = (cp.members || []).length;
    if (count >= 3) return "多角色联动群像";
    if (count === 1) return "同系家族多形态";
    return "跨角色双人 CP";
  }

  function isOriginalSiteCreator(creator) {
    return typeof creator === "string" && /(站长自制|本站)/.test(creator);
  }

  function getFilteredCouples() {
    const couples = state.data.couples || [];
    const q = searchWords();
    return couples.filter((cp) => {
      const charIds = getMediaCharacterIds(cp);
      if (state.mediaChar !== "all" && !charIds.includes(state.mediaChar)) return false;
      if (state.mediaStyle !== "all" && getCoupleCategory(cp) !== state.mediaStyle) return false;
      return !q.length || matchesSearch(cp, q);
    });
  }

  function updateSummary(filtered) {
    const meta = MEDIA_VIEWS[state.view];
    const isCharacters = !meta && state.view !== "couples";
    const total = (isCharacters ? state.data.characters : state.data[state.view]).length;
    const count = filtered.length === total ? total : `${filtered.length} / ${total}`;
    let summary = String(count);
    const detail = document.createElement("span");
    detail.className = "summary-detail";
    let active = state.query.trim() !== "";
    if (isCharacters) {
      const art = distinctArt(filtered);
      summary += " 组角色";
      detail.textContent = publicEdition ? ` · ${art.length} 条去重记录 · ${art.filter(v => isBundled(v.file)).length} 张附图`
        : ` · ${art.length} 张作品（已去重） · ${art.filter(v => v.cutoutFile).length} 张去背`;
      active ||= state.category !== "all" || state.lineage !== "all" || state.favoritesOnly;
    } else if (meta) {
      summary += " " + meta.summaryUnit;
      if (meta.key === "memes") {
        detail.textContent = ` · ${filtered.flatMap(item => item.images || [item.file]).filter(isBundled).length} 张附图`;
      }
      active ||= state.mediaChar !== "all" || state.mediaStyle !== "all";
    } else {
      summary += " 组 CP 与同框作品";
      active ||= state.mediaChar !== "all" || state.mediaStyle !== "all";
    }
    els.resultsSummary.replaceChildren(summary, detail);
    els.resetFilters.hidden = !active;
  }

  function getFilteredMediaItems(viewKey) {
    const items = state.data[viewKey] || [];
    const q = searchWords();
    return items.filter((item) => {
      const charIds = getMediaCharacterIds(item);
      if (state.mediaChar !== "all" && !charIds.includes(state.mediaChar)) return false;
      if (state.mediaStyle !== "all") {
        const itemStyle = item.styleType || item.tag || item.medium || "";
        if (itemStyle !== state.mediaStyle) return false;
      }
      return matchesSearch(item, q);
    });
  }

  function renderMediaFilterBar(viewKey) {
    const { mediaFilterBar, mediaCharPills, mediaCharSelect, mediaStyleSelect } = els;
    const isCouplesView = viewKey === "couples";
    const hasStyleFilter = isCouplesView || Boolean(MEDIA_VIEWS[viewKey]?.hasStyleFilter);
    // Only rebuild available options when the source collection changes.
    if (mediaFilterBar.dataset.section !== viewKey) {
      mediaFilterBar.dataset.section = viewKey;
      const items = state.data[viewKey] || [];
      const counts = new Map();
      const styles = new Map();
      for (const item of items) {
        for (const id of getMediaCharacterIds(item)) {
          if (state.charMap.has(id)) counts.set(id, (counts.get(id) || 0) + 1);
        }
        const style = isCouplesView
          ? getCoupleCategory(item)
          : (item.styleType || item.tag || item.medium);
        if (hasStyleFilter && style) styles.set(style, (styles.get(style) || 0) + 1);
      }
      const name = id => state.charMap.get(id).name;
      const chars = [...counts].sort(([a, n], [b, m]) => m - n || name(a).localeCompare(name(b), "zh-CN"));
      mediaStyleSelect.hidden = styles.size < 2;
      const styleAllLabel = isCouplesView ? "全部组合类型" : viewKey === "videos" ? "全部分类" : "全部风格";
      mediaStyleSelect.replaceChildren(new Option(styleAllLabel, "all"));
      for (const [style, count] of styles) mediaStyleSelect.add(new Option(`${style}（${count}）`, style));
      mediaCharSelect.hidden = !chars.length;
      mediaCharSelect.replaceChildren(new Option("全部关联角色", "all"));
      for (const [id, count] of chars) mediaCharSelect.add(new Option(`${name(id)}（${count}）`, id));
      mediaCharPills.replaceChildren();
      for (const [id, count] of chars.slice(0, 5)) {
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
    for (const [key, select] of [["mediaChar", mediaCharSelect], ["mediaStyle", mediaStyleSelect]]) {
      select.value = state[key];
      if (select.selectedIndex < 0) state[key] = select.value = "all";
    }
    for (const button of mediaCharPills.children) {
      const selected = state.mediaChar === button.dataset.id;
      button.classList.toggle("is-active", selected);
      button.setAttribute("aria-pressed", String(selected));
    }
  }

  function openItemImagesLightbox(item, viewKey, startIdx) {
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
        creator: item.creator,
        sourceUrl: item.originalSources?.[idx] || item.sourceUrl,
        workId: item.id,
        album: true,
        albumPage: idx,
        alt: labels[idx] ? `${item.title} · ${labels[idx]}` : item.title,
        caption: `${item.title}${label}${creatorNote}（${idx + 1} / ${total}）`,
        isCutout: false
      };
    });
    openLightboxWithItems(lbItems, startIdx || 0, viewKey);
  }

  function openMediaLightbox(items, startIdx, viewKey) {
    const lbItems = [];
    let resolvedStart = 0;
    items.forEach((item, itemIdx) => {
      if (itemIdx === (startIdx || 0)) resolvedStart = lbItems.length;
      const creatorNote = item.creator ? ` · ${item.creator}` : "";
      const imgs = Array.isArray(item.images) && item.images.length > 1 ? item.images : null;
      if (imgs) {
        const labels = Array.isArray(item.imageLabels) ? item.imageLabels : [];
        imgs.forEach((src, subIdx) => {
          const label = labels[subIdx] && labels[subIdx] !== item.title ? ` · ${labels[subIdx]}` : "";
          lbItems.push({
            src,
            creator: item.creator,
            sourceUrl: item.originalSources?.[subIdx] || item.originalSource || item.sourceUrl,
            workId: item.id,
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
          creator: item.creator,
          sourceUrl: item.originalSources?.[0] || item.originalSource || item.sourceUrl,
          workId: item.id,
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
    openLightboxWithItems(lbItems, resolvedStart, viewKey);
  }

  function loadComicProgressMap() {
    try {
      const raw = window.localStorage.getItem(COMIC_PROGRESS_STORAGE_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
    } catch (_) {
      return {};
    }
  }

  function getSavedComicPage(comicId, totalPages) {
    if (!comicId || !totalPages || totalPages <= 1) return 0;
    const map = loadComicProgressMap();
    const saved = map[comicId];
    if (typeof saved !== "number" || !Number.isFinite(saved)) return 0;
    return Math.max(0, Math.min(totalPages - 1, Math.trunc(saved)));
  }

  function syncComicCardProgressUI(comicId, pageIdx, totalPages) {
    if (!comicId) return;
    const card = document.getElementById(`media-comics-${comicId}`);
    if (!card) return;
    const total = totalPages || Number(card.dataset.totalPages) || 1;
    const readBtn = card.querySelector("[data-comic-read-btn]");
    const cover = card.querySelector(".comic-cover-stage img");
    const restartBtn = card.querySelector("[data-comic-restart-btn]");
    const safeIdx = Math.max(0, Math.min(total - 1, Math.trunc(pageIdx || 0)));
    if (cover) {
      const title = card.querySelector("h2").textContent;
      cover.setAttribute("aria-label", safeIdx ? `继续浏览 ${title}（第 ${safeIdx + 1} 页）` : `从第 1 页浏览 ${title}`);
    }
    if (readBtn) {
      readBtn.textContent = safeIdx > 0
        ? `继续浏览（第 ${safeIdx + 1} / ${total} 页）`
        : `${publicEdition ? "查看页码与出处" : "开始阅读"}（共 ${total} 页）`;
    }
    if (restartBtn) {
      restartBtn.hidden = safeIdx <= 0;
    }
  }

  function saveComicPage(comicId, pageIdx, totalPages) {
    if (!comicId) return;
    const safeIdx = Math.max(0, Math.trunc(pageIdx || 0));
    try {
      const map = loadComicProgressMap();
      if (safeIdx > 0) {
        map[comicId] = safeIdx;
      } else {
        delete map[comicId];
      }
      window.localStorage.setItem(COMIC_PROGRESS_STORAGE_KEY, JSON.stringify(map));
    } catch (_) {
      // Ignore storage quota or private-mode errors
    }
    syncComicCardProgressUI(comicId, safeIdx, totalPages);
  }

  function openComicLightbox(comic, startPageIdx) {
    const pages = comic.pages && comic.pages.length
      ? comic.pages
      : comic.cover
        ? [{ file: comic.cover, caption: comic.title }]
        : [];
    const total = pages.length;
    if (!total) return;
    const resolvedIdx = typeof startPageIdx === "number" && Number.isFinite(startPageIdx)
      ? Math.max(0, Math.min(total - 1, Math.trunc(startPageIdx)))
      : getSavedComicPage(comic.id, total);
    const lbItems = pages.map((page, idx) => ({
      title: comic.title,
      creator: page.creator || comic.creator || "佚名",
      src: page.file,
      sourceUrl: page.sourceUrl || comic.sourceUrl,
      episode: page.episode,
      alt: `${comic.title} 第 ${idx + 1} 页`,
      caption: page.caption || `第 ${idx + 1} 页`,
      isCutout: false
    }));
    openLightboxWithItems(lbItems, resolvedIdx, "comic", comic.id);
  }

  function buildMediaFooter(item) {
    const charMap = state.charMap;
    const foot = document.createElement("div");
    foot.className = "couple-foot";

    const membersWrap = document.createElement("div");
    membersWrap.className = "couple-members";
    getMediaCharacterIds(item).forEach((cid) => {
      const targetChar = charMap.get(cid);
      if (!targetChar) return;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "member-jump";
      const prefix = document.createElement("span");
      prefix.textContent = "查看 ";
      btn.append(prefix, targetChar.name);
      btn.setAttribute("aria-label", "查看 " + targetChar.name);
      btn.addEventListener("click", () => openModal(targetChar));
      membersWrap.appendChild(btn);
    });
    foot.appendChild(membersWrap);

    const cleanUrl = (item.sourceUrl || "").trim();
    if (cleanUrl) {
      const srcLink = document.createElement("a");
      srcLink.href = cleanUrl;
      srcLink.target = "_blank";
      srcLink.rel = "noopener noreferrer";
      srcLink.textContent = item.sourceLabel || "查看原帖";
      foot.appendChild(srcLink);
    } else {
      foot.append(isOriginalSiteCreator(item.creator) ? "本站原创企划" : "暂无公开链接");
    }
    return foot;
  }

  // Keep matching cards mounted during filtering so loaded images and focus survive.
  function reconcileCards(container, items, createCard) {
    const existing = new Map(Array.from(container.children, card => [card.dataset.id, card]));
    const wanted = new Set(items.map(item => item.id));
    for (const [id, card] of existing) if (!wanted.has(id)) card.remove();
    items.forEach((item, index) => {
      const card = existing.get(item.id) || createCard(item, index);
      const target = container.children[index];
      if (card !== target) {
        card.dataset.id = item.id;
        container.insertBefore(card, target || null);
      }
    });
  }

  function renderSimpleMediaView(container, items, viewKey) {
    reconcileCards(container, items, item => {
      const card = document.createElement("article");
      card.className = item.layout === "wide" ? "media-card is-wide" : "media-card";
      card.id = `media-${viewKey}-${item.id}`;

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
        if (itemImages?.length > 1) openItemImagesLightbox(item, viewKey, 0);
        else {
          const visible = getFilteredMediaItems(viewKey);
          if (!visible.includes(item)) return;
          openMediaLightbox(visible, visible.indexOf(item), viewKey);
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
        const countBadge = document.createElement("span");
        countBadge.className = "media-count-badge";
        countBadge.textContent = viewKey === "realistic3d"
          ? `${itemImages.length} 张定妆照`
          : `${itemImages.length} 张`;
        stage.appendChild(countBadge);
      }

      const body = document.createElement("div");
      body.className = "media-body";

      const head = document.createElement("div");
      head.className = "media-head";
      const h2 = document.createElement("h2");
      h2.textContent = item.title;
      const tag = document.createElement("span");
      tag.className = "couple-tag";
      tag.textContent = item.styleType || item.tag || item.medium || MEDIA_VIEWS[viewKey].label;
      head.append(h2, tag);

      const meta = document.createElement("p");
      meta.className = "media-meta";
      meta.textContent = item.creator ? `画师 / 来源：${item.creator}` : MEDIA_VIEWS[viewKey].label;

      const caption = document.createElement("p");
      caption.className = "media-caption";
      caption.textContent = item.caption || "";
      caption.hidden = !caption.textContent;

      body.append(head, meta, caption, buildMediaFooter(item));
      card.append(stage, body);
      return card;
    });
  }

  function formatVideoViews(views) {
    const num = Number(views);
    if (!Number.isFinite(num) || num <= 0) return "";
    if (num >= 10000) return `${(num / 10000).toFixed(1).replace(/\.0$/, "")}万播放`;
    return `${num} 播放`;
  }

  function formatVideoMetaLine(item) {
    const parts = [];
    if (item.creator) parts.push(`UP 主：${item.creator}`);
    if (item.publishedAt) parts.push(item.publishedAt);
    const viewsText = formatVideoViews(item.views);
    if (viewsText) parts.push(viewsText);
    if (item.duration) parts.push(`时长 ${item.duration}`);
    return parts.join(" · ");
  }

  function buildBiliEmbedUrl(item) {
    if (!item || !item.bvid) return "";
    return `https://player.bilibili.com/player.html?bvid=${encodeURIComponent(item.bvid)}&page=1&high_quality=1&danmaku=0&autoplay=0`;
  }

  function renderVideoModal() {
    const item = state.videoList[state.videoIndex];
    if (!item || !els.videoModal) return;
    state.activeVideoId = item.id;
    els.videoModalTitle.textContent = item.title;
    els.videoModalTag.textContent = item.styleType || "AI 娘视频";
    els.videoModalMeta.textContent = formatVideoMetaLine(item);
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
      const prefix = document.createElement("span");
      prefix.textContent = "查看 ";
      btn.append(prefix, targetChar.name);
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

  function renderVideos(items) {
    reconcileCards(els.videosView, items, item => {
      const card = document.createElement("article");
      card.className = "media-card video-card";
      card.id = `media-videos-${item.id}`;

      const triggerPlay = () => {
        const visible = getFilteredMediaItems("videos");
        const idx = visible.indexOf(item);
        openVideoModal(idx >= 0 ? visible : [item], Math.max(0, idx));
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
        durBadge.className = "video-duration-badge";
        durBadge.textContent = item.duration;
        stage.appendChild(durBadge);
      }

      const body = document.createElement("div");
      body.className = "media-body";

      const head = document.createElement("div");
      head.className = "media-head";
      const h2 = document.createElement("h2");
      h2.textContent = item.title;
      const tag = document.createElement("span");
      tag.className = "couple-tag";
      tag.textContent = item.styleType || "AI 娘视频";
      head.append(h2, tag);

      const meta = document.createElement("p");
      meta.className = "media-meta";
      const metaParts = [];
      if (item.creator) metaParts.push(item.creator);
      if (item.publishedAt) metaParts.push(item.publishedAt);
      const viewsText = formatVideoViews(item.views);
      if (viewsText) metaParts.push(viewsText);
      meta.textContent = metaParts.join(" · ");

      const caption = document.createElement("p");
      caption.className = "media-caption";
      caption.textContent = item.caption || "";
      caption.hidden = !caption.textContent;

      const actionsRow = document.createElement("div");
      actionsRow.className = "media-actions-row";
      const playBtn = document.createElement("button");
      playBtn.type = "button";
      playBtn.className = "comic-read-btn video-play-btn";
      playBtn.append(icon("play"), document.createTextNode(" 站内播放"));
      playBtn.addEventListener("click", triggerPlay);
      actionsRow.appendChild(playBtn);

      body.append(head, meta, caption, actionsRow, buildMediaFooter(item));
      card.append(stage, body);
      return card;
    });
  }

  function renderComics(items) {
    reconcileCards(els.comicsView, items, comic => {
      const pages = comic.pages || [];
      const coverSrc = comic.cover || (pages[0] && pages[0].file) || "";
      const coverThumb = comic.coverThumb || (pages[0] && pages[0].thumbFile) || null;

      const card = document.createElement("article");
      const totalPages = pages.length || 1;
      const savedIdx = getSavedComicPage(comic.id, totalPages);
      card.className = "comic-card";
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
        savedIdx > 0
          ? `继续浏览 ${comic.title}（第 ${savedIdx + 1} 页）`
          : `从第 1 页浏览 ${comic.title}`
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
      pageBadge.className = "comic-page-badge";
      pageBadge.textContent = `共 ${pages.length || 1} 页 · ${publicEdition ? "点击查看各页出处" : "点击顺序翻阅"}`;
      stage.appendChild(pageBadge);

      const body = document.createElement("div");
      body.className = "media-body";

      const head = document.createElement("div");
      head.className = "media-head";
      const h2 = document.createElement("h2");
      h2.textContent = comic.title;
      const tag = document.createElement("span");
      tag.className = "couple-tag";
      tag.textContent = comic.tag || "同人漫画";
      head.append(h2, tag);

      const meta = document.createElement("p");
      meta.className = "media-meta";
      meta.textContent = comic.creator ? `作者：${comic.creator}` : "社区同人漫画";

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
        ? `继续浏览（第 ${savedIdx + 1} / ${totalPages} 页）`
        : `${publicEdition ? "查看页码与出处" : "开始阅读"}（共 ${totalPages} 页）`;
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

      body.append(head, meta, summary, actionsRow);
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
      body.appendChild(buildMediaFooter(comic));
      card.append(stage, body);
      return card;
    });
  }

  function renderGallery(characters) {
    reconcileCards(els.galleryView, characters, (c, index) => {
      const lead = c.lead;
      const hasCutout = Boolean(lead.cutoutFile);
      const card = document.createElement("article");
      card.className = "char-card";
      card.style.setProperty("--char-accent", c.accent || "var(--accent)");
      const open = document.createElement("button");
      open.type = "button";
      open.className = "card-open";
      open.setAttribute("aria-label", `查看 ${c.name} 角色档案`);
      open.setAttribute("aria-haspopup", "dialog");
      open.addEventListener("click", () => openModal(c));

      const favorite = document.createElement("button");
      favorite.type = "button";
      favorite.className = "favorite-btn";
      favorite.id = "favorite-" + c.id;
      favorite.append(icon("heart"));
      syncFavoriteButton(favorite, c);
      favorite.addEventListener("click", () => toggleFavorite(c));

      const media = document.createElement("div");
      media.className = hasCutout ? "card-media is-cutout" : "card-media";
      const img = document.createElement("img");
      img.referrerPolicy = "no-referrer";
      img.alt = `${c.name} ${lead.label}`;
      img.loading = index < 4 ? "eager" : "lazy";
      if (index < 2) img.fetchPriority = "high";
      applyImageFallback(img, lead, true, true, (stage) => {
        if (hasCutout && (stage === "file" || stage === "remoteUrl" || stage === "placeholder")) {
          media.classList.remove("is-cutout");
        }
      });
      media.appendChild(img);

      const body = document.createElement("div");
      body.className = "card-body";

      const titleRow = document.createElement("div");
      titleRow.className = "card-title-row";
      const dot = document.createElement("span");
      dot.className = "swatch-dot";
      dot.style.backgroundColor = c.accent;
      const title = document.createElement("h2");
      title.textContent = c.name;
      title.className = "card-title";
      const count = document.createElement("span");
      count.className = "card-count";
      count.append(icon("stack"), artCount(c.variants));
      titleRow.append(dot, title, count);

      const subtitle = document.createElement("p");
      subtitle.className = "card-subtitle";
      subtitle.textContent = c.archetype;
      const lineage = document.createElement("span");
      lineage.textContent = " · " + c.lineage;
      subtitle.append(lineage);

      const summary = document.createElement("p");
      summary.className = "card-summary";
      summary.textContent = c.summary;

      const foot = document.createElement("div");
      foot.className = "card-foot";
      const dev = document.createElement("span");
      dev.textContent = (publicEdition && lead.creator) || c.creator || c.developer;
      dev.title = dev.textContent;
      foot.append(icon("artist"), dev);
      body.append(titleRow, subtitle, summary, foot);
      card.append(media, body, open, favorite);
      return card;
    });
  }

  function openCoupleLightbox(cp, startIdx) {
    state.activeCoupleId = cp.id;
    const total = cp.images.length;
    const items = cp.images.map((src, idx) => {
      const suffix = total > 1 ? `（${idx + 1} / ${total}）` : "";
      const isCutout = isBundled(src) && src.includes("/cutouts/");
      return {
        src,
        sourceUrl: cp.originalSources?.[idx] || cp.sourceUrl,
        alt: `${cp.title} · ${cp.subtitle}`,
        caption: `${cp.title} · ${cp.subtitle}${suffix}`,
        isCutout
      };
    });
    openLightboxWithItems(items, startIdx || 0, "couple");
  }

  function renderCouples(couples) {
    reconcileCards(els.couplesView, couples, cp => {
      const card = document.createElement("article");
      card.className = "couple-card";
      card.id = `couple-${cp.id}`;

      const stage = document.createElement("div");
      if (cp.displayMode === "single-scene") {
        stage.className = "couple-stage is-scene";
      } else if (cp.displayMode === "single-cutout") {
        stage.className = "couple-stage is-single-cutout";
      } else if (cp.displayMode === "trio-cutout") {
        stage.className = "couple-stage is-trio";
      } else {
        stage.className = "couple-stage is-duo";
      }

      // A scene album shows its cover here and all pages in the lightbox.
      const previews = cp.displayMode === "single-scene" || !cp.images.some(isBundled) ? cp.images.slice(0, 1) : cp.images;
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

      const body = document.createElement("div");
      body.className = "couple-body";

      const head = document.createElement("div");
      head.className = "couple-head";
      const h2 = document.createElement("h2");
      h2.textContent = cp.title;
      const tag = document.createElement("span");
      tag.className = "couple-tag";
      tag.textContent = cp.tag;
      head.append(h2, tag);

      const sub = document.createElement("p");
      sub.className = "couple-sub";
      sub.textContent = cp.subtitle;

      const desc = document.createElement("p");
      desc.className = "couple-desc";
      desc.textContent = cp.description || (cp.creator ? "作品署名 · " + cp.creator : cp.sourceLabel || "出处见下方链接");

      body.append(head, sub, desc, buildMediaFooter(cp));
      card.append(stage, body);
      return card;
    });
  }

  function renderLineage(characters) {
    const groups = new Map();
    characters.forEach((c) => {
      if (!groups.has(c.lineage)) groups.set(c.lineage, []);
      groups.get(c.lineage).push(c);
    });

    const lineages = Array.from(groups.keys(), id => ({ id }));
    reconcileCards(els.lineageView, lineages, ({ id }) => {
      const section = document.createElement("div");
      section.className = "lineage-group";

      const header = document.createElement("div");
      header.className = "lineage-header";
      const h2 = document.createElement("h2");
      h2.textContent = id;
      const count = document.createElement("span");
      count.className = "lineage-count";
      header.append(h2, count);

      const row = document.createElement("div");
      row.className = "lineage-row";

      section.append(header, row);
      return section;
    });
    for (const section of els.lineageView.children) {
      const items = groups.get(section.dataset.id);
      section.querySelector(".lineage-count").textContent = `${items.length} 组角色`;
      reconcileCards(section.querySelector(".lineage-row"), items, c => {
        const lead = c.lead;
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "lineage-item";

        const thumb = document.createElement("img");
        thumb.referrerPolicy = "no-referrer";
        thumb.className = lead.cutoutFile ? "lineage-thumb is-cutout" : "lineage-thumb";
        thumb.alt = c.name;
        thumb.loading = "lazy";
        applyImageFallback(thumb, lead, true, true);

        const info = document.createElement("div");
        const title = document.createElement("p");
        title.className = "lineage-item-title";
        title.textContent = c.name;
        const meta = document.createElement("p");
        meta.className = "lineage-item-meta";
        meta.textContent = `${c.archetype} · ${artCount(c.variants)}`;
        info.append(title, meta);

        btn.append(thumb, info);
        btn.addEventListener("click", () => openModal(c));
        return btn;
      });
    }
  }

  function render(updateUrl = true) {
    const view = state.view;
    const meta = MEDIA_VIEWS[view];
    const isCouples = view === "couples";
    const isCharacters = !isCouples && !meta;
    els.pageTitle.textContent = meta?.label || (isCouples ? "CP 互动" : view === "lineage" ? "谱系地图" : "角色图鉴");
    els.filterToolbar.hidden = !isCharacters;
    els.densitySwitch.hidden = view !== "gallery";
    els.favoriteFilter.setAttribute("aria-pressed", String(state.favoritesOnly));
    els.mediaFilterBar.hidden = !meta && !isCouples;
    els.searchInput.placeholder = isCouples ? "搜索 CP、角色或画师" : view === "videos" ? "搜索视频标题、UP 主、角色或 BV 号" : "搜索角色、画师或作品";
    if (els.searchInput.value !== state.query) els.searchInput.value = state.query;
    if (meta || isCouples) renderMediaFilterBar(view);
    if (isCharacters) {
      els.lineageSelect.value = state.lineage;
      for (const btn of els.categoryTabs.children) selectTab(btn, btn.dataset.category === state.category);
    }
    if (updateUrl) syncUrlState(true);

    const filtered = isCharacters ? getFilteredCharacters() : isCouples ? getFilteredCouples() : getFilteredMediaItems(view);
    updateSummary(filtered);
    for (const key of VALID_VIEWS) els[key + "View"].hidden = key !== view || !filtered.length;
    els.emptyState.hidden = filtered.length > 0;
    if (!filtered.length) {
      const noFavorites = isCharacters && state.favoritesOnly && !state.favorites.size;
      els.emptyState.querySelector("h2").textContent = noFavorites ? "还没有收藏角色" :
        meta?.emptyTitle || (isCouples ? "未找到匹配的 CP 或群像" : "未找到匹配的角色");
      els.emptyState.querySelector("p").textContent = noFavorites ? "点击角色卡片或档案中的爱心，即可收藏到当前浏览器。" :
        meta?.emptyCopy || "请尝试其他关键词，或清除筛选查看全部结果。";
      return;
    }
    if (view === "gallery") renderGallery(filtered);
    else if (view === "lineage") renderLineage(filtered);
    else if (isCouples) renderCouples(filtered);
    else if (view === "comics") renderComics(filtered);
    else if (view === "videos") renderVideos(filtered);
    else renderSimpleMediaView(els[view + "View"], filtered, view);
  }

  function renderModalVariant() {
    const c = state.activeChar;
    const v = state.activeVariants[state.activeVariantIndex];
    const hasCutout = Boolean(v.cutoutFile);
    const useCutout = hasCutout && state.bgMode === "cutout";

    els.bgModeToggle.hidden = !hasCutout;
    els.openLightbox.textContent = isBundled(v.file) ? "查看大图" : "查看索引";
    els.artworkFrame.classList.toggle("is-cutout", useCutout);

    els.bgModeToggle.querySelectorAll("[data-bgmode]").forEach((btn) => {
      const active = btn.dataset.bgmode === state.bgMode;
      selectTab(btn, active);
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
    els.variantCaption.textContent = `${v.label}${creatorNote}（${state.activeVariantIndex + 1} / ${state.activeVariants.length}）`;

    const cleanSourceUrl = (v.originalSource || v.sourceUrl || "").trim();
    if (!cleanSourceUrl) {
      els.variantCaption.append(isOriginalSiteCreator(v.creator) ? " · 本站原创企划" : " · 暂无公开链接");
    }
    // Keep the reader reachable when the same work already has a variant preview.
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

    const strip = els.variantStrip;
    strip.querySelectorAll(".variant-btn").forEach((btn, i) => selectTab(btn, i === state.activeVariantIndex));
    // Reveal the selection without scrolling the whole modal away from the artwork.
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

    if (matched.length === 0) {
      els.modalCouplesSection.hidden = true;
      return;
    }

    const charMap = state.charMap;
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
        const partner = charMap.get(pid);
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
      goBtn.textContent = "前往 CP 互动页";
      goBtn.addEventListener("click", () => {
        closeModal();
        if (!matchesSearch(cp, searchWords())) state.query = "";
        switchView("couples", { cpId: cp.id, mediaChar: "all", mediaStyle: "all" });
        requestAnimationFrame(() => {
          const targetEl = document.getElementById(`couple-${cp.id}`);
          highlightAndScrollCard(targetEl);
        });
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
      .filter((c) => {
        if (c.id === character.id) return false;
        const sameLineage = Boolean(character.lineage && c.lineage === character.lineage);
        return sameLineage || sameCompany(c);
      })
      .sort((a, b) => {
        const score = (c) =>
          (sameCompany(c) ? 2 : 0) +
          (c.lineage === character.lineage ? 1 : 0);
        return score(b) - score(a) || a.name.localeCompare(b.name, "zh-CN");
      });

    if (peers.length === 0) {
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
      chip.appendChild(nameSpan);

      const sameDev = sameCompany(peer);
      const sameLin = Boolean(character.lineage && peer.lineage === character.lineage);
      const relLabel = sameDev && sameLin ? "同厂同系" : sameDev ? "同厂" : "同系";
      const tagSpan = document.createElement("span");
      tagSpan.className = "peer-chip-tag";
      tagSpan.textContent = relLabel;
      chip.appendChild(tagSpan);

      chip.addEventListener("click", () => openModal(peer));
      fragment.appendChild(chip);
    });

    els.modalPeersList.appendChild(fragment);
    els.modalPeersSection.hidden = false;
  }

  function renderRelatedMedia(character) {
    if (!els.modalMediaSection || !els.modalMediaList) return;
    els.modalMediaList.innerHTML = "";

    const types = { videos: "视频", comics: "漫画", memes: "表情包", couples: "CP 互动", derivatives: "衍生文化", realistic3d: "真人立体" };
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
      // Reserve variant images and show each post once in the combined list.
      // Individual categories still expose every work, including shared CP images.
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
      // Lead with distinct covers, then keep text shortcuts for shared artwork.
      const lists = Array.from(buckets.values());
      const longest = Math.max(...lists.map(list => list.length));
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
        thumbWrap.textContent = viewKey === "comics" ? "页码 ›" : "查看 ›";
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

  function openModal(character, variantIdx, bgMode = "cutout") {
    const wasHidden = els.detailModal.hidden;
    if (wasHidden && document.activeElement && document.activeElement !== document.body) {
      state.modalTriggerEl = document.activeElement;
    }
    state.activeChar = character;
    state.bgMode = bgMode;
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

    for (const [element, value] of [[els.modalAppearance, character.appearance], [els.modalPersonality, character.personality], [els.modalComparison, character.comparison]]) {
      element.closest(".dossier-section").hidden = !value;
      element.textContent = value || "";
    }
    els.modalCouplesSection.open = false;
    renderRelatedCouples(character);
    renderRelatedPeers(character);
    renderRelatedMedia(character);
    const credits = new Set(character.variants.filter(v => v.licenseNote).map(v => v.creator + " · " + v.licenseNote));
    if (character.designSource) credits.add("首批设计和设定摘要来自 @甶丶，按 CC BY-NC-SA 4.0 共享。图谱摘编设定、去背并制作缩略图。");
    els.modalAttribution.textContent = character.attribution || [...credits].join(" ｜ ") ||
      "此档案只列索引。署名和链接沿用作品记录。";

    els.modalVideos.replaceChildren();
    if (character.designSource) {
      for (const [name, url] of [["角色设定原文", character.designSource], ["CC BY-NC-SA 4.0", "https://creativecommons.org/licenses/by-nc-sa/4.0/"]]) {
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
        const a = document.createElement("a");
        a.href = cleanVideoUrl;
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        a.textContent = matchedVideo ? `▶ ${matchedVideo.title}` : `相关 B站视频 ${idx + 1}`;
        els.modalVideos.appendChild(a);
      });
    }

    const groups = { all: character.variants, official: [], fanart: [] };
    const selections = { all: 0, official: 0, fanart: 0 };
    let currentGroup;
    character.variants.forEach(v => groups[v.group === "fanart" ? "fanart" : "official"].push(v));
    const mixed = groups.official.length && groups.fanart.length;
    els.variantGroups.hidden = false;
    const buttons = els.variantGroups.querySelectorAll("button");
    function selectGroup(group, initial) {
      if (currentGroup) selections[currentGroup] = state.activeVariantIndex;
      currentGroup = group;
      state.activeVariants = groups[group];
      state.activeVariantIndex = initial ? state.activeVariants.indexOf(initial) : selections[group];
      buttons.forEach(btn => {
        const selected = btn.dataset.group === group;
        btn.classList.toggle("is-active", selected);
        btn.setAttribute("aria-selected", String(selected));
        btn.tabIndex = selected ? 0 : -1;
        if (selected) els.variantPanel.setAttribute("aria-labelledby", btn.id);
      });
      renderVariantStrip();
      renderModalVariant();
    }
    buttons.forEach(btn => {
      const key = btn.dataset.group;
      btn.hidden = !groups[key].length || (key === "all" && !mixed);
      btn.querySelector(".tab-count").textContent = groups[key].length;
      btn.onclick = () => {
        if (groups[key].length && state.activeVariants !== groups[key]) {
          const selected = state.activeVariants[state.activeVariantIndex];
          selectGroup(key, groups[key].includes(selected) ? selected : undefined);
          syncUrlState(true);
        }
      };
    });
    const initial = character.variants[variantIdx] || character.lead;
    selectGroup(mixed ? "all" : groups.official.length ? "official" : "fanart", initial);
    finishOpenModal();
  }

  function renderVariantStrip() {
    els.variantStrip.innerHTML = "";
    els.variantPanel.hidden = els.variantStrip.hidden = state.activeVariants.length < 2;
    if (els.variantStrip.hidden) return;
    // A multi-page post still has one independently selectable thumbnail per image.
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
    els.detailModal.hidden = true;
    syncDialogState();
    state.activeChar = null;
    els.modalImage.removeAttribute("src");
    syncUrlState();
    const trigger = state.modalTriggerEl;
    state.modalTriggerEl = null;
    if (state.suppressUrlSync) return;
    const target = trigger?.isConnected && trigger.getClientRects().length ? trigger
      : state.favoritesOnly && !els.filterToolbar.hidden ? els.favoriteFilter : document.querySelector("[data-view].is-active");
    target?.focus({ preventScroll: true });
  }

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

  function sizeReaderImage() {
    const img = els.lightboxImage;
    const area = els.lightboxMedia;
    if (!area.classList.contains("is-zoomed") || !img.naturalWidth) {
      img.style.removeProperty("width");
      return;
    }
    // Give long comic pages at least the full viewport width.
    const fit = Math.min(area.clientWidth, area.clientHeight * img.naturalWidth / img.naturalHeight);
    img.style.width = Math.ceil(Math.max(area.clientWidth, fit * 2)) + "px";
    area.scrollLeft = (area.scrollWidth - area.clientWidth) / 2;
    area.scrollTop = 0;
  }

  function setReaderZoom(zoomed) {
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
    els.lightboxZoom.addEventListener("click", () => setReaderZoom(!els.lightboxMedia.classList.contains("is-zoomed")));
    // A swipe can suppress the next synthesized click on touch devices.
    els.lightboxZoom.addEventListener("touchend", event => {
      if (!event.cancelable || event.touches.length || event.changedTouches.length !== 1) return;
      const { clientX, clientY } = event.changedTouches[0];
      if (document.elementFromPoint(clientX, clientY) !== els.lightboxZoom) return;
      event.preventDefault();
      els.lightboxZoom.click();
    }, { passive: false });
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
      const active = btn.dataset.lbbg === state.lightboxBgMode;
      selectTab(btn, active);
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

    if (item.variant) {
      applyImageFallback(els.lightboxImage, item.variant, Boolean(item.useCutout), false, (stage) => {
        if (isCutout && (stage === "file" || stage === "remoteUrl" || stage === "placeholder")) {
          els.lightboxMedia.classList.remove("is-cutout", "is-checker");
          els.lightboxBgToggle.hidden = true;
        }
      });
    } else {
      applyPathFallback(els.lightboxImage, item.src);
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
    syncUrlState();
  }

  function openModalLightbox() {
    if (!state.activeChar) return;
    const c = state.activeChar;
    const total = state.activeVariants.length;
    const items = state.activeVariants.map((v, idx) => {
      const useCutout = Boolean(v.cutoutFile) && state.bgMode === "cutout";
      const suffix = total > 1 ? `（${idx + 1} / ${total}）` : "";
      return {
        variant: v,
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
      if (els.lightboxPageInput) {
        els.lightboxPageInput.value = String(clamped + 1);
      }
      return;
    }
    state.lightboxIndex = clamped;
    if (state.lightboxSource === "modal" && state.activeChar) {
      state.activeVariantIndex = state.lightboxIndex;
      renderModalVariant();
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
    els.lightbox.hidden = true;
    syncDialogState();
    els.lightboxImage.removeAttribute("src");
    state.lightboxItems = [];
    state.lightboxSource = null;
    state.lightboxComicId = null;
    if (els.lightboxComicControls) {
      els.lightboxComicControls.hidden = true;
    }
    syncUrlState();
    const trigger = state.lightboxTriggerEl;
    state.lightboxTriggerEl = null;
    if (state.suppressUrlSync) return;
    const target = trigger?.isConnected && trigger.getClientRects().length ? trigger
      : !els.detailModal.hidden ? els.closeModal : document.querySelector("[data-view].is-active");
    target?.focus({ preventScroll: true });
  }

  function updateBackToTopVisibility() {
    if (!els.backToTop) return;
    const visible = window.scrollY > window.innerHeight;
    els.backToTop.classList.toggle("is-visible", visible);
    els.backToTop.setAttribute("aria-hidden", String(!visible));
    els.backToTop.tabIndex = visible ? 0 : -1;
  }

  function activeDialog() {
    return [els.lightbox, els.videoModal, els.contributeModal, els.detailModal].find(dialog => dialog && !dialog.hidden);
  }

  function syncDialogState() {
    const current = activeDialog();
    document.body.style.overflow = current ? "hidden" : "";
    for (const element of [els.header, document.querySelector("main"), document.querySelector("footer"),
      els.backToTop, els.detailModal, els.contributeModal, els.videoModal]) {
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

  function resetFilters() {
    state.query = "";
    state.category = state.lineage = state.mediaChar = state.mediaStyle = "all";
    state.favoritesOnly = false;
  }

  function bindEvents() {
    window.addEventListener("scroll", () => {
      els.header.classList.toggle("is-scrolled", window.scrollY > 8);
      updateBackToTopVisibility();
    }, { passive: true });

    if (els.backToTop) {
      els.backToTop.addEventListener("click", () => {
        window.scrollTo({ top: 0 });
      });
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
      switchView("gallery");
      window.scrollTo({ top: 0 });
    });

    document.querySelectorAll("[data-view]").forEach((btn) => {
      btn.addEventListener("click", () => {
        switchView(btn.dataset.view);
        window.scrollTo({ top: 0, behavior: "instant" });
      });
    });

    for (const button of els.categoryTabs.children) {
      button.onclick = () => {
        state.category = button.dataset.category;
        render();
      };
    }
    els.favoriteFilter.onclick = () => {
      state.favoritesOnly = !state.favoritesOnly;
      render();
    };
    els.modalFavorite.onclick = () => toggleFavorite(state.activeChar);
    for (const button of els.densitySwitch.children) {
      button.onclick = () => {
        setDensity(button.dataset.density);
        try { localStorage.setItem(DENSITY_KEY, button.dataset.density); } catch { /* session only */ }
      };
    }

    els.bgModeToggle.querySelectorAll("[data-bgmode]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.bgMode = btn.dataset.bgmode;
        renderModalVariant();
        syncUrlState(true);
      });
    });

    els.lineageSelect.addEventListener("change", () => {
      state.lineage = els.lineageSelect.value;
      render();
    });

    // Update the query immediately, then batch the list update during typing.
    const refreshSearch = debounce(() => render(), 90);
    function handleSearchInput(event) {
      if (event.isComposing || els.searchInput.value === state.query) return;
      state.query = els.searchInput.value;
      refreshSearch();
    }
    els.searchInput.addEventListener("input", handleSearchInput);
    els.searchInput.addEventListener("compositionend", handleSearchInput);

    if (els.mediaStyleSelect) {
      els.mediaStyleSelect.addEventListener("change", () => {
        state.mediaStyle = els.mediaStyleSelect.value;
        render();
      });
    }

    if (els.mediaCharSelect) {
      els.mediaCharSelect.addEventListener("change", () => {
        state.mediaChar = els.mediaCharSelect.value;
        render();
      });
    }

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
        const index = character.variants.indexOf(variant);
        if (index !== state.activeChar.leadIndex) params.set("variant", index + 1);
        if (state.bgMode === "original") params.set("bg", "original");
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

    els.closeModal.addEventListener("click", closeModal);
    els.detailModal.addEventListener("click", (e) => {
      if (e.target === els.detailModal) closeModal();
    });

    function openContributeModal() {
      if (!els.contributeModal) return;
      state.contributeTriggerEl = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      els.contributeModal.hidden = false;
      syncDialogState();
      if (els.closeContributeModal) {
        els.closeContributeModal.focus();
      }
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

    if (els.openContributeBtn) {
      els.openContributeBtn.addEventListener("click", openContributeModal);
    }
    if (els.closeContributeModal) {
      els.closeContributeModal.addEventListener("click", closeContributeModal);
    }
    if (els.contributeModal) {
      els.contributeModal.addEventListener("click", (e) => {
        if (e.target === els.contributeModal) closeContributeModal();
      });
    }
    if (els.closeVideoModal) {
      els.closeVideoModal.addEventListener("click", () => closeVideoModal());
    }
    if (els.videoModal) {
      els.videoModal.addEventListener("click", (e) => {
        if (e.target === els.videoModal) closeVideoModal();
      });
    }
    if (els.videoModalPrev) {
      els.videoModalPrev.addEventListener("click", () => stepVideoModal(-1));
    }
    if (els.videoModalNext) {
      els.videoModalNext.addEventListener("click", () => stepVideoModal(1));
    }
    if (els.copyContributeTemplateBtn) {
      els.copyContributeTemplateBtn.addEventListener("click", async () => {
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
    }

    bindReaderControls();
    els.openLightbox.addEventListener("click", openModalLightbox);
    els.modalImage.addEventListener("click", openModalLightbox);
    els.modalImage.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        openModalLightbox();
      }
    });
    els.lightboxBgToggle.querySelectorAll("[data-lbbg]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.lightboxBgMode = btn.dataset.lbbg;
        renderLightboxItem();
      });
    });
    els.lightboxPrev.addEventListener("click", () => stepLightbox(-1));
    els.lightboxNext.addEventListener("click", () => stepLightbox(1));
    els.closeLightbox.addEventListener("click", closeLightbox);
    els.lightbox.addEventListener("click", (e) => {
      if (e.target === els.lightbox || (e.target === els.lightboxMedia && !els.lightboxMedia.classList.contains("is-zoomed"))) closeLightbox();
    });

    let touchStartX = 0;
    let touchStartY = 0;
    let touchTracking = false;
    els.lightboxMedia.addEventListener("touchstart", (e) => {
      if (els.lightboxMedia.classList.contains("is-zoomed") || !e.touches || e.touches.length !== 1) {
        touchTracking = false;
        return;
      }
      touchStartX = e.touches[0].clientX;
      touchStartY = e.touches[0].clientY;
      touchTracking = true;
    }, { passive: true });

    els.lightboxMedia.addEventListener("touchcancel", () => {
      touchTracking = false;
    }, { passive: true });

    els.lightboxMedia.addEventListener("touchend", (e) => {
      if (!touchTracking || !e.changedTouches || e.changedTouches.length !== 1) {
        touchTracking = false;
        return;
      }
      touchTracking = false;
      if (state.lightboxItems.length <= 1) return;
      const dx = e.changedTouches[0].clientX - touchStartX;
      const dy = e.changedTouches[0].clientY - touchStartY;
      if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy)) {
        if (e.cancelable) e.preventDefault();
        stepLightbox(dx < 0 ? 1 : -1);
      }
    }, { passive: false });

    window.addEventListener("keydown", (e) => {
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
        if (!els.lightbox.hidden) {
          closeLightbox();
        } else if (els.videoModal && !els.videoModal.hidden) {
          closeVideoModal();
        } else if (els.contributeModal && !els.contributeModal.hidden) {
          closeContributeModal();
        } else if (!els.detailModal.hidden) {
          closeModal();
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

  function restoreFromUrl() {
    if (!state.data || lastRoute === location.href) return;
    const hash = new URLSearchParams(location.hash.slice(1));
    const params = hash.size ? hash : new URLSearchParams(location.search);
    const find = (list, key) => list?.find(item => item.id.toLowerCase() === params.get(key)?.toLowerCase());
    let character = find(state.data.characters, "char");
    let variantIndex = Number(params.get("variant")) - 1;
    // Older links used Azure as a temporary home for two Windows group pictures.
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
    const tab = params.get("tab") || params.get("view") ||
      (character ? "gallery" : video ? "videos" : comic ? "comics" : cp ? "couples" : "gallery");
    const scroll = history.state?.scroll;
    state.suppressUrlSync = true;
    try {
      if (!els.lightbox.hidden) closeLightbox();
      if (els.videoModal && !els.videoModal.hidden) closeVideoModal(true);
      if (!els.detailModal.hidden) closeModal();
      state.query = params.get("q") || "";
      state.favoritesOnly = params.get("saved") === "1";
      const category = params.get("category");
      state.category = [...els.categoryTabs.children].some(b => b.dataset.category === category) ? category : "all";
      const lineage = params.get("lineage");
      state.lineage = [...els.lineageSelect.options].some(o => o.value === lineage) ? lineage : "all";
      switchView(tab, {
        cpId: cp?.id, mediaChar: params.get("mediaChar") || "all",
        mediaStyle: params.get("mediaStyle") || "all"
      });
      if (character) openModal(character, variantIndex, params.get("bg") === "original" ? "original" : "cutout");
      if (video) {
        const videoList = getFilteredMediaItems("videos");
        const vIdx = videoList.indexOf(video);
        openVideoModal(vIdx >= 0 ? videoList : [video], Math.max(0, vIdx));
      } else if (comic) openComicLightbox(comic, pageIndex);
      else if (cp && hash.has("cp")) openCoupleLightbox(cp, pageIndex);
      else if (character && params.has("zoom")) openModalLightbox();
      else if (params.has("work")) {
        const section = params.get("media");
        if (Object.hasOwn(MEDIA_VIEWS, section) && section !== "comics") {
          const items = character ? state.data[section].filter(item => getMediaCharacterIds(item).includes(character.id))
            : getFilteredMediaItems(section);
          const index = items.findIndex(item => item.id === params.get("work"));
          if (index >= 0) {
            if (items[index].images?.length > 1) openItemImagesLightbox(items[index], section, pageIndex ?? 0);
            else openMediaLightbox(items, index, section);
          }
        }
      }
      if (Number.isFinite(scroll)) window.scrollTo({ top: scroll, behavior: "instant" });
      else if (cp && !character) highlightAndScrollCard(document.getElementById(`couple-${cp.id}`));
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
      const badge = document.createElement("span");
      badge.className = "gap-badge is-high";
      badge.textContent = "征集原画";
      titleRow.append(strong, badge);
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
      const badge = document.createElement("span");
      badge.className = "gap-badge";
      badge.textContent = "待建档";
      titleRow.append(strong, badge);
      const p = document.createElement("p");
      p.textContent = desc;
      item.append(titleRow, p);
      list.append(item);
    }
    list.closest("section").hidden = !list.childElementCount;
  }

  async function init() {
    restoreEarlyTheme();
    document.getElementById("cutoutCheckLink").hidden = !isLocalDevHost();
    if (els.zzpSpecialLink) els.zzpSpecialLink.hidden = !isLocalAssetEnv();
    document.querySelector(".edition-note").hidden = !publicEdition;
    document.getElementById("publicCredits").hidden = !publicEdition;
    document.getElementById("localCredits").hidden = publicEdition;
    try {
      const data = await loadData();
      if (publicEdition) (await window.atlasMediaReady)?.(data);
      state.data = { ...data, characters: data.characters.map(prepareCharacter) };
      // Keep variant indices stable for existing deep links.
      state.data.characters.sort((a, b) => Number(isBundled(b.lead.file)) - Number(isBundled(a.lead.file)));
      state.data.memes?.sort((a, b) => Number(isBundled(b.file)) - Number(isBundled(a.file)));
      state.cutoutMap = new Map(state.data.characters.flatMap(c =>
        c.variants.filter(v => v.cutoutFile).map(v => [v.cutoutFile, v])
      ));
      buildSearchIndexes(state.data);
      restorePreferences();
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
        ["memes", "表情包"],
        ["derivatives", "AI衍生文化"],
        ["realistic3d", "真人立体"],
        ["comics", "同人漫画"],
        ["videos", "部视频"]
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
      els.resultsSummary.textContent = err.message;
    }
  }

  init();
})();
