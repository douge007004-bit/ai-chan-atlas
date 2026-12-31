(function () {
  "use strict";

  const LAYOUT_KEY = "ai_girls_atlas_artworks_layout_v1";
  const COLS_KEY = "ai_girls_atlas_artworks_cols_v1";
  const PURE_KEY = "ai_girls_atlas_artworks_pure_v1";
  const SAVED_WORKS_KEY = "ai_girls_atlas_saved_works_v1";
  const SCROLL_SNAP_KEY = "ai_girls_atlas_artworks_scroll_v1";
  const BATCH_SIZE = 36;

  function loadSavedWorks() {
    try {
      const raw = JSON.parse(localStorage.getItem(SAVED_WORKS_KEY));
      return new Set(Array.isArray(raw) ? raw.filter(Boolean) : []);
    } catch {
      return new Set();
    }
  }

  function persistSavedWorks(set) {
    try {
      localStorage.setItem(SAVED_WORKS_KEY, JSON.stringify([...set]));
      return true;
    } catch {
      return false;
    }
  }

  function buildCatalog(characters, helpers) {
    const byKey = new Map();
    for (const c of characters || []) {
      for (let i = 0; i < (c.variants || []).length; i++) {
        const v = c.variants[i];
        if (!v || !v.file) continue;
        const key = v.workId || v.file;
        if (!byKey.has(key)) {
          byKey.set(key, {
            workId: key,
            file: v.file,
            cutoutFile: v.cutoutFile || null,
            thumbFile: v.thumbFile || null,
            remoteUrl: v.remoteUrl || null,
            label: v.label || "",
            title: v.title || v.label || "",
            creator: v.creator || c.creator || "",
            artist: v.artist || helpers.illustrator(v.creator || c.creator),
            sourceUrl: v.originalSource || v.sourceUrl || "",
            additionalSources: v.additionalSources || [],
            license: v.license || v.licenseNote || "",
            artType: v.artType || "base",
            tags: v.tags || {},
            width: v.width || 0,
            height: v.height || 0,
            reviewStatus: v.reviewStatus || "inferred",
            reviewReason: v.reviewReason || "",
            classificationSource: v.classificationSource || "inferred",
            primaryChar: c,
            primaryVariantIndex: i,
            variant: v,
            variants: [v],
            characters: [c],
            characterIds: [c.id],
            isBundled: helpers.isBundled(v.file)
          });
        } else {
          const entry = byKey.get(key);
          entry.variants.push(v);
          if (!entry.characterIds.includes(c.id)) {
            entry.characters.push(c);
            entry.characterIds.push(c.id);
          }
          if (!entry.cutoutFile && v.cutoutFile) entry.cutoutFile = v.cutoutFile;
          if (!entry.sourceUrl && (v.originalSource || v.sourceUrl)) {
            entry.sourceUrl = v.originalSource || v.sourceUrl;
          }
        }
      }
    }

    const list = [...byKey.values()];
    for (const entry of list) {
      const charTerms = entry.characters.flatMap(c => [c.id, c.name, c.model, c.lineage, ...(c.aliases || [])]);
      const artist = window.AtlasShared?.getArtistMeta(entry.artist);
      entry._searchIndex = [
        entry.workId,
        entry.artist,
        artist?.id,
        ...(artist?.aliases || []),
        entry.creator,
        helpers.artNames.get(entry.artType) || "",
        ...charTerms,
        ...entry.variants.flatMap(v => [
          v.label, v.title, v.designNote, v.publishedAt, v.creator,
          ...Object.values(v.tags || {}).flat(),
          ...(v.additionalSources || []).map(s => s.creator)
        ])
      ].map(helpers.normalizeTerm).join(" ");
    }
    return list;
  }

  function createController(deps) {
    const TAX = window.AtlasTaxonomy;
    const gState = {
      catalog: [],
      filtered: [],
      layout: "masonry",
      cols: 4,
      pureMode: false,
      charId: "all",
      artist: "all",
      artKey: "all",
      tagFilters: TAX ? TAX.emptyTagFilters() : {},
      tagFiltersOpen: false,
      advancedDrawerOpen: false,
      onlyNeedsReview: false,
      onlyCutout: false,
      savedOnly: false,
      shuffled: false,
      shuffleSeed: 0,
      savedWorks: loadSavedWorks(),
      renderedCount: 0,
      savedScrollY: 0,
      scrollSnapshot: null,
      pendingRestore: false,
      observer: null,
      masonryColumns: [],
      masonryHeights: []
    };

    function getFilterSignature() {
      const q = (deps.searchWords?.() || []).join(" ");
      const tagStr = TAX ? TAX.serializeTagFilters(gState.tagFilters) : "";
      return JSON.stringify([
        q,
        gState.charId,
        gState.artist,
        gState.artKey,
        gState.onlyCutout ? 1 : 0,
        gState.savedOnly ? 1 : 0,
        gState.onlyNeedsReview ? 1 : 0,
        gState.layout,
        gState.cols,
        gState.pureMode ? 1 : 0,
        gState.shuffled ? gState.shuffleSeed : 0,
        tagStr
      ]);
    }

    function readSessionSnapshot() {
      if (gState.scrollSnapshot) return gState.scrollSnapshot;
      try {
        const raw = JSON.parse(sessionStorage.getItem(SCROLL_SNAP_KEY) || "null");
        if (raw && typeof raw === "object" && raw.signature) {
          gState.scrollSnapshot = raw;
          return raw;
        }
      } catch {
        /* ignore sessionStorage errors */
      }
      return null;
    }

    function captureScrollSnapshot() {
      if (!deps.isActiveView() || !deps.viewEl) return null;
      const cards = deps.viewEl.querySelectorAll(".artwork-card[data-work-id]");
      if (!cards.length) return null;
      const headerEl = document.getElementById("siteHeader");
      const stickyBottom = (headerEl ? headerEl.getBoundingClientRect().bottom : 66) + 8;
      let anchorCard = null;
      let bestTop = Infinity;
      for (const card of cards) {
        const rect = card.getBoundingClientRect();
        if (rect.height <= 0) continue;
        if (rect.bottom > stickyBottom && rect.top < window.innerHeight) {
          if (rect.top >= stickyBottom - 20 && rect.top < bestTop) {
            bestTop = rect.top;
            anchorCard = card;
          } else if (!anchorCard) {
            anchorCard = card;
            bestTop = rect.top;
          }
        }
      }
      if (!anchorCard) anchorCard = cards[0];
      const anchorRect = anchorCard.getBoundingClientRect();
      const snap = {
        signature: getFilterSignature(),
        anchorWorkId: anchorCard.dataset.workId || "",
        anchorOffsetTop: Math.round(anchorRect.top),
        renderedCount: gState.renderedCount,
        scrollY: Math.round(window.scrollY),
        shuffled: gState.shuffled,
        shuffleSeed: gState.shuffleSeed,
        ts: Date.now()
      };
      gState.scrollSnapshot = snap;
      gState.savedScrollY = snap.scrollY;
      try {
        sessionStorage.setItem(SCROLL_SNAP_KEY, JSON.stringify(snap));
      } catch {
        /* ignore */
      }
      return snap;
    }

    let scrollCaptureRaf = 0;
    window.addEventListener("scroll", () => {
      if (!deps.isActiveView() || scrollCaptureRaf) return;
      scrollCaptureRaf = requestAnimationFrame(() => {
        scrollCaptureRaf = 0;
        if (deps.isActiveView()) captureScrollSnapshot();
      });
    }, { passive: true });

    try {
      const savedLayout = localStorage.getItem(LAYOUT_KEY);
      if (["standard", "compact", "masonry"].includes(savedLayout)) gState.layout = savedLayout;
      const savedCols = Number(localStorage.getItem(COLS_KEY));
      if (Number.isInteger(savedCols) && savedCols >= 2 && savedCols <= 6) gState.cols = savedCols;
      gState.pureMode = localStorage.getItem(PURE_KEY) === "1";
    } catch {
      /* session defaults */
    }

    function refreshCatalog(characters) {
      gState.catalog = buildCatalog(characters, deps);
    }

    function reloadSavedWorks() {
      const latest = loadSavedWorks();
      gState.savedWorks.clear();
      latest.forEach(id => gState.savedWorks.add(id));
      syncSavedWorks(false);
    }

    function syncSavedWorks(write = true) {
      const persisted = !write || persistSavedWorks(gState.savedWorks);
      document.querySelectorAll("[data-save-work]").forEach(btn => {
        const now = gState.savedWorks.has(btn.dataset.saveWork);
        btn.setAttribute("aria-pressed", String(now));
        btn.title = now ? "取消收藏此画作" : "收藏此画作";
      });
      document.querySelectorAll("[data-saved-works-counter]").forEach(btn => {
        btn.textContent = `单图收藏 ${gState.savedWorks.size}`;
      });
      if (gState.savedOnly && deps.isActiveView()) render();
      if (!persisted) deps.showToast("浏览器存储不可用，收藏仅在本页有效");
      return persisted;
    }

    function toggleSaveWork(workId) {
      if (!workId) return false;
      const saved = gState.savedWorks.has(workId);
      if (saved) {
        if (deps.confirmUnsave?.(workId) === false) return null;
        gState.savedWorks.delete(workId);
        deps.onUnsave?.(workId);
      } else gState.savedWorks.add(workId);
      syncSavedWorks();
      return !saved;
    }

    function effectiveCols() {
      const vw = window.innerWidth || 1280;
      if (vw <= 520) return Math.min(gState.cols, 2);
      if (vw <= 860) return Math.min(gState.cols, 3);
      if (vw <= 1180) return Math.min(gState.cols, 4);
      return gState.cols;
    }

    function seededShuffle(items, seed) {
      const arr = [...items];
      let s = (seed || 1) >>> 0;
      for (let i = arr.length - 1; i > 0; i--) {
        s = (Math.imul(1664525, s) + 1013904223) >>> 0;
        const j = s % (i + 1);
        const tmp = arr[i];
        arr[i] = arr[j];
        arr[j] = tmp;
      }
      return arr;
    }

    function searchCatalog(words) {
      return window.AtlasShared.searchIndex(gState.catalog, words,
        entry => [entry.workId, ...entry.variants.flatMap(v => [v.label, v.title])]);
    }

    function computeFiltered(queryWords) {
      const base = searchCatalog(queryWords).items.filter(entry => {
        if (gState.savedOnly && !gState.savedWorks.has(entry.workId)) return false;
        if (gState.onlyCutout && !entry.cutoutFile) return false;
        if (gState.charId !== "all" && !entry.characterIds.includes(gState.charId)) return false;
        if (gState.artist !== "all" && entry.artist !== gState.artist) return false;
        return true;
      });
      const artMatched = base.filter(entry => deps.matchesArt(entry, gState.artKey));
      const fullyMatched = artMatched.filter(entry =>
        !TAX || TAX.matchesTagFilters(entry, gState.tagFilters, gState.onlyNeedsReview)
      );
      const finalItems = gState.shuffled
        ? seededShuffle(fullyMatched, gState.shuffleSeed)
        : fullyMatched;
      return { base, artMatched, items: finalItems };
    }

    function hasActiveFilters() {
      return gState.charId !== "all"
        || gState.artist !== "all"
        || gState.artKey !== "all"
        || gState.onlyCutout
        || gState.savedOnly
        || gState.onlyNeedsReview
        || Boolean(TAX && TAX.countActiveTags(gState.tagFilters) > 0);
    }

    function resetFilters() {
      gState.charId = "all";
      gState.artist = "all";
      gState.artKey = "all";
      gState.onlyCutout = false;
      gState.savedOnly = false;
      gState.onlyNeedsReview = false;
      gState.shuffled = false;
      if (TAX) gState.tagFilters = TAX.emptyTagFilters();
    }

    function writeUrlParams(params) {
      if (gState.layout !== "masonry") params.set("glayout", gState.layout);
      if (gState.cols !== 4) params.set("cols", String(gState.cols));
      if (gState.pureMode) params.set("pure", "1");
      if (gState.charId !== "all") params.set("gchar", gState.charId);
      if (gState.artist !== "all") params.set("gartist", gState.artist);
      if (gState.artKey !== "all") params.set("wart", gState.artKey);
      if (gState.onlyCutout) params.set("cutout", "1");
      if (gState.savedOnly) params.set("wsaved", "1");
      if (gState.onlyNeedsReview) params.set("wreview", "1");
      if (gState.shuffled && gState.shuffleSeed) params.set("shuffle", String(gState.shuffleSeed));
      if (TAX) {
        const tagStr = TAX.serializeTagFilters(gState.tagFilters);
        if (tagStr) params.set("wtags", tagStr);
      }
    }

    function readUrlParams(params) {
      const gl = params.get("glayout");
      if (["standard", "compact", "masonry"].includes(gl)) gState.layout = gl;
      const cols = Number(params.get("cols"));
      if (Number.isInteger(cols) && cols >= 2 && cols <= 6) gState.cols = cols;
      if (params.has("pure")) gState.pureMode = params.get("pure") === "1";
      gState.charId = params.get("gchar") || "all";
      gState.artist = params.get("gartist") || "all";
      const art = params.get("wart") || params.get("art");
      gState.artKey = art && deps.artNames.has(art) ? art : "all";
      gState.onlyCutout = params.get("cutout") === "1";
      gState.savedOnly = params.get("wsaved") === "1" || params.get("saved") === "1";
      gState.onlyNeedsReview = params.get("wreview") === "1" || params.get("review") === "1";
      const seed = Number(params.get("shuffle"));
      if (Number.isInteger(seed) && seed > 0) {
        gState.shuffled = true;
        gState.shuffleSeed = seed;
      } else {
        gState.shuffled = false;
      }
      if (TAX) {
        gState.tagFilters = TAX.parseTagFilters(params.get("wtags") || params.get("tags") || "");
        if (TAX.countActiveTags(gState.tagFilters) > 0) gState.tagFiltersOpen = true;
      }
    }

    function openItemInLightbox(items, idx, opts = {}) {
      if (!opts.restoring && deps.isActiveView()) captureScrollSnapshot();
      const lbItems = items.map((entry, i) => {
        const charNames = entry.characters.map(c => c.name).join(" / ");
        const useCutout = Boolean(entry.cutoutFile) && !(i === idx && opts.original);
        return {
          workId: entry.workId,
          variant: entry.variant,
          src: entry.file,
          thumbFile: entry.thumbFile,
          character: entry.primaryChar,
          characters: entry.characters,
          artType: entry.artType,
          tags: entry.tags,
          width: entry.width,
          height: entry.height,
          creator: entry.creator,
          license: entry.license,
          sourceUrl: entry.sourceUrl,
          useCutout,
          isCutout: useCutout,
          alt: `${charNames} · ${entry.label}`,
          caption: `${charNames} · ${entry.label}${entry.creator ? " · " + entry.creator : ""}（${i + 1} / ${items.length}）`
        };
      });
      deps.openLightboxWithItems(lbItems, idx, "artworks");
    }

    function openRandomWork() {
      const pool = gState.filtered.length ? gState.filtered : gState.catalog;
      if (!pool.length) return;
      const idx = Math.floor(Math.random() * pool.length);
      openItemInLightbox(pool, idx);
    }

    function createArtworkCard(entry, index, list, preview = false) {
      const pure = !preview && gState.pureMode;
      const card = document.createElement("article");
      card.className = "artwork-card" + (pure ? " is-pure" : "");
      card.dataset.workId = entry.workId;

      const stage = document.createElement("div");
      const isCutout = Boolean(entry.cutoutFile);
      stage.className = "artwork-card-stage" + (isCutout ? " is-cutout" : "");
      if (!preview && gState.layout === "masonry") {
        if (entry.width > 0 && entry.height > 0) {
          stage.style.aspectRatio = `${entry.width} / ${entry.height}`;
        } else {
          stage.style.aspectRatio = "3 / 4";
        }
      }

      const img = document.createElement("img");
      img.alt = `${entry.primaryChar.name} ${entry.label}`;
      img.loading = "lazy";
      img.decoding = "async";
      img.tabIndex = 0;
      img.setAttribute("role", "button");
      img.setAttribute("aria-label", `查看大图：${entry.primaryChar.name} ${entry.label}`);
      if (isCutout) img.className = "is-cutout";
      deps.applyImageFallback(img, entry.variant, isCutout, true, (fbStage) => {
        if (isCutout && (fbStage === "file" || fbStage === "remoteUrl" || fbStage === "placeholder")) {
          stage.classList.remove("is-cutout");
          img.classList.remove("is-cutout");
        }
      });
      img.addEventListener("click", () => openItemInLightbox(list, index));
      img.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          openItemInLightbox(list, index);
        }
      });
      stage.appendChild(img);

      // Quick floating action bar (save + compare hook).
      const overlayActions = document.createElement("div");
      overlayActions.className = "artwork-card-actions";

      const saveBtn = document.createElement("button");
      saveBtn.type = "button";
      saveBtn.className = "artwork-icon-btn artwork-save-btn";
      saveBtn.dataset.saveWork = entry.workId;
      const isSaved = gState.savedWorks.has(entry.workId);
      saveBtn.setAttribute("aria-pressed", String(isSaved));
      saveBtn.setAttribute("aria-label", `收藏画作 ${entry.label}`);
      saveBtn.title = isSaved ? "取消收藏此画作" : "收藏此画作";
      saveBtn.appendChild(deps.icon("heart"));
      saveBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        const now = toggleSaveWork(entry.workId);
        if (now === null) return;
        deps.showToast(now ? `已收藏《${entry.label}》` : `已取消收藏《${entry.label}》`);
      });
      overlayActions.appendChild(saveBtn);

      if (window.AtlasCompare && typeof window.AtlasCompare.createAddButton === "function") {
        overlayActions.appendChild(window.AtlasCompare.createAddButton(entry));
      }
      stage.appendChild(overlayActions);

      card.appendChild(stage);

      if (!pure) {
        const body = document.createElement("div");
        body.className = "artwork-card-body";

        const titleRow = document.createElement("div");
        titleRow.className = "artwork-card-title-row";
        const titleBtn = document.createElement("button");
        titleBtn.type = "button";
        titleBtn.className = "artwork-card-title";
        titleBtn.textContent = entry.label;
        titleBtn.addEventListener("click", () => openItemInLightbox(list, index));
        titleRow.appendChild(titleBtn);

        const metaRow = document.createElement("div");
        metaRow.className = "artwork-card-meta";

        const charBtn = document.createElement("button");
        charBtn.type = "button";
        charBtn.className = "artwork-card-char";
        charBtn.textContent = entry.characters.length > 1
          ? `${entry.primaryChar.name} 等 ${entry.characters.length} 人`
          : entry.primaryChar.name;
        charBtn.addEventListener("click", () => deps.openCharacter(entry.primaryChar, entry.primaryVariantIndex));
        metaRow.appendChild(charBtn);

        const sep = document.createElement("span");
        sep.className = "artwork-meta-sep";
        sep.textContent = "·";
        metaRow.appendChild(sep);

        const artistSpan = document.createElement("span");
        artistSpan.className = "artwork-card-artist";
        artistSpan.textContent = entry.artist;
        metaRow.appendChild(artistSpan);

        if (entry.sourceUrl) {
          const srcLink = document.createElement("a");
          srcLink.className = "artwork-card-src";
          srcLink.href = entry.sourceUrl;
          srcLink.target = "_blank";
          srcLink.rel = "noopener noreferrer";
          srcLink.textContent = "出处 ↗";
          srcLink.title = "前往原作者原帖出处";
          metaRow.appendChild(srcLink);
        }

        body.append(titleRow, metaRow);
        card.appendChild(body);
      }

      return card;
    }

    function teardownObserver() {
      if (gState.observer) {
        gState.observer.disconnect();
        gState.observer = null;
      }
    }

    function appendNextBatch(gridHost, sentinelEl) {
      const items = gState.filtered;
      if (gState.renderedCount >= items.length) {
        if (sentinelEl) sentinelEl.hidden = true;
        teardownObserver();
        return;
      }
      const end = Math.min(items.length, gState.renderedCount + BATCH_SIZE);

      if (gState.layout === "masonry") {
        for (let i = gState.renderedCount; i < end; i++) {
          const entry = items[i];
          const card = createArtworkCard(entry, i, items);
          let minIdx = 0;
          for (let c = 1; c < gState.masonryHeights.length; c++) {
            if (gState.masonryHeights[c] < gState.masonryHeights[minIdx]) minIdx = c;
          }
          gState.masonryColumns[minIdx].appendChild(card);
          const ratioH = (entry.width > 0 && entry.height > 0)
            ? Math.min(2.2, Math.max(0.45, entry.height / entry.width))
            : 1.25;
          gState.masonryHeights[minIdx] += ratioH + (gState.pureMode ? 0.08 : 0.32);
        }
      } else {
        const frag = document.createDocumentFragment();
        for (let i = gState.renderedCount; i < end; i++) {
          frag.appendChild(createArtworkCard(items[i], i, items));
        }
        gridHost.appendChild(frag);
      }

      gState.renderedCount = end;
      if (sentinelEl) {
        const remain = items.length - end;
        sentinelEl.hidden = remain <= 0;
        if (remain > 0) {
          sentinelEl.textContent = `继续加载剩余 ${remain} 张作品`;
        }
      }
    }

    function countAdvancedFilters() {
      let n = 0;
      if (gState.onlyCutout) n++;
      if (gState.onlyNeedsReview) n++;
      if (gState.shuffled) n++;
      if (gState.artKey !== "all" && !["portrait", "design", "illustration", "ensemble"].includes(gState.artKey)) n++;
      if (TAX) n += TAX.countActiveTags(gState.tagFilters);
      return n;
    }

    function renderToolbar(toolbarEl, baseItems, artMatchedItems, finalCount) {
      if (!toolbarEl) return;
      toolbarEl.replaceChildren();
      toolbarEl.classList.toggle("is-pure-mode", gState.pureMode);

      const makeToggle = (label, active, onClick, title = "") => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "artworks-toggle-btn" + (active ? " is-active" : "");
        btn.setAttribute("aria-pressed", String(active));
        btn.textContent = label;
        if (title) btn.title = title;
        btn.addEventListener("click", onClick);
        return btn;
      };

      // Pure-view minimal bar maximizes vertical space for artworks while keeping instant controls.
      if (gState.pureMode) {
        const pureBar = document.createElement("div");
        pureBar.className = "artworks-pure-bar";

        const hitPill = document.createElement("span");
        hitPill.className = "artworks-hit-pill";
        hitPill.textContent = `纯看图模式 · 共 ${finalCount} 张`;

        const layoutSeg = document.createElement("div");
        layoutSeg.className = "segmented segmented-compact";
        for (const [key, label] of [["masonry", "瀑布流"], ["standard", "标准"], ["compact", "紧凑"]]) {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "segmented-item" + (gState.layout === key ? " is-active" : "");
          btn.textContent = label;
          btn.addEventListener("click", () => {
            if (gState.layout === key) return;
            gState.layout = key;
            try { localStorage.setItem(LAYOUT_KEY, key); } catch {}
            render();
          });
          layoutSeg.appendChild(btn);
        }

        const randomBtn = makeToggle("随机赏图", false, openRandomWork);
        const exitBtn = makeToggle("退出纯看图", true, () => {
          gState.pureMode = false;
          try { localStorage.setItem(PURE_KEY, "0"); } catch {}
          render();
        });
        pureBar.append(hitPill, layoutSeg, randomBtn, exitBtn);
        toolbarEl.appendChild(pureBar);
        return;
      }

      // ---- Tier 1: Primary Filters (Character, Artist, 4-Group Art Categories, Advanced Drawer Toggle, Live Hit Count) ----
      const tier1 = document.createElement("div");
      tier1.className = "artworks-tier-row artworks-tier-primary";

      const charCounts = new Map();
      for (const entry of gState.catalog) {
        for (const c of entry.characters) charCounts.set(c.id, (charCounts.get(c.id) || 0) + 1);
      }
      const charSel = document.createElement("select");
      charSel.className = "control-select";
      charSel.setAttribute("aria-label", "按角色筛选画作");
      charSel.add(new Option("全部角色", "all"));
      [...charCounts.entries()]
        .sort((a, b) => b[1] - a[1])
        .forEach(([cid, cnt]) => {
          const ch = deps.getChar(cid);
          if (ch) charSel.add(new Option(`${ch.name} · ${cnt}`, cid));
        });
      charSel.value = gState.charId;
      charSel.addEventListener("change", () => {
        gState.charId = charSel.value;
        render();
      });

      const artistCounts = new Map();
      for (const entry of gState.catalog) {
        artistCounts.set(entry.artist, (artistCounts.get(entry.artist) || 0) + 1);
      }
      const artistSel = document.createElement("select");
      artistSel.className = "control-select";
      artistSel.setAttribute("aria-label", "按画师筛选画作");
      artistSel.add(new Option("全部画师", "all"));
      [...artistCounts.entries()]
        .sort((a, b) => b[1] - a[1])
        .forEach(([name, cnt]) => artistSel.add(new Option(`${name} · ${cnt}`, name)));
      artistSel.value = gState.artist;
      artistSel.addEventListener("change", () => {
        gState.artist = artistSel.value;
        render();
      });

      const groupsEl = document.createElement("div");
      groupsEl.className = "art-groups artworks-compact-groups";
      groupsEl.setAttribute("role", "group");
      groupsEl.setAttribute("aria-label", "按作品大类筛选");
      const typeSel = document.createElement("select");
      typeSel.className = "control-select";
      typeSel.setAttribute("aria-label", "按作品细分类筛选");
      const tagFilteredBase = baseItems.filter(v => !TAX || TAX.matchesTagFilters(v, gState.tagFilters, gState.onlyNeedsReview));
      deps.renderArtFilters(groupsEl, typeSel, tagFilteredBase, gState.artKey, nextKey => {
        gState.artKey = nextKey;
        render();
      });

      const advCount = countAdvancedFilters();
      const drawerBtn = makeToggle(
        advCount > 0 ? `高级筛选 (${advCount})` : "高级筛选",
        gState.advancedDrawerOpen || advCount > 0,
        () => {
          gState.advancedDrawerOpen = !gState.advancedDrawerOpen;
          if (gState.advancedDrawerOpen) gState.tagFiltersOpen = true;
          render(false);
        },
        "展开多维标签、细分类、透明去背与待核实等高级筛选条件"
      );
      drawerBtn.setAttribute("aria-expanded", String(gState.advancedDrawerOpen));

      const hitPill = document.createElement("span");
      hitPill.className = "artworks-hit-pill";
      hitPill.textContent = `命中 ${finalCount} / ${gState.catalog.length}`;

      tier1.append(charSel, artistSel, groupsEl, drawerBtn, hitPill);
      toolbarEl.appendChild(tier1);

      // ---- Tier 2: Layout, Columns, Saved Works, Random, Pure View ----
      const tier2 = document.createElement("div");
      tier2.className = "artworks-tier-row artworks-tier-view";

      const layoutSeg = document.createElement("div");
      layoutSeg.className = "segmented segmented-compact";
      layoutSeg.setAttribute("role", "tablist");
      layoutSeg.setAttribute("aria-label", "画廊布局");
      for (const [key, label] of [["masonry", "瀑布流"], ["standard", "标准网格"], ["compact", "紧凑网格"]]) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "segmented-item" + (gState.layout === key ? " is-active" : "");
        btn.setAttribute("role", "tab");
        btn.setAttribute("aria-selected", String(gState.layout === key));
        btn.textContent = label;
        btn.addEventListener("click", () => {
          if (gState.layout === key) return;
          gState.layout = key;
          try { localStorage.setItem(LAYOUT_KEY, key); } catch {}
          render();
        });
        layoutSeg.appendChild(btn);
      }

      const colsWrap = document.createElement("label");
      colsWrap.className = "artworks-cols-control";
      const colsLabel = document.createElement("span");
      colsLabel.textContent = `每行 ${gState.cols} 列`;
      const colsRange = document.createElement("input");
      colsRange.type = "range";
      colsRange.min = "2";
      colsRange.max = "6";
      colsRange.step = "1";
      colsRange.value = String(gState.cols);
      colsRange.setAttribute("aria-label", "每行显示图片数量");
      colsRange.addEventListener("input", () => {
        const val = Number(colsRange.value);
        if (!Number.isInteger(val) || val < 2 || val > 6) return;
        gState.cols = val;
        colsLabel.textContent = `每行 ${val} 列`;
        try { localStorage.setItem(COLS_KEY, String(val)); } catch {}
        render();
      });
      colsWrap.append(colsLabel, colsRange);

      const viewBtns = document.createElement("div");
      viewBtns.className = "artworks-bar-controls";

      const savedBtn = makeToggle(`单图收藏 ${gState.savedWorks.size}`, gState.savedOnly, () => {
        gState.savedOnly = !gState.savedOnly;
        render();
      });
      savedBtn.setAttribute("data-saved-works-counter", "1");

      const randomBtn = document.createElement("button");
      randomBtn.type = "button";
      randomBtn.className = "artworks-toggle-btn";
      randomBtn.textContent = "随机赏图";
      randomBtn.title = "从当前筛选结果随机打开一张高清大图";
      randomBtn.addEventListener("click", openRandomWork);

      const pureBtn = makeToggle("纯看图", gState.pureMode, () => {
        gState.pureMode = !gState.pureMode;
        try { localStorage.setItem(PURE_KEY, gState.pureMode ? "1" : "0"); } catch {}
        render();
      }, "隐藏标题和筛选栏，最大程度释放看图空间");

      const shareBtn = document.createElement("button");
      shareBtn.type = "button";
      shareBtn.className = "artworks-toggle-btn";
      shareBtn.textContent = "分享筛选";
      shareBtn.addEventListener("click", async () => {
        deps.syncUrlState(true);
        const copied = await deps.copyTextToClipboard(location.href);
        deps.showToast(copied ? "已复制当前画廊筛选分享链接" : "复制失败，请复制浏览器地址栏链接");
      });

      if (deps.openLibrary) {
        const libraryBtn = document.createElement("button");
        libraryBtn.type = "button";
        libraryBtn.className = "artworks-toggle-btn";
        libraryBtn.textContent = "我的图库";
        libraryBtn.title = "管理收藏夹、最近浏览与收藏备份";
        libraryBtn.setAttribute("aria-haspopup", "dialog");
        libraryBtn.addEventListener("click", deps.openLibrary);
        viewBtns.appendChild(libraryBtn);
      }
      viewBtns.append(savedBtn, randomBtn, pureBtn, shareBtn);
      tier2.append(layoutSeg, colsWrap, viewBtns);
      toolbarEl.appendChild(tier2);

      // ---- Active Filter Chips Strip (removable tags + one-click clear) ----
      const activePills = [];
      if (gState.charId !== "all") {
        const ch = deps.getChar(gState.charId);
        activePills.push({ label: `角色：${ch?.name || gState.charId}`, clear: () => { gState.charId = "all"; } });
      }
      if (gState.artist !== "all") {
        activePills.push({ label: `画师：${gState.artist}`, clear: () => { gState.artist = "all"; } });
      }
      if (gState.artKey !== "all") {
        activePills.push({ label: `分类：${deps.artNames.get(gState.artKey) || gState.artKey}`, clear: () => { gState.artKey = "all"; } });
      }
      if (gState.onlyCutout) {
        activePills.push({ label: "仅透明去背", clear: () => { gState.onlyCutout = false; } });
      }
      if (gState.savedOnly) {
        activePills.push({ label: "仅单图收藏", clear: () => { gState.savedOnly = false; } });
      }
      if (gState.onlyNeedsReview) {
        activePills.push({ label: "仅待核实", clear: () => { gState.onlyNeedsReview = false; } });
      }
      if (gState.shuffled) {
        activePills.push({ label: "随机洗牌排序", clear: () => { gState.shuffled = false; } });
      }
      if (TAX) {
        for (const dim of TAX.TAG_DIMENSIONS) {
          for (const val of gState.tagFilters[dim.key] || []) {
            activePills.push({
              label: `${dim.label}：${val}`,
              clear: () => {
                gState.tagFilters[dim.key] = (gState.tagFilters[dim.key] || []).filter(x => x !== val);
              }
            });
          }
        }
      }

      if (activePills.length > 0) {
        const activeBar = document.createElement("div");
        activeBar.className = "artworks-active-filters";
        for (const pill of activePills) {
          const chip = document.createElement("button");
          chip.type = "button";
          chip.className = "tag-active-pill";
          chip.title = `移除筛选：${pill.label}`;
          const tSpan = document.createElement("span");
          tSpan.textContent = pill.label;
          const xSpan = document.createElement("span");
          xSpan.className = "tag-active-x";
          xSpan.setAttribute("aria-hidden", "true");
          xSpan.textContent = "×";
          chip.append(tSpan, xSpan);
          chip.addEventListener("click", () => {
            pill.clear();
            render();
          });
          activeBar.appendChild(chip);
        }
        const clearAllBtn = document.createElement("button");
        clearAllBtn.type = "button";
        clearAllBtn.className = "text-action tag-clear-btn";
        clearAllBtn.textContent = "一键清空";
        clearAllBtn.addEventListener("click", () => {
          resetFilters();
          render();
        });
        activeBar.appendChild(clearAllBtn);
        toolbarEl.appendChild(activeBar);
      }

      // ---- Tier 3: Collapsible Advanced Filter Drawer ----
      if (gState.advancedDrawerOpen) {
        const drawer = document.createElement("div");
        drawer.className = "artworks-advanced-drawer";

        const advTop = document.createElement("div");
        advTop.className = "artworks-drawer-top";

        const cutoutBtn = makeToggle("仅透明去背", gState.onlyCutout, () => {
          gState.onlyCutout = !gState.onlyCutout;
          render();
        });
        const shuffleBtn = makeToggle(gState.shuffled ? "已随机排序" : "随机洗牌", gState.shuffled, () => {
          gState.shuffled = !gState.shuffled;
          if (gState.shuffled) gState.shuffleSeed = (Date.now() & 0xfffffff) || 1;
          render(true);
        });
        const closeDrawerBtn = document.createElement("button");
        closeDrawerBtn.type = "button";
        closeDrawerBtn.className = "text-action";
        closeDrawerBtn.textContent = "收起高级筛选";
        closeDrawerBtn.addEventListener("click", () => {
          gState.advancedDrawerOpen = false;
          render(false);
        });

        advTop.append(typeSel, cutoutBtn, shuffleBtn, closeDrawerBtn);
        drawer.appendChild(advTop);

        if (TAX) {
          const tagShell = document.createElement("div");
          tagShell.className = "tag-filters-shell";
          TAX.renderTagFilterPanel(tagShell, artMatchedItems, gState.tagFilters, {
            onlyNeedsReview: gState.onlyNeedsReview,
            expanded: true,
            onToggleExpand: () => {
              gState.advancedDrawerOpen = false;
              render(false);
            },
            onToggleTag: (dimKey, val) => {
              const list = gState.tagFilters[dimKey] || [];
              gState.tagFilters[dimKey] = list.includes(val)
                ? list.filter(x => x !== val)
                : [...list, val];
              render();
            },
            onToggleReview: (next) => {
              gState.onlyNeedsReview = next;
              render();
            },
            onClearAll: () => {
              gState.tagFilters = TAX.emptyTagFilters();
              gState.onlyNeedsReview = false;
              render();
            }
          });
          drawer.appendChild(tagShell);
        }

        toolbarEl.appendChild(drawer);
      }
    }

    function appendUpTo(gridHost, sentinelEl, targetCount) {
      const clampedTarget = Math.min(gState.filtered.length, Math.max(BATCH_SIZE, targetCount));
      while (gState.renderedCount < clampedTarget) {
        appendNextBatch(gridHost, sentinelEl);
      }
    }

    function applyScrollRestore(snap) {
      if (!snap || !deps.viewEl) return;
      const jump = () => {
        if (!deps.isActiveView()) return;
        const targetCard = snap.anchorWorkId
          ? deps.viewEl.querySelector(`.artwork-card[data-work-id="${CSS.escape(snap.anchorWorkId)}"]`)
          : null;
        if (targetCard) {
          const rect = targetCard.getBoundingClientRect();
          const desiredOffset = Number.isFinite(snap.anchorOffsetTop) ? snap.anchorOffsetTop : 84;
          const nextY = Math.max(0, Math.round(window.scrollY + (rect.top - desiredOffset)));
          window.scrollTo({ top: nextY, behavior: "instant" });
        } else if (snap.scrollY > 0) {
          window.scrollTo({ top: snap.scrollY, behavior: "instant" });
        }
      };
      jump();
      requestAnimationFrame(() => {
        jump();
        requestAnimationFrame(jump);
      });
    }

    function render(updateUrl = true, opts = {}) {
      const container = deps.viewEl;
      const toolbarEl = deps.toolbarEl;
      if (!container) return;

      const shouldRestore = Boolean(opts.restoreScroll || gState.pendingRestore);
      gState.pendingRestore = false;

      teardownObserver();
      const { base, artMatched, items } = computeFiltered(deps.searchWords());
      gState.filtered = items;
      gState.renderedCount = 0;

      renderToolbar(toolbarEl, base, artMatched, items.length);
      if (updateUrl) deps.syncUrlState(true);

      const cutoutCount = items.filter(x => x.cutoutFile).length;
      const extra = ` · 自动去重 · ${cutoutCount} 张透明去背`;
      deps.updateSummary(items.length, extra, hasActiveFilters());

      deps.emptyState.hidden = items.length > 0;
      container.replaceChildren();
      if (!items.length) {
        deps.emptyState.querySelector("h2").textContent = gState.savedOnly && !gState.savedWorks.size
          ? "还没有收藏单张画作"
          : "未找到匹配的立绘作品";
        deps.emptyState.querySelector("p").textContent = gState.savedOnly && !gState.savedWorks.size
          ? "点击画作右上角的爱心即可收藏，支持跨角色自由筛选。"
          : "可以放宽标签、切换分类或清空关键词查看全部去重画作。";
        return;
      }

      const cols = effectiveCols();
      const gridHost = document.createElement("div");
      gridHost.className = `artworks-grid is-${gState.layout}` + (gState.pureMode ? " is-pure" : "");
      gridHost.style.setProperty("--artworks-cols", String(cols));

      if (gState.layout === "masonry") {
        gState.masonryColumns = [];
        gState.masonryHeights = [];
        for (let c = 0; c < cols; c++) {
          const colEl = document.createElement("div");
          colEl.className = "artworks-masonry-col";
          gridHost.appendChild(colEl);
          gState.masonryColumns.push(colEl);
          gState.masonryHeights.push(0);
        }
      }

      const loadMoreBtn = document.createElement("button");
      loadMoreBtn.type = "button";
      loadMoreBtn.className = "group-expand-btn artworks-load-more";
      loadMoreBtn.hidden = true;
      loadMoreBtn.addEventListener("click", () => appendNextBatch(gridHost, loadMoreBtn));

      container.append(gridHost, loadMoreBtn);

      let restoreSnap = null;
      let initialTargetCount = BATCH_SIZE;
      if (shouldRestore) {
        const snap = readSessionSnapshot();
        if (snap && snap.signature === getFilterSignature()) {
          restoreSnap = snap;
          const anchorIdx = snap.anchorWorkId
            ? items.findIndex(x => x.workId === snap.anchorWorkId)
            : -1;
          initialTargetCount = Math.max(
            BATCH_SIZE,
            snap.renderedCount || BATCH_SIZE,
            anchorIdx >= 0 ? anchorIdx + BATCH_SIZE : BATCH_SIZE
          );
        }
      }

      appendUpTo(gridHost, loadMoreBtn, initialTargetCount);

      if (items.length > gState.renderedCount && "IntersectionObserver" in window) {
        gState.observer = new IntersectionObserver((entries) => {
          if (entries.some(e => e.isIntersecting)) {
            appendNextBatch(gridHost, loadMoreBtn);
          }
        }, { rootMargin: "420px 0px" });
        gState.observer.observe(loadMoreBtn);
      }

      if (restoreSnap) {
        applyScrollRestore(restoreSnap);
      }
    }

    // Re-layout masonry columns smoothly when viewport breakpoint changes column count.
    let lastEffCols = effectiveCols();
    window.addEventListener("resize", () => {
      const next = effectiveCols();
      if (next !== lastEffCols) {
        lastEffCols = next;
        if (deps.isActiveView() && gState.layout === "masonry") {
          captureScrollSnapshot();
          render(false, { restoreScroll: true });
        }
      }
    });

    return {
      state: gState,
      refreshCatalog,
      searchCatalog,
      createPreviewCard: (entry, index, list) => createArtworkCard(entry, index, list, true),
      render,
      resetFilters,
      hasActiveFilters,
      writeUrlParams,
      readUrlParams,
      openRandomWork,
      openItemInLightbox,
      toggleSaveWork,
      syncSavedWorks,
      savedKey: SAVED_WORKS_KEY,
      reloadSavedWorks,
      saveScrollPosition() {
        captureScrollSnapshot();
      },
      prepareScrollRestore() {
        gState.pendingRestore = true;
      },
      restoreScrollPosition() {
        const snap = readSessionSnapshot();
        if (snap && snap.signature === getFilterSignature()) {
          if (gState.renderedCount < (snap.renderedCount || 0)) {
            render(false, { restoreScroll: true });
          } else {
            applyScrollRestore(snap);
          }
        }
      }
    };
  }

  window.AtlasArtworkGallery = {
    createController
  };
})();
