(function () {
  "use strict";

  const SHARED = window.AtlasShared;

  function normalizeArtistName(raw = "") {
    if (SHARED?.primaryIllustrator) return SHARED.primaryIllustrator(raw);
    const s = String(raw || "").trim();
    if (!s) return "绘制者待补";
    if (/衍生绘制 @甶丶/.test(s) || /^@?甶丶(?:\s|$|\/)/.test(s)) return "甶丶";
    if (/^ZipZipPipe/i.test(s)) return "ZipZipPipe";
    if (/^(?:字节跳动)?豆包官方$/.test(s)) return "豆包官方";
    if (/站长自制|本站/.test(s)) return "站长自制企划";
    if (/开源社区\s*ai-girls/i.test(s)) return "开源社区 ai-girls";
    return s;
  }

  function extractContributors(raw = "", opts = {}) {
    if (SHARED?.parseCreditContributors) return SHARED.parseCreditContributors(raw, opts);
    return [{ name: normalizeArtistName(raw), role: opts.isCharDesigner ? "original_designer" : "illustrator" }];
  }

  function extractOriginalDesigners(charCreator = "") {
    return extractContributors(charCreator, { isCharDesigner: true })
      .map(x => x.name)
      .filter(n => n && n !== "绘制者待补");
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
      const key = SHARED?.resolveArtistAlias ? SHARED.resolveArtistAlias(name) : normalizeArtistName(name);
      if (!map.has(key)) {
        const preset = SHARED?.getArtistMeta ? (SHARED.getArtistMeta(key) || {}) : {};
        const custom = customProfiles[key] || {};
        map.set(key, {
          id: SHARED?.artistIdOf ? SHARED.artistIdOf(key) : key,
          name: key,
          aliases: [...new Set([...(preset.aliases || []), ...(custom.aliases || [])])],
          role: custom.role || preset.role || "收录创作者",
          bio: custom.bio || preset.bio || "",
          links: [...(custom.links || []), ...(preset.links || [])],
          license: custom.license || preset.license || "",
          originalChars: new Map(),
          relatedChars: new Map(),
          works: new Map(), // keyed by workType + unique file/id
          urls: new Set(),
          latestPublishedAt: "",
          latestAddedAt: "",
          counts: { artworks: 0, couples: 0, memes: 0, comics: 0, derivatives: 0, videos: 0 }
        });
      }
      return map.get(key);
    }

    function recordDate(profile, dateStr, isAdded = false) {
      if (dateStr && /^\d{4}-\d{2}-\d{2}/.test(dateStr)) {
        if (isAdded) {
          if (!profile.latestAddedAt || dateStr > profile.latestAddedAt) profile.latestAddedAt = dateStr;
        } else if (!profile.latestPublishedAt || dateStr > profile.latestPublishedAt) {
          profile.latestPublishedAt = dateStr;
        }
      }
    }

    // 1. Characters (original designers vs specific artwork illustrators; joint credits preserve each contributor!)
    for (const c of data.characters || []) {
      for (const designer of extractOriginalDesigners(c.creator)) {
        const p = ensure(designer);
        p.originalChars.set(c.id, c);
        if (c.designSource) p.urls.add(c.designSource);
      }

      for (let i = 0; i < (c.variants || []).length; i++) {
        const v = c.variants[i];
        const contributors = extractContributors(v.creator || v.artist || c.creator);
        // Only attribute actual artwork illustrators/collaborators to works (not "原设 ZipZipPipe" when derivative drawn by @甶丶).
        const workAuthors = contributors.filter(x => x.role !== "original_designer");
        const targets = workAuthors.length ? workAuthors : contributors;
        for (const contrib of targets) {
          const p = ensure(contrib.name);
          if (!p.originalChars.has(c.id)) p.relatedChars.set(c.id, c);
          if (v.sourceUrl) p.urls.add(v.sourceUrl);
          if (v.publishedAt) recordDate(p, v.publishedAt, false);
          if (v.addedAt) recordDate(p, v.addedAt, true);
          const wk = `art:${v.workId || v.file}`;
          if (!p.works.has(wk)) {
            p.works.set(wk, {
              kind: "artworks",
              id: v.workId || v.file,
              title: v.label,
              subtitle: c.name,
              creditRaw: v.creator || "",
              character: c,
              variant: v,
              variantIndex: i,
              file: v.file,
              thumbFile: v.thumbFile,
              cutoutFile: v.cutoutFile,
              sourceUrl: v.originalSource || v.sourceUrl || "",
              publishedAt: v.publishedAt || "",
              addedAt: v.addedAt || ""
            });
            p.counts.artworks++;
          }
        }
      }
    }

    // 2. Other collections (split joint credits cleanly without merging distinct creators)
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
        const contributors = extractContributors(item.creator);
        const workAuthors = contributors.filter(x => x.role !== "original_designer");
        const targets = workAuthors.length ? workAuthors : contributors;
        for (const contrib of targets) {
          const p = ensure(contrib.name);
          attachChars(p, item.members || item.characters || []);
          if (item.sourceUrl) p.urls.add(item.sourceUrl);
          if (item.publishedAt) recordDate(p, item.publishedAt, false);
          if (item.addedAt) recordDate(p, item.addedAt, true);
          const wk = `${colKey}:${item.id}`;
          if (!p.works.has(wk)) {
            p.works.set(wk, {
              kind: countKey,
              sourceSection: colKey,
              id: item.id,
              title: item.title,
              subtitle: item.subtitle || item.styleType || item.tag || "",
              creditRaw: item.creator || "",
              item,
              file: item.cover || item.file || (item.images && item.images[0]) || "",
              thumbFile: item.coverThumb || item.thumbFile || (item.thumbFiles && item.thumbFiles[0]) || "",
              sourceUrl: item.sourceUrl || "",
              publishedAt: item.publishedAt || "",
              addedAt: item.addedAt || ""
            });
            p.counts[countKey]++;
          }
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
      { key: "early", title: "早期设定", items: [] },
      { key: "base", title: "基础立绘与设定资料", items: [] },
      { key: "model", title: "模型更新与新形态分支", items: [] },
      { key: "outfit", title: "换装与节日特别造型", items: [] },
      { key: "milestone", title: "插画、群像与相关视频", items: [] }
    ];
    const byKey = new Map(groups.map(g => [g.key, g]));

    for (let i = 0; i < variants.length; i++) {
      const v = variants[i];
      const entry = {
        kind: "variant",
        variant: v,
        variantIndex: i,
        title: v.label,
        creator: v.creator || v.artist || "",
        dateText: v.publishedAt ? `发布 ${v.publishedAt}` : (v.addedAt ? `日期待考 · 收录 ${v.addedAt}` : "日期待考"),
        publishedAt: v.publishedAt || "",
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
        dateText: vid.publishedAt ? `发布 ${vid.publishedAt}` : "日期待考",
        publishedAt: vid.publishedAt || "",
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

  // Preserve the index into the original variants array. Never sort by the ingestion date.
  function groupByPublication(stages) {
    const months = new Map();
    const undated = [];
    for (const entry of stages.flatMap(s => s.items).sort((a, b) =>
      (a.publishedAt || "9999").localeCompare(b.publishedAt || "9999"))) {
      if (!entry.publishedAt) {
        undated.push(entry);
        continue;
      }
      const month = entry.publishedAt.slice(0, 7);
      if (!months.has(month)) months.set(month, []);
      months.get(month).push(entry);
    }
    const rows = [...months].map(([key, items]) => ({ key, title: key.replace("-", " 年 ") + " 月", items }));
    if (undated.length) rows.push({ key: "undated", title: "发布日期待考", items: undated });
    return rows;
  }

  function createArtistTimelineController(deps) {
    const aState = {
      directory: { map: new Map(), list: [] },
      activeArtist: null,
      workKindFilter: "all", // all | artworks | couples | memes | comics | derivatives | videos
      subView: "directory", // directory | profile | timeline
      timelineMode: "date",
      timelineCharId: "gemini"
    };

    function refresh(data) {
      aState.directory = buildArtistDirectory(data);
      for (const p of aState.directory.list) {
        p._searchIndex = [
          p.name, p.id, ...p.aliases, p.role, p.bio,
          ...[...p.originalCharList, ...p.relatedCharList].flatMap(c => [c.name, c.id, ...(c.aliases || [])])
        ].map(deps.normalizeTerm).join(" ");
      }
    }

    function searchDirectory(words) {
      return SHARED.searchIndex(aState.directory.list, words, p => [p.name, p.id, ...p.aliases]);
    }

    function selectDirectory() {
      aState.subView = "directory";
      aState.activeArtist = null;
    }

    function renderCharacterTimeline(container, character) {
      if (!container || !character) return;
      container.replaceChildren();
      const groups = buildCharacterTimelineGroups(character, deps.getVideos());
      if (!groups.length) return;

      const head = document.createElement("div");
      head.className = "char-page-block-head";
      const h2 = document.createElement("h2");
      h2.textContent = container.closest?.("#artistsView") ? character.name + " · 设计演变" : "设计演变时间线";
      const note = document.createElement("span");
      note.className = "timeline-honesty-note";
      const variants = character.variants || [];
      const datedCount = variants.filter(v => v.publishedAt).length;
      const items = groups.flatMap(group => group.items);
      const hasDates = items.some(item => item.hasDate);
      note.textContent = "立绘有发布日期 " + datedCount + " / " + variants.length +
        " 张 · 按所列原帖日期展示，收录日仅供参考。";
      const controls = document.createElement("div");
      controls.className = "timeline-switches";
      const modeBar = document.createElement("div");
      modeBar.className = "segmented segmented-compact";
      const category = document.createElement("select");
      category.className = "control-select";
      category.setAttribute("aria-label", "时间线作品类型");
      for (const [kind, label] of [["all", "全部作品"], ["variant", "仅立绘"], ["video", "仅视频"]]) {
        const n = items.filter(item => kind === "all" || item.kind === kind).length;
        if (n) category.add(new Option(label + " " + n, kind));
      }
      if (datedCount && category.options.length > 2) category.value = "variant";
      controls.append(modeBar);
      if (category.options.length > 2) controls.append(category);
      head.append(h2, controls);
      container.append(head, note);
      const track = document.createElement("ol");
      track.className = "evolution-timeline";
      const buttonMap = new Map();
      for (const [key, text] of [["date", "按发布月份"], ["stage", "按设计主题"]]) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.textContent = text;
        btn.className = "segmented-item";
        btn.disabled = key === "date" && !hasDates;
        btn.addEventListener("click", () => {
          aState.timelineMode = key;
          renderTrack();
        });
        buttonMap.set(key, btn);
        modeBar.appendChild(btn);
      }
      category.addEventListener("change", renderTrack);
      function renderTrack() {
        track.replaceChildren();
        const mode = hasDates ? aState.timelineMode : "stage";
        for (const [key, btn] of buttonMap) {
          btn.classList.toggle("is-active", key === mode);
          btn.setAttribute("aria-pressed", String(key === mode));
        }
        const filtered = groups.map(group => ({
          ...group, items: group.items.filter(item => category.value === "all" || item.kind === category.value)
        })).filter(group => group.items.length);
        for (const stage of mode === "date" ? groupByPublication(filtered) : filtered) renderStage(stage);
      }

      function renderStage(stage) {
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

        for (const entry of stage.items) {
          const wrapper = document.createElement("div");
          wrapper.className = "timeline-entry";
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
          wrapper.appendChild(card);
          if (/^https?:\/\//i.test(entry.sourceUrl)) {
            const link = document.createElement("a");
            link.className = "timeline-source";
            link.href = entry.sourceUrl;
            link.target = "_blank";
            link.rel = "noopener noreferrer";
            link.textContent = "原帖 ↗";
            link.setAttribute("aria-label", entry.title + " 原帖");
            wrapper.appendChild(link);
          }
          row.appendChild(wrapper);
        }

        li.append(stageHead, row);
        track.appendChild(li);
      }

      renderTrack();
      container.appendChild(track);
    }

    function renderArtistCards(container, list, openProfile = openArtistProfile) {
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
        nameBtn.addEventListener("click", () => openProfile(p.name));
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
        openBtn.addEventListener("click", () => openProfile(p.name));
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
      roleP.textContent = profile.aliases?.length
        ? `${profile.role} · 归并署名：${profile.aliases.join(" / ")}`
        : profile.role;
      const bioP = document.createElement("p");
      bioP.className = "artist-profile-bio";
      bioP.textContent = profile.bio;

      const metaLine = document.createElement("div");
      metaLine.className = "artist-profile-metrics";
      const dateMetricLabel = profile.latestPublishedAt ? "最近发布日期" : (profile.latestAddedAt ? "最近收录日期" : "发布日期");
      const dateMetricVal = profile.latestPublishedAt || profile.latestAddedAt || "日期待考";
      for (const [label, val] of [
        ["原创设定角色", `${profile.originalCharList.length} 组`],
        ["参与绘制角色", `${profile.relatedCharList.length} 组`],
        ["去重收录作品", `${profile.totalWorks} 件`],
        [dateMetricLabel, dateMetricVal]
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
      container.appendChild(box);
      if (target) renderCharacterTimeline(box, target);
    }

    function openArtistProfile(name, notify = true) {
      const resolved = SHARED?.resolveArtistNameByParam
        ? SHARED.resolveArtistNameByParam(name, aState.directory.map)
        : normalizeArtistName(name);
      if (aState.directory.map.has(resolved)) {
        aState.activeArtist = resolved;
        aState.subView = "profile";
        aState.workKindFilter = "all";
      } else {
        aState.activeArtist = null;
        aState.subView = "directory";
      }
      if (notify) deps.onStateChange();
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

      const { items } = searchDirectory(deps.searchWords());
      if (items.length) renderArtistCards(container, items);
      else {
        const empty = document.createElement("p");
        empty.textContent = "没有找到相关画师。试试画师的别名或角色名。";
        container.appendChild(empty);
      }
      deps.updateSummary(items.length, " 位收录画师与创作者");
    }

    return {
      state: aState,
      refresh,
      render,
      searchDirectory,
      selectDirectory,
      renderArtistCards,
      openArtistProfile,
      renderCharacterTimeline,
      normalizeArtistName
    };
  }

  window.AtlasArtists = {
    createArtistTimelineController,
    groupByPublication,
    buildCharacterTimelineGroups,
    normalizeArtistName,
    renderCharacterTimeline: null // bound on runtime instance
  };
})();
