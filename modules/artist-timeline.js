(function () {
  "use strict";

  const KNOWN_ARTIST_META = {
    "ZipZipPipe": {
      role: "核心原设画师 · B 站创作者",
      bio: "中文 AI 娘矩阵的核心原设与视频创作者，创作了 ChatGPT 白龙娘、Gemini 娘家族、Claude、Kimi、GLM、Qwen、Grok、MiniMax 等大量拟人设定与里程碑贺图。",
      links: [
        { label: "B 站主页", url: "https://space.bilibili.com/4168597" },
        { label: "Pixiv 作品页", url: "https://www.pixiv.net/users/18604994/artworks" }
      ],
      license: "依作者公开分享与再创作声明收录整理，仅作非商业社区归档展示。"
    },
    "甶丶": {
      role: "独立角色原设与衍生画师",
      bio: "创作多组独立 AI 娘原设（含奇幻/科幻双形态与三视图设定板），并基于 ZipZipPipe 原设衍生绘制了 Gemini 4、GPT Astra 6.3、GLM、Kimi K3.1、Qwen4 等家族对照作品。",
      links: [
        { label: "GitHub 角色设计仓库", url: "https://github.com/fuzhu-ai-chan/ai-chan-designs" }
      ],
      license: "开源仓库角色设计按 CC BY-NC-SA 4.0 / CC BY-NC 共享，具体以仓库与单作声明为准。"
    },
    "开源社区 ai-girls": {
      role: "开源社区协作项目",
      bio: "由社区共同维护的 AI 娘形象索引与补全三视图集合。",
      links: [
        { label: "GitHub 仓库", url: "https://github.com/shuaizenge/ai-girls" }
      ],
      license: "遵循对应开源仓库与原作者署名声明。"
    },
    "站长自制企划": {
      role: "本站原创与空缺补绘企划",
      bio: "面向暂无公开单人立绘角色及 FUMO、手办、写实定妆等衍生物料开展的站内企划作品。",
      links: [],
      license: "本站非商业归档企划素材，如原作者发布正式设定将优先补充收录。"
    }
  };

  function normalizeArtistName(raw = "") {
    const s = String(raw || "").trim();
    if (!s) return "绘制者待补";
    if (/衍生绘制 @甶丶/.test(s) || /^@?甶丶(?:\s|$|\/)/.test(s)) return "甶丶";
    if (/^ZipZipPipe/i.test(s)) return "ZipZipPipe";
    if (/站长自制|本站/.test(s)) return "站长自制企划";
    if (/开源社区\s*ai-girls/i.test(s)) return "开源社区 ai-girls";
    return s;
  }

  function extractOriginalDesigners(charCreator = "") {
    const s = String(charCreator || "").trim();
    if (!s) return [];
    const out = new Set();
    if (/ZipZipPipe/i.test(s)) out.add("ZipZipPipe");
    if (/甶丶/.test(s)) out.add("甶丶");
    if (/上善无形/.test(s)) out.add("上善无形");
    if (/豆包官方/.test(s)) out.add("豆包官方");
    if (/Nous Research|AlleyBo55/i.test(s)) out.add("Nous Research / AlleyBo55");
    if (/站长自制/.test(s)) out.add("站长自制企划");
    if (!out.size) {
      s.split(/[\/、]+/).forEach(part => {
        const clean = part.replace(/[（(].*?[）)]/g, "").trim();
        if (clean && !/社区二创|社区补全|社区参考补全/.test(clean)) out.add(clean);
      });
    }
    return [...out];
  }

  function extractHomeLinksFromUrls(urls) {
    const found = new Map();
    for (const raw of urls) {
      if (!raw || typeof raw !== "string") continue;
      try {
        const u = new URL(raw);
        if (/space\.bilibili\.com/i.test(u.hostname)) {
          found.set(u.origin + u.pathname, { label: "B 站主页", url: u.origin + u.pathname });
        } else if (/pixiv\.net/i.test(u.hostname) && /\/users\/\d+/.test(u.pathname)) {
          const clean = `https://www.pixiv.net${u.pathname.match(/\/users\/\d+/)[0]}/artworks`;
          found.set(clean, { label: "Pixiv 主页", url: clean });
        } else if (/github\.com/i.test(u.hostname)) {
          const segs = u.pathname.split("/").filter(Boolean);
          if (segs.length >= 2) {
            const clean = `https://github.com/${segs[0]}/${segs[1]}`;
            found.set(clean, { label: "GitHub 仓库", url: clean });
          }
        }
      } catch {
        /* ignore malformed url */
      }
    }
    return [...found.values()];
  }

  function buildArtistDirectory(data) {
    const map = new Map();
    const customProfiles = data?.artistProfiles || {};

    function ensure(name) {
      const key = normalizeArtistName(name);
      if (!map.has(key)) {
        const preset = KNOWN_ARTIST_META[key] || {};
        const custom = customProfiles[key] || {};
        map.set(key, {
          name: key,
          role: custom.role || preset.role || "收录创作者",
          bio: custom.bio || preset.bio || "",
          links: [...(custom.links || []), ...(preset.links || [])],
          license: custom.license || preset.license || "",
          originalChars: new Map(),
          relatedChars: new Map(),
          works: new Map(), // keyed by workType + unique file/id
          urls: new Set(),
          latestPublishedAt: "",
          counts: { artworks: 0, couples: 0, memes: 0, comics: 0, derivatives: 0, videos: 0 }
        });
      }
      return map.get(key);
    }

    function recordDate(profile, dateStr) {
      if (dateStr && /^\d{4}-\d{2}-\d{2}/.test(dateStr)) {
        if (!profile.latestPublishedAt || dateStr > profile.latestPublishedAt) {
          profile.latestPublishedAt = dateStr;
        }
      }
    }

    // 1. Characters (original designers vs specific artwork illustrators)
    for (const c of data.characters || []) {
      for (const designer of extractOriginalDesigners(c.creator)) {
        const p = ensure(designer);
        p.originalChars.set(c.id, c);
        if (c.designSource) p.urls.add(c.designSource);
      }

      for (let i = 0; i < (c.variants || []).length; i++) {
        const v = c.variants[i];
        const illustratorName = normalizeArtistName(v.artist || v.creator || c.creator);
        const p = ensure(illustratorName);
        if (!p.originalChars.has(c.id)) p.relatedChars.set(c.id, c);
        if (v.sourceUrl) p.urls.add(v.sourceUrl);
        if (v.publishedAt) recordDate(p, v.publishedAt);
        const wk = `art:${v.workId || v.file}`;
        if (!p.works.has(wk)) {
          p.works.set(wk, {
            kind: "artworks",
            id: v.workId || v.file,
            title: v.label,
            subtitle: c.name,
            character: c,
            variant: v,
            variantIndex: i,
            file: v.file,
            thumbFile: v.thumbFile,
            cutoutFile: v.cutoutFile,
            sourceUrl: v.originalSource || v.sourceUrl || "",
            publishedAt: v.publishedAt || ""
          });
          p.counts.artworks++;
        }
      }
    }

    // 2. Other collections
    const charById = new Map((data.characters || []).map(c => [c.id, c]));
    const attachChars = (profile, ids) => {
      for (const id of ids || []) {
        const ch = charById.get(id);
        if (ch && !profile.originalChars.has(id)) profile.relatedChars.set(id, ch);
      }
    };

    for (const [colKey, countKey] of [
      ["couples", "couples"],
      ["memes", "memes"],
      ["comics", "comics"],
      ["derivatives", "derivatives"],
      ["realistic3d", "derivatives"],
      ["videos", "videos"]
    ]) {
      for (const item of data[colKey] || []) {
        const creator = normalizeArtistName(item.creator);
        const p = ensure(creator);
        attachChars(p, item.members || item.characters || []);
        if (item.sourceUrl) p.urls.add(item.sourceUrl);
        if (item.publishedAt) recordDate(p, item.publishedAt);
        const wk = `${colKey}:${item.id}`;
        if (!p.works.has(wk)) {
          p.works.set(wk, {
            kind: countKey,
            sourceSection: colKey,
            id: item.id,
            title: item.title,
            subtitle: item.subtitle || item.styleType || item.tag || "",
            item,
            file: item.cover || item.file || (item.images && item.images[0]) || "",
            thumbFile: item.coverThumb || item.thumbFile || (item.thumbFiles && item.thumbFiles[0]) || "",
            sourceUrl: item.sourceUrl || "",
            publishedAt: item.publishedAt || ""
          });
          p.counts[countKey]++;
        }
      }
    }

    // Finalize links and totals
    const list = [];
    for (const p of map.values()) {
      const autoLinks = extractHomeLinksFromUrls([...p.urls]);
      const merged = new Map();
      for (const l of [...p.links, ...autoLinks]) {
        if (l?.url && !merged.has(l.url)) merged.set(l.url, l);
      }
      p.links = [...merged.values()];
      p.totalWorks = p.works.size;
      p.originalCharList = [...p.originalChars.values()];
      p.relatedCharList = [...p.relatedChars.values()];
      p.workList = [...p.works.values()];
      if (!p.bio) {
        const parts = [];
        if (p.originalCharList.length) parts.push(`负责 ${p.originalCharList.length} 组角色原设`);
        if (p.relatedCharList.length) parts.push(`参与绘制 ${p.relatedCharList.length} 组相关角色作品`);
        parts.push(`全站共收录 ${p.totalWorks} 件去重作品`);
        p.bio = parts.join("，") + "。";
      }
      if (!p.license) {
        p.license = "本站仅作非商业社区归档展示，具体使用权限与再分发范围请以原帖作者声明为准。";
      }
      list.push(p);
    }

    list.sort((a, b) =>
      (b.originalCharList.length * 10 + b.totalWorks) - (a.originalCharList.length * 10 + a.totalWorks)
      || a.name.localeCompare(b.name, "zh-CN")
    );
    return { map, list };
  }

  // ---- Character design evolution timeline (never fabricates unknown dates) ----

  function buildCharacterTimelineGroups(character, allVideos) {
    const variants = character.variants || [];
    const groups = [
      { key: "early", title: "首次公开与早期设定", items: [] },
      { key: "base", title: "标准原设与三视图定稿", items: [] },
      { key: "model", title: "模型更新与新形态分支", items: [] },
      { key: "outfit", title: "换装与节日特别造型", items: [] },
      { key: "milestone", title: "纪念作品、群像与代表视频", items: [] }
    ];
    const byKey = new Map(groups.map(g => [g.key, g]));

    for (let i = 0; i < variants.length; i++) {
      const v = variants[i];
      const entry = {
        kind: "variant",
        variant: v,
        variantIndex: i,
        title: v.label,
        creator: v.artist || v.creator || "",
        dateText: v.publishedAt || "发布日期未标注",
        hasDate: Boolean(v.publishedAt),
        sourceUrl: v.originalSource || v.sourceUrl || ""
      };
      if (v.artType === "early") byKey.get("early").items.push(entry);
      else if (["base", "turnaround", "reference", "costume"].includes(v.artType)) byKey.get("base").items.push(entry);
      else if (v.artType === "model") byKey.get("model").items.push(entry);
      else if (["outfit", "festive", "alternate", "chibi"].includes(v.artType)) byKey.get("outfit").items.push(entry);
      else byKey.get("milestone").items.push(entry);
    }

    // Add dated videos featuring this character into milestone group, sorted chronologically.
    const matchedVideos = (allVideos || [])
      .filter(v => (v.characters || []).includes(character.id))
      .sort((a, b) => String(a.publishedAt || "9999").localeCompare(String(b.publishedAt || "9999")));
    for (const vid of matchedVideos) {
      byKey.get("milestone").items.push({
        kind: "video",
        video: vid,
        title: `视频 · ${vid.title}`,
        creator: vid.creator || "",
        dateText: vid.publishedAt || "发布日期未标注",
        hasDate: Boolean(vid.publishedAt),
        sourceUrl: vid.sourceUrl || ""
      });
    }

    // Sort dated items ascending inside each stage, keeping undated items in archive order afterwards.
    for (const g of groups) {
      g.items.sort((a, b) => {
        if (a.hasDate && b.hasDate) return a.dateText.localeCompare(b.dateText);
        if (a.hasDate !== b.hasDate) return a.hasDate ? -1 : 1;
        return 0;
      });
    }

    return groups.filter(g => g.items.length > 0);
  }

  function createArtistTimelineController(deps) {
    const aState = {
      directory: { map: new Map(), list: [] },
      activeArtist: null,
      workKindFilter: "all", // all | artworks | couples | memes | comics | derivatives | videos
      subView: "directory", // directory | profile | timeline
      timelineCharId: "gemini"
    };

    function refresh(data) {
      aState.directory = buildArtistDirectory(data);
    }

    function renderCharacterTimeline(container, character) {
      if (!container || !character) return;
      container.replaceChildren();
      const groups = buildCharacterTimelineGroups(character, deps.getVideos());
      if (!groups.length) return;

      const head = document.createElement("div");
      head.className = "char-page-block-head";
      const h2 = document.createElement("h2");
      h2.textContent = `${character.name} · 设计演变时间线`;
      const note = document.createElement("span");
      note.className = "timeline-honesty-note";
      note.textContent = "按真实收录阶段与已核实发布日期排序；未记录发布日期的作品统一标明未标注。";
      head.append(h2, note);
      container.appendChild(head);

      const track = document.createElement("ol");
      track.className = "evolution-timeline";

      for (const stage of groups) {
        const li = document.createElement("li");
        li.className = "timeline-stage";

        const stageHead = document.createElement("div");
        stageHead.className = "timeline-stage-head";
        const dot = document.createElement("span");
        dot.className = "timeline-stage-dot";
        dot.setAttribute("aria-hidden", "true");
        const title = document.createElement("h3");
        title.textContent = `${stage.title}（${stage.items.length}）`;
        stageHead.append(dot, title);

        const row = document.createElement("div");
        row.className = "timeline-items-row";

        for (const entry of stage.items.slice(0, 12)) {
          const card = document.createElement("button");
          card.type = "button";
          card.className = "timeline-card";

          const thumb = document.createElement("div");
          thumb.className = "timeline-card-thumb" + (entry.variant?.cutoutFile ? " is-cutout" : "");
          const img = document.createElement("img");
          img.alt = entry.title;
          img.loading = "lazy";
          if (entry.kind === "variant") {
            if (entry.variant.cutoutFile) img.className = "is-cutout";
            deps.applyImageFallback(img, entry.variant, Boolean(entry.variant.cutoutFile), true);
            card.addEventListener("click", () => deps.openCharacterVariant(character, entry.variantIndex));
          } else {
            deps.applyImageFallback(img, entry.video, false, true);
            card.addEventListener("click", () => deps.openVideo(entry.video));
          }
          thumb.appendChild(img);

          const body = document.createElement("div");
          body.className = "timeline-card-body";
          const dateEl = document.createElement("span");
          dateEl.className = "timeline-card-date" + (entry.hasDate ? " is-dated" : "");
          dateEl.textContent = entry.dateText;
          const tEl = document.createElement("span");
          tEl.className = "timeline-card-title";
          tEl.textContent = entry.title;
          const cEl = document.createElement("span");
          cEl.className = "timeline-card-creator";
          cEl.textContent = entry.creator;
          body.append(dateEl, tEl, cEl);

          card.append(thumb, body);
          row.appendChild(card);
        }

        if (stage.items.length > 12) {
          const more = document.createElement("span");
          more.className = "timeline-more-note";
          more.textContent = `该阶段另有 ${stage.items.length - 12} 件作品，可在上方画廊浏览`;
          row.appendChild(more);
        }

        li.append(stageHead, row);
        track.appendChild(li);
      }

      container.appendChild(track);
    }

    function renderArtistDirectoryView(container, queryWords) {
      const list = aState.directory.list.filter(p => {
        if (!queryWords.length) return true;
        const idx = deps.normalizeTerm([
          p.name, p.role, p.bio,
          ...p.originalCharList.map(c => c.name),
          ...p.relatedCharList.map(c => c.name)
        ].join(" "));
        return queryWords.every(w => idx.includes(w));
      });

      const grid = document.createElement("div");
      grid.className = "artists-directory-grid";

      for (const p of list) {
        const card = document.createElement("article");
        card.className = "artist-dir-card";

        const head = document.createElement("div");
        head.className = "artist-dir-head";
        const nameBtn = document.createElement("button");
        nameBtn.type = "button";
        nameBtn.className = "artist-dir-name";
        nameBtn.textContent = p.name;
        nameBtn.addEventListener("click", () => openArtistProfile(p.name));
        const roleEl = document.createElement("span");
        roleEl.className = "artist-dir-role";
        roleEl.textContent = p.role;
        head.append(nameBtn, roleEl);

        const statsRow = document.createElement("div");
        statsRow.className = "artist-dir-stats";
        const statParts = [];
        if (p.originalCharList.length) statParts.push(`原设角色 ${p.originalCharList.length}`);
        if (p.relatedCharList.length) statParts.push(`绘制关联角色 ${p.relatedCharList.length}`);
        statParts.push(`收录作品 ${p.totalWorks}`);
        statsRow.textContent = statParts.join(" · ");

        // Preview up to 4 representative works
        const strip = document.createElement("div");
        strip.className = "artist-dir-thumbs";
        for (const w of p.workList.slice(0, 4)) {
          const box = document.createElement("div");
          box.className = "artist-dir-thumb" + (w.cutoutFile ? " is-cutout" : "");
          const img = document.createElement("img");
          img.alt = w.title;
          img.loading = "lazy";
          if (w.cutoutFile) img.className = "is-cutout";
          deps.applyImageFallback(img, { file: w.file, cutoutFile: w.cutoutFile, thumbFile: w.thumbFile }, Boolean(w.cutoutFile), true);
          box.appendChild(img);
          strip.appendChild(box);
        }

        const foot = document.createElement("div");
        foot.className = "artist-dir-foot";
        const openBtn = document.createElement("button");
        openBtn.type = "button";
        openBtn.className = "text-action";
        openBtn.textContent = "进入画师主页 ›";
        openBtn.addEventListener("click", () => openArtistProfile(p.name));
        foot.appendChild(openBtn);
        if (p.latestPublishedAt) {
          const dt = document.createElement("span");
          dt.className = "artist-dir-date";
          dt.textContent = `最近标注更新 ${p.latestPublishedAt}`;
          foot.appendChild(dt);
        }

        card.append(head, statsRow, strip, foot);
        grid.appendChild(card);
      }

      container.appendChild(grid);
      return list.length;
    }

    function renderArtistProfileView(container, profile) {
      const backBar = document.createElement("div");
      backBar.className = "artist-profile-backbar";
      const backBtn = document.createElement("button");
      backBtn.type = "button";
      backBtn.className = "text-action";
      backBtn.textContent = "← 返回全部画师名录";
      backBtn.addEventListener("click", () => {
        aState.activeArtist = null;
        aState.subView = "directory";
        deps.onStateChange();
      });
      backBar.appendChild(backBtn);

      const hero = document.createElement("section");
      hero.className = "artist-profile-hero";

      const heroMain = document.createElement("div");
      heroMain.className = "artist-profile-info";
      const h2 = document.createElement("h2");
      h2.textContent = profile.name;
      const roleP = document.createElement("p");
      roleP.className = "artist-profile-role";
      roleP.textContent = profile.role;
      const bioP = document.createElement("p");
      bioP.className = "artist-profile-bio";
      bioP.textContent = profile.bio;

      const metaLine = document.createElement("div");
      metaLine.className = "artist-profile-metrics";
      for (const [label, val] of [
        ["原创设定角色", `${profile.originalCharList.length} 组`],
        ["参与绘制角色", `${profile.relatedCharList.length} 组`],
        ["去重收录作品", `${profile.totalWorks} 件`],
        ["最近标注更新", profile.latestPublishedAt || "未标注发布日期"]
      ]) {
        const box = document.createElement("div");
        box.className = "artist-metric";
        const k = document.createElement("span");
        k.textContent = label;
        const v = document.createElement("strong");
        v.textContent = val;
        box.append(k, v);
        metaLine.appendChild(box);
      }

      const licenseP = document.createElement("p");
      licenseP.className = "artist-profile-license";
      licenseP.textContent = `授权与归档说明：${profile.license}`;

      const linksRow = document.createElement("div");
      linksRow.className = "artist-profile-links";
      for (const l of profile.links) {
        const a = document.createElement("a");
        a.className = "inline-ext-link";
        a.href = l.url;
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        a.textContent = `${l.label} ↗`;
        linksRow.appendChild(a);
      }
      const shareBtn = document.createElement("button");
      shareBtn.type = "button";
      shareBtn.className = "modal-share-btn";
      shareBtn.textContent = "复制画师主页链接";
      shareBtn.addEventListener("click", async () => {
        deps.syncUrlState(true);
        const ok = await deps.copyTextToClipboard(location.href);
        deps.showToast(ok ? `已复制画师 ${profile.name} 主页链接` : "复制失败");
      });
      linksRow.appendChild(shareBtn);

      heroMain.append(h2, roleP, bioP, metaLine, licenseP, linksRow);
      hero.appendChild(heroMain);
      container.append(backBar, hero);

      // Original characters section (strictly distinguished from related characters!)
      if (profile.originalCharList.length) {
        const sec = document.createElement("section");
        sec.className = "char-page-block";
        const h3 = document.createElement("h3");
        h3.textContent = `原创设定角色（${profile.originalCharList.length}）`;
        const row = document.createElement("div");
        row.className = "peer-chips";
        for (const ch of profile.originalCharList) {
          row.appendChild(makeCharChip(ch));
        }
        sec.append(h3, row);
        container.appendChild(sec);
      }

      if (profile.relatedCharList.length) {
        const sec = document.createElement("section");
        sec.className = "char-page-block";
        const h3 = document.createElement("h3");
        h3.textContent = `参与绘制的相关角色（${profile.relatedCharList.length}）`;
        const row = document.createElement("div");
        row.className = "peer-chips";
        for (const ch of profile.relatedCharList) {
          row.appendChild(makeCharChip(ch));
        }
        sec.append(h3, row);
        container.appendChild(sec);
      }

      // All works by this artist, filterable by media kind
      const worksSec = document.createElement("section");
      worksSec.className = "char-page-block";
      const wHead = document.createElement("div");
      wHead.className = "char-page-block-head";
      const h3 = document.createElement("h3");
      const filteredWorks = aState.workKindFilter === "all"
        ? profile.workList
        : profile.workList.filter(w => w.kind === aState.workKindFilter);
      h3.textContent = `全部收录作品（${filteredWorks.length}）`;

      const kindTabs = document.createElement("div");
      kindTabs.className = "segmented segmented-compact";
      const kindDefs = [
        ["all", `全部 ${profile.totalWorks}`],
        ["artworks", `角色立绘 ${profile.counts.artworks}`],
        ["couples", `CP 群像 ${profile.counts.couples}`],
        ["videos", `视频 ${profile.counts.videos}`],
        ["memes", `表情包 ${profile.counts.memes}`],
        ["comics", `漫画 ${profile.counts.comics}`],
        ["derivatives", `衍生立体 ${profile.counts.derivatives}`]
      ];
      for (const [k, label] of kindDefs) {
        if (k !== "all" && !profile.counts[k]) continue;
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "segmented-item" + (aState.workKindFilter === k ? " is-active" : "");
        btn.textContent = label;
        btn.addEventListener("click", () => {
          aState.workKindFilter = k;
          render();
        });
        kindTabs.appendChild(btn);
      }
      wHead.append(h3, kindTabs);
      worksSec.appendChild(wHead);

      const wGrid = document.createElement("div");
      wGrid.className = "char-page-variants-grid";
      for (const w of filteredWorks) {
        const card = document.createElement("article");
        card.className = "char-variant-card";
        const thumbWrap = document.createElement("div");
        thumbWrap.className = "char-variant-thumb" + (w.cutoutFile ? " is-cutout" : "");
        const img = document.createElement("img");
        img.alt = w.title;
        img.loading = "lazy";
        if (w.cutoutFile) img.className = "is-cutout";
        deps.applyImageFallback(img, w.variant || w.item || w, Boolean(w.cutoutFile), true);
        thumbWrap.appendChild(img);
        thumbWrap.addEventListener("click", () => deps.openArtistWork(w));

        const cap = document.createElement("div");
        cap.className = "char-variant-meta";
        const t = document.createElement("span");
        t.className = "char-variant-name";
        t.textContent = w.title;
        const sub = document.createElement("div");
        sub.className = "char-variant-sub";
        const sText = document.createElement("span");
        sText.textContent = [w.subtitle, w.publishedAt].filter(Boolean).join(" · ");
        sub.appendChild(sText);
        if (w.sourceUrl) {
          const a = document.createElement("a");
          a.className = "artwork-card-src";
          a.href = w.sourceUrl;
          a.target = "_blank";
          a.rel = "noopener noreferrer";
          a.textContent = "出处 ↗";
          sub.appendChild(a);
        }
        cap.append(t, sub);
        card.append(thumbWrap, cap);
        wGrid.appendChild(card);
      }
      worksSec.appendChild(wGrid);
      container.appendChild(worksSec);
    }

    function makeCharChip(ch) {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "peer-chip";
      if (ch.lead) {
        const av = document.createElement("img");
        av.className = ch.lead.cutoutFile ? "peer-chip-avatar is-cutout" : "peer-chip-avatar";
        av.alt = ch.name;
        av.loading = "lazy";
        deps.applyImageFallback(av, ch.lead, true, true);
        chip.appendChild(av);
      }
      const span = document.createElement("span");
      span.textContent = ch.name;
      chip.appendChild(span);
      chip.addEventListener("click", () => deps.openCharacterPage(ch));
      return chip;
    }

    function renderGlobalTimelineView(container) {
      const chars = deps.getCharacters().filter(c => (c.variants || []).length >= 3);
      const selectorBar = document.createElement("div");
      selectorBar.className = "timeline-char-picker";
      const label = document.createElement("span");
      label.className = "tag-dim-label";
      label.textContent = "选择角色查看设计演变：";
      selectorBar.appendChild(label);

      const pills = document.createElement("div");
      pills.className = "media-char-pills";
      for (const ch of chars.slice(0, 14)) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "media-pill" + (ch.id === aState.timelineCharId ? " is-active" : "");
        btn.textContent = `${ch.name} · ${ch.variants.length}`;
        btn.addEventListener("click", () => {
          aState.timelineCharId = ch.id;
          render();
          deps.syncUrlState(true);
        });
        pills.appendChild(btn);
      }
      selectorBar.appendChild(pills);

      const sel = document.createElement("select");
      sel.className = "control-select";
      sel.setAttribute("aria-label", "选择任意角色查看演变时间线");
      for (const ch of deps.getCharacters()) {
        sel.add(new Option(`${ch.name}（${ch.variants.length} 件）`, ch.id));
      }
      sel.value = aState.timelineCharId;
      sel.addEventListener("change", () => {
        aState.timelineCharId = sel.value;
        render();
        deps.syncUrlState(true);
      });
      selectorBar.appendChild(sel);
      container.appendChild(selectorBar);

      const target = deps.getCharacters().find(c => c.id === aState.timelineCharId) || chars[0];
      const box = document.createElement("div");
      box.className = "char-page-block";
      if (target) renderCharacterTimeline(box, target);
      container.appendChild(box);
    }

    function openArtistProfile(name) {
      const normalized = normalizeArtistName(name);
      if (aState.directory.map.has(normalized)) {
        aState.activeArtist = normalized;
        aState.subView = "profile";
        aState.workKindFilter = "all";
      } else {
        aState.activeArtist = null;
        aState.subView = "directory";
      }
      deps.onStateChange();
    }

    function render() {
      const container = deps.viewEl;
      const toolbar = deps.toolbarEl;
      if (!container) return;
      container.replaceChildren();

      if (toolbar) {
        toolbar.replaceChildren();
        const seg = document.createElement("div");
        seg.className = "segmented";
        seg.setAttribute("role", "tablist");
        for (const [key, label] of [
          ["directory", `全部画师（${aState.directory.list.length}）`],
          ["timeline", "角色设计演变时间线"]
        ]) {
          const active = (key === "directory" && aState.subView !== "timeline") || aState.subView === key;
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "segmented-item" + (active ? " is-active" : "");
          btn.setAttribute("role", "tab");
          btn.setAttribute("aria-selected", String(active));
          btn.textContent = label;
          btn.addEventListener("click", () => {
            aState.subView = key;
            if (key === "directory") aState.activeArtist = null;
            deps.onStateChange();
          });
          seg.appendChild(btn);
        }
        toolbar.appendChild(seg);
      }

      if (aState.subView === "timeline") {
        renderGlobalTimelineView(container);
        deps.updateSummary(deps.getCharacters().length, " · 角色设计演变时间线");
        return;
      }

      if (aState.activeArtist && aState.directory.map.has(aState.activeArtist)) {
        const profile = aState.directory.map.get(aState.activeArtist);
        renderArtistProfileView(container, profile);
        deps.updateSummary(profile.totalWorks, ` · ${profile.name}（原设 ${profile.originalCharList.length} / 关联 ${profile.relatedCharList.length}）`);
        return;
      }

      const count = renderArtistDirectoryView(container, deps.searchWords());
      deps.updateSummary(count, ` 位收录画师与创作者`);
    }

    return {
      state: aState,
      refresh,
      render,
      openArtistProfile,
      renderCharacterTimeline,
      normalizeArtistName
    };
  }

  window.AtlasArtists = {
    createArtistTimelineController,
    normalizeArtistName,
    renderCharacterTimeline: null // bound on runtime instance
  };
})();
