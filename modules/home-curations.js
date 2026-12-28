(function () {
  "use strict";

  const MASCOT_IDS = ["deepseek", "gemini", "gpt"];

  function getTodayMascotIndex() {
    const now = new Date();
    const dayStamp = Math.floor(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86400000);
    return ((dayStamp % MASCOT_IDS.length) + MASCOT_IDS.length) % MASCOT_IDS.length;
  }

  function buildCurations(data, zzpMilestones, catalog) {
    const allArt = catalog || [];
    const byId = new Map((data.characters || []).map(c => [c.id, c]));

    const defs = [
      {
        id: "christmas",
        title: "圣诞节特辑",
        subtitle: "圣诞礼装、糖果手杖与节日主题作品",
        accent: "#dc2626",
        collect: () => allArt.filter(w =>
          w.tags?.festival?.includes("圣诞节") || /圣诞|christmas/i.test(w.label)
        )
      },
      {
        id: "halloween",
        title: "万圣节特辑",
        subtitle: "南瓜夜贺图、女巫装、木乃伊与万圣节皮肤",
        accent: "#d97706",
        collect: () => allArt.filter(w =>
          w.tags?.festival?.includes("万圣节") || /万圣节|南瓜|女巫|木乃伊|僵尸/i.test(w.label)
        )
      },
      {
        id: "fashion",
        title: "AI 娘时装馆",
        subtitle: "FORME 杂志封面、Crystal 晶钻礼服、礼裙、JK、旗袍与冬装换装",
        accent: "#7c3aed",
        collect: () => allArt.filter(w =>
          w.artType === "outfit" || w.artType === "poster" ||
          (w.tags?.outfit || []).some(t => ["礼服", "JK", "冬装", "旗袍", "水手服"].includes(t))
        )
      },
      {
        id: "deepseek-maids",
        title: "DeepSeek 女仆装大全",
        subtitle: "蓝白长裙、短裙、宫廷侍女、编发小肥鱼与同人女仆系列",
        accent: "#2563eb",
        collect: () => allArt.filter(w =>
          w.characterIds.includes("deepseek") &&
          (w.tags?.outfit?.includes("女仆装") || /女仆|侍女/.test(w.label))
        )
      },
      {
        id: "gpt-dragons",
        title: "GPT 龙娘家族",
        subtitle: "白龙娘、Image 2 黑龙娘、GPT-6/6.3 Astra、Codex 与薇拉塔希顿",
        accent: "#0f766e",
        collect: () => allArt.filter(w =>
          w.characterIds.some(id => ["gpt", "codex", "vera"].includes(id))
        )
      },
      {
        id: "gemini-elements",
        title: "Gemini 元素家族",
        subtitle: "初代哈基米、Gemini Pro、Hydrogen/Helium/Carbon/Argon/Titanium/Gluon 与猫娘谱系",
        accent: "#4f46e5",
        collect: () => allArt.filter(w =>
          w.characterIds.some(id => ["gemini", "gemma", "nano-banana", "antigravity"].includes(id))
        )
      },
      {
        id: "zzp-milestones",
        title: "ZipZipPipe 粉丝里程碑",
        subtitle: "从 1000 粉到 6.5 万粉以及中秋国庆纪念贺图全记录",
        accent: "#0284c7",
        collect: () => (zzpMilestones || []).map(m => {
          const hit = allArt.find(w => w.file === m.file);
          if (hit) return hit;
          const firstChar = m.characters?.[0] || byId.get("deepseek");
          return {
            workId: m.id,
            file: m.file,
            thumbFile: m.thumbFile,
            cutoutFile: null,
            label: m.title,
            creator: m.creator,
            artist: m.creator,
            sourceUrl: m.sourceUrl,
            primaryChar: firstChar,
            primaryVariantIndex: 0,
            characters: m.characters || [],
            characterIds: (m.characters || []).map(c => c.id),
            variant: { file: m.file, thumbFile: m.thumbFile, label: m.title, creator: m.creator, sourceUrl: m.sourceUrl }
          };
        })
      },
      {
        id: "design-sheets",
        title: "三视图与角色设计资料馆",
        subtitle: "全站标准三视图、服装设定稿、角色设定板与配色对照参考",
        accent: "#059669",
        collect: () => allArt.filter(w =>
          ["turnaround", "reference", "costume"].includes(w.artType)
        )
      }
    ];

    return defs.map(d => {
      const works = d.collect();
      const cover = works.find(w => w.cutoutFile) || works[0] || null;
      return { ...d, works, cover };
    }).filter(c => c.works.length > 0);
  }

  function createHomeCurationsController(deps) {
    const hState = {
      mascotIndex: getTodayMascotIndex(),
      activeCurationId: null,
      randomSeed: Date.now() & 0xfffffff
    };

    function getCurations() {
      return buildCurations(deps.getData(), deps.getZzpMilestones(), deps.getCatalog());
    }

    // 1. Daily Rotating Mascot (DeepSeek / Gemini / ChatGPT default transparent cutouts)
    function createDailyMascotBanner() {
      const chars = MASCOT_IDS.map(id => deps.getChar(id)).filter(Boolean);
      if (!chars.length) return null;

      const wrap = document.createElement("section");
      wrap.className = "daily-mascot-card";
      wrap.setAttribute("aria-label", "今日看板娘");

      const paint = () => {
        const ch = chars[hState.mascotIndex % chars.length];
        const lead = ch.lead || ch.variants[0];
        wrap.replaceChildren();
        wrap.style.setProperty("--mascot-accent", ch.accent || "#2563eb");

        const figure = document.createElement("div");
        figure.className = "daily-mascot-figure";
        const img = document.createElement("img");
        img.className = "is-cutout";
        img.alt = `今日看板娘 · ${ch.name}`;
        img.loading = "eager";
        deps.applyImageFallback(img, lead, true, false);
        figure.appendChild(img);
        figure.addEventListener("click", () => deps.openCharacterPage(ch));

        const info = document.createElement("div");
        info.className = "daily-mascot-info";

        const label = document.createElement("span");
        label.className = "daily-mascot-label";
        const todayIdx = getTodayMascotIndex();
        const todayStr = new Date().toLocaleDateString("zh-CN", { month: "long", day: "numeric" });
        label.textContent = hState.mascotIndex === todayIdx
          ? `今日看板娘 · ${todayStr} 值班`
          : `看板娘轮换预览 · ${ch.name}`;

        const title = document.createElement("h2");
        title.textContent = ch.name;

        const summary = document.createElement("p");
        summary.textContent = ch.summary;

        const foot = document.createElement("div");
        foot.className = "daily-mascot-foot";

        const openBtn = document.createElement("button");
        openBtn.type = "button";
        openBtn.className = "primary-action-btn";
        openBtn.textContent = "查看角色档案";
        openBtn.addEventListener("click", () => deps.openCharacterPage(ch));

        const dots = document.createElement("div");
        dots.className = "daily-mascot-switcher";
        dots.setAttribute("role", "group");
        dots.setAttribute("aria-label", "切换看板娘预览");
        chars.forEach((mChar, idx) => {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "mascot-switch-btn" + (idx === hState.mascotIndex ? " is-active" : "");
          btn.setAttribute("aria-pressed", String(idx === hState.mascotIndex));
          btn.textContent = mChar.name.replace(/娘家族$|娘$/, "");
          btn.addEventListener("click", () => {
            hState.mascotIndex = idx;
            paint();
          });
          dots.appendChild(btn);
        });

        foot.append(openBtn, dots);
        info.append(label, title, summary, foot);
        wrap.append(figure, info);
      };

      paint();
      return wrap;
    }

    // 2. Atlas Scale Statistics Strip
    function createStatsStrip() {
      const data = deps.getData();
      const catalog = deps.getCatalog();
      const cutoutCount = catalog.filter(w => w.cutoutFile).length;
      const items = [
        { num: (data.characters || []).length, label: "收录角色", view: "gallery" },
        { num: catalog.length, label: "去重立绘作品", view: "artworks" },
        { num: cutoutCount, label: "透明去背立绘", view: "artworks" },
        { num: (data.couples || []).length, label: "CP 与群像", view: "couples" },
        { num: (data.videos || []).length, label: "精选 B 站视频", view: "videos" },
        { num: (data.comics || []).length, label: "同人漫画", view: "comics" }
      ];
      const strip = document.createElement("div");
      strip.className = "home-stats-strip";
      for (const it of items) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "home-stat-item";
        const strong = document.createElement("strong");
        strong.textContent = String(it.num);
        const span = document.createElement("span");
        span.textContent = it.label;
        btn.append(strong, span);
        btn.addEventListener("click", () => deps.switchView(it.view));
        strip.appendChild(btn);
      }
      return strip;
    }

    // 3. Curated Pavilions Strip / Full Pavilion Page
    function createCurationsSection(compact = true) {
      const curations = getCurations();
      const sec = document.createElement("section");
      sec.className = "atlas-section";

      const head = document.createElement("div");
      head.className = "atlas-section-head";
      const tg = document.createElement("div");
      tg.className = "atlas-section-title-group";
      const h2 = document.createElement("h2");
      h2.textContent = "精选专题馆";
      const cnt = document.createElement("span");
      cnt.className = "section-count";
      cnt.textContent = `${curations.length} 个主题`;
      tg.append(h2, cnt);
      head.appendChild(tg);
      if (compact) {
        const allBtn = document.createElement("button");
        allBtn.type = "button";
        allBtn.className = "section-link-btn";
        allBtn.textContent = "浏览全部专题馆 ›";
        allBtn.addEventListener("click", () => deps.openCurationsTab(null));
        head.appendChild(allBtn);
      }
      sec.appendChild(head);

      const grid = document.createElement("div");
      grid.className = "curations-grid";
      for (const cur of curations) {
        const card = document.createElement("button");
        card.type = "button";
        card.className = "curation-card";
        card.style.setProperty("--curation-accent", cur.accent);

        const stage = document.createElement("div");
        const isCut = Boolean(cur.cover?.cutoutFile);
        stage.className = "curation-card-stage" + (isCut ? " is-cutout" : "");
        if (cur.cover) {
          const img = document.createElement("img");
          img.alt = cur.title;
          img.loading = "lazy";
          if (isCut) img.className = "is-cutout";
          deps.applyImageFallback(img, cur.cover.variant || cur.cover, isCut, true);
          stage.appendChild(img);
        }

        const body = document.createElement("div");
        body.className = "curation-card-body";
        const tRow = document.createElement("div");
        tRow.className = "curation-card-title-row";
        const strong = document.createElement("strong");
        strong.textContent = cur.title;
        const n = document.createElement("span");
        n.className = "curation-card-count";
        n.textContent = `${cur.works.length} 件`;
        tRow.append(strong, n);
        const desc = document.createElement("p");
        desc.textContent = cur.subtitle;
        body.append(tRow, desc);

        card.append(stage, body);
        card.addEventListener("click", () => deps.openCurationsTab(cur.id));
        grid.appendChild(card);
      }
      sec.appendChild(grid);
      return sec;
    }

    function renderCurationsHubTab(container) {
      const curations = getCurations();
      const active = hState.activeCurationId
        ? curations.find(c => c.id === hState.activeCurationId)
        : null;

      if (!active) {
        container.appendChild(createCurationsSection(false));
        return;
      }

      const backBar = document.createElement("div");
      backBar.className = "curation-detail-bar";
      const backBtn = document.createElement("button");
      backBtn.type = "button";
      backBtn.className = "text-action";
      backBtn.textContent = "← 返回全部专题馆";
      backBtn.addEventListener("click", () => deps.openCurationsTab(null));

      const switchRow = document.createElement("div");
      switchRow.className = "media-char-pills";
      for (const cur of curations) {
        const pill = document.createElement("button");
        pill.type = "button";
        pill.className = "media-pill" + (cur.id === active.id ? " is-active" : "");
        pill.textContent = `${cur.title} · ${cur.works.length}`;
        pill.addEventListener("click", () => deps.openCurationsTab(cur.id));
        switchRow.appendChild(pill);
      }
      backBar.append(backBtn, switchRow);
      container.appendChild(backBar);

      const sec = document.createElement("section");
      sec.className = "atlas-section";
      const head = document.createElement("div");
      head.className = "atlas-section-head";
      const tg = document.createElement("div");
      tg.className = "atlas-section-title-group";
      const h2 = document.createElement("h2");
      h2.textContent = active.title;
      const cnt = document.createElement("span");
      cnt.className = "section-count";
      cnt.textContent = `${active.works.length} 件收录作品（动态复用标签与档案）`;
      tg.append(h2, cnt);
      head.appendChild(tg);
      const sub = document.createElement("p");
      sub.className = "atlas-section-sub";
      sub.textContent = active.subtitle;
      sec.append(head, sub);

      const grid = document.createElement("div");
      grid.className = "char-page-variants-grid";
      active.works.forEach((w, idx) => {
        const card = document.createElement("article");
        card.className = "char-variant-card";
        const isCut = Boolean(w.cutoutFile);
        const thumb = document.createElement("div");
        thumb.className = "char-variant-thumb" + (isCut ? " is-cutout" : "");
        const img = document.createElement("img");
        img.alt = w.label;
        img.loading = "lazy";
        if (isCut) img.className = "is-cutout";
        deps.applyImageFallback(img, w.variant || w, isCut, true);
        thumb.appendChild(img);
        thumb.addEventListener("click", () => deps.openCatalogLightbox(active.works, idx));

        const meta = document.createElement("div");
        meta.className = "char-variant-meta";
        const title = document.createElement("span");
        title.className = "char-variant-name";
        title.textContent = w.label;
        const subRow = document.createElement("div");
        subRow.className = "char-variant-sub";
        const charBtn = document.createElement("button");
        charBtn.type = "button";
        charBtn.className = "artwork-card-char";
        charBtn.textContent = w.primaryChar ? w.primaryChar.name : w.artist;
        charBtn.addEventListener("click", () => w.primaryChar && deps.openCharacterPage(w.primaryChar));
        subRow.appendChild(charBtn);
        if (window.AtlasCompare?.createAddButton) {
          subRow.appendChild(window.AtlasCompare.createAddButton(w));
        }
        meta.append(title, subRow);
        card.append(thumb, meta);
        grid.appendChild(card);
      });
      sec.appendChild(grid);
      container.appendChild(sec);
    }

    // 4. Featured Works, Recently Updated Characters & Random Discovery Strip
    function createDiscoveryBlocks() {
      const frag = document.createDocumentFragment();
      const catalog = deps.getCatalog();
      const data = deps.getData();

      // A. Featured & Random recommendation works
      const featuredSec = document.createElement("section");
      featuredSec.className = "atlas-section";
      const fHead = document.createElement("div");
      fHead.className = "atlas-section-head";
      const ftg = document.createElement("div");
      ftg.className = "atlas-section-title-group";
      const fh2 = document.createElement("h2");
      fh2.textContent = "精选画作与随机发现";
      const fcnt = document.createElement("span");
      fcnt.className = "section-count";
      fcnt.textContent = `全站 ${catalog.length} 张去重作品`;
      ftg.append(fh2, fcnt);

      const fActs = document.createElement("div");
      fActs.className = "form-tree-tools";
      const reshuffleBtn = document.createElement("button");
      reshuffleBtn.type = "button";
      reshuffleBtn.className = "text-action";
      reshuffleBtn.textContent = "换一批随机推荐";
      const openAllArt = document.createElement("button");
      openAllArt.type = "button";
      openAllArt.className = "section-link-btn";
      openAllArt.textContent = "进入立绘画廊 ›";
      openAllArt.addEventListener("click", () => deps.switchView("artworks"));
      fActs.append(reshuffleBtn, openAllArt);
      fHead.append(ftg, fActs);

      const fGrid = document.createElement("div");
      fGrid.className = "home-featured-grid";

      const paintFeatured = () => {
        fGrid.replaceChildren();
        const pool = catalog.filter(w => w.isBundled);
        let s = (hState.randomSeed || 1) >>> 0;
        const picked = [];
        const used = new Set();
        const limit = Math.min(8, pool.length);
        let guard = 0;
        while (picked.length < limit && guard < 200) {
          guard++;
          s = (Math.imul(1664525, s) + 1013904223) >>> 0;
          const idx = s % pool.length;
          const cand = pool[idx];
          if (used.has(cand.workId)) continue;
          used.add(cand.workId);
          picked.push(cand);
        }
        picked.forEach((w, idx) => {
          const card = document.createElement("article");
          card.className = "char-variant-card";
          const isCut = Boolean(w.cutoutFile);
          const thumb = document.createElement("div");
          thumb.className = "char-variant-thumb" + (isCut ? " is-cutout" : "");
          const img = document.createElement("img");
          img.alt = w.label;
          img.loading = "lazy";
          if (isCut) img.className = "is-cutout";
          deps.applyImageFallback(img, w.variant, isCut, true);
          thumb.appendChild(img);
          thumb.addEventListener("click", () => deps.openCatalogLightbox(picked, idx));
          const meta = document.createElement("div");
          meta.className = "char-variant-meta";
          const t = document.createElement("span");
          t.className = "char-variant-name";
          t.textContent = w.label;
          const sub = document.createElement("div");
          sub.className = "char-variant-sub";
          const cBtn = document.createElement("button");
          cBtn.type = "button";
          cBtn.className = "artwork-card-char";
          cBtn.textContent = w.primaryChar.name;
          cBtn.addEventListener("click", () => deps.openCharacterPage(w.primaryChar));
          const aSpan = document.createElement("span");
          aSpan.textContent = w.artist;
          sub.append(cBtn, aSpan);
          meta.append(t, sub);
          card.append(thumb, meta);
          fGrid.appendChild(card);
        });
      };

      reshuffleBtn.addEventListener("click", () => {
        hState.randomSeed = (Date.now() ^ Math.floor(Math.random() * 1e9)) >>> 0;
        paintFeatured();
      });
      paintFeatured();
      featuredSec.append(fHead, fGrid);
      frag.appendChild(featuredSec);

      // B. Top-archived characters & Recent collections / Latest published videos side-by-side
      const recentGrid = document.createElement("div");
      recentGrid.className = "home-recent-split";

      // Most-archived characters (honest metric: total archived artworks)
      const topChars = [...(data.characters || [])]
        .sort((a, b) => (b.variants?.length || 0) - (a.variants?.length || 0))
        .slice(0, 8);
      const charBox = document.createElement("section");
      charBox.className = "home-recent-box";
      const chHead = document.createElement("div");
      chHead.className = "home-recent-head";
      const chH3 = document.createElement("h3");
      chH3.textContent = "收录作品最多的角色";
      const relBtn = document.createElement("button");
      relBtn.type = "button";
      relBtn.className = "text-action";
      relBtn.textContent = "查看关系网络 ›";
      relBtn.addEventListener("click", () => deps.openRelationGraph());
      chHead.append(chH3, relBtn);

      const chList = document.createElement("div");
      chList.className = "home-recent-char-list";
      for (const ch of topChars) {
        const row = document.createElement("button");
        row.type = "button";
        row.className = "home-recent-char-row";
        const av = document.createElement("img");
        av.className = ch.lead?.cutoutFile ? "is-cutout" : "";
        av.alt = ch.name;
        av.loading = "lazy";
        if (ch.lead) deps.applyImageFallback(av, ch.lead, true, true);
        const info = document.createElement("div");
        const nm = document.createElement("strong");
        nm.textContent = ch.name;
        const meta = document.createElement("span");
        const cutN = (ch.variants || []).filter(v => v.cutoutFile).length;
        meta.textContent = `${ch.variants.length} 件收录 · ${cutN} 张去背`;
        info.append(nm, meta);
        row.append(av, info);
        row.addEventListener("click", () => deps.openCharacterPage(ch));
        chList.appendChild(row);
      }
      charBox.append(chHead, chList);

      // Right box: toggle between "最近收录作品" (by factual addedAt from watchlist) and "近期发布视频" (by real video publishedAt)
      const recentAddedWorks = catalog
        .filter(w => w.variant?.addedAt)
        .sort((a, b) => String(b.variant.addedAt).localeCompare(String(a.variant.addedAt)))
        .slice(0, 6);
      const latestVideos = [...(data.videos || [])]
        .filter(v => v.publishedAt)
        .sort((a, b) => String(b.publishedAt).localeCompare(String(a.publishedAt)))
        .slice(0, 6);

      const recentWorksBox = document.createElement("section");
      recentWorksBox.className = "home-recent-box";
      const rwHead = document.createElement("div");
      rwHead.className = "home-recent-head";

      let recentTab = recentAddedWorks.length ? "added" : "videos";
      const rwTabSeg = document.createElement("div");
      rwTabSeg.className = "segmented segmented-compact";
      rwTabSeg.setAttribute("role", "tablist");
      const rwList = document.createElement("div");
      rwList.className = "home-recent-work-list";
      const rwAll = document.createElement("button");
      rwAll.type = "button";
      rwAll.className = "text-action";

      const paintRecentRight = () => {
        rwTabSeg.replaceChildren();
        const tabs = [];
        if (recentAddedWorks.length) tabs.push(["added", "最近收录立绘"]);
        tabs.push(["videos", "近期发布视频"]);
        for (const [k, label] of tabs) {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "segmented-item" + (recentTab === k ? " is-active" : "");
          btn.setAttribute("role", "tab");
          btn.setAttribute("aria-selected", String(recentTab === k));
          btn.textContent = label;
          btn.addEventListener("click", () => {
            recentTab = k;
            paintRecentRight();
          });
          rwTabSeg.appendChild(btn);
        }

        rwList.replaceChildren();
        if (recentTab === "added") {
          rwAll.textContent = "查看全部立绘 ›";
          rwAll.onclick = () => deps.switchView("artworks");
          recentAddedWorks.forEach((w, idx) => {
            const row = document.createElement("button");
            row.type = "button";
            row.className = "home-recent-work-row";
            const img = document.createElement("img");
            img.alt = w.label;
            img.loading = "lazy";
            if (w.cutoutFile) img.className = "is-cutout is-portrait-thumb";
            else img.className = "is-portrait-thumb";
            deps.applyImageFallback(img, w.variant, Boolean(w.cutoutFile), true);
            const info = document.createElement("div");
            const t = document.createElement("strong");
            t.textContent = `${w.primaryChar.name} · ${w.label}`;
            const m = document.createElement("span");
            m.textContent = `收录 ${w.variant.addedAt} · ${w.artist}`;
            info.append(t, m);
            row.append(img, info);
            row.addEventListener("click", () => deps.openCatalogLightbox(recentAddedWorks, idx));
            rwList.appendChild(row);
          });
        } else {
          rwAll.textContent = "查看全部视频 ›";
          rwAll.onclick = () => deps.switchView("videos");
          latestVideos.forEach((vid, idx) => {
            const row = document.createElement("button");
            row.type = "button";
            row.className = "home-recent-work-row";
            const img = document.createElement("img");
            img.alt = vid.title;
            img.loading = "lazy";
            deps.applyImageFallback(img, vid, false, true);
            const info = document.createElement("div");
            const t = document.createElement("strong");
            t.textContent = vid.title;
            const m = document.createElement("span");
            m.textContent = `发布 ${vid.publishedAt} · ${vid.creator}`;
            info.append(t, m);
            row.append(img, info);
            row.addEventListener("click", () => deps.openVideo(latestVideos, idx));
            rwList.appendChild(row);
          });
        }
      };

      rwHead.append(rwTabSeg, rwAll);
      paintRecentRight();
      recentWorksBox.append(rwHead, rwList);

      recentGrid.append(charBox, recentWorksBox);
      frag.appendChild(recentGrid);
      return frag;
    }

    // 1b. Combined asymmetric top row: Daily Mascot (left) + 2x3 Atlas Scale Stats (right)
    function createMascotAndStatsRow() {
      const row = document.createElement("div");
      row.className = "home-mascot-stats-row";
      const mascot = createDailyMascotBanner();
      const stats = createStatsStrip();
      if (mascot) row.appendChild(mascot);
      if (stats) row.appendChild(stats);
      return row;
    }

    return {
      state: hState,
      getCurations,
      createDailyMascotBanner,
      createStatsStrip,
      createMascotAndStatsRow,
      createCurationsSection,
      renderCurationsHubTab,
      createDiscoveryBlocks
    };
  }

  window.AtlasHomeCurations = {
    createHomeCurationsController
  };
})();
