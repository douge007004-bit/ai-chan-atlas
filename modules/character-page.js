(function () {
  "use strict";

  function createCharacterPageController(deps) {
    const TAX = window.AtlasTaxonomy;
    const pState = {
      character: null,
      activeWorkId: null,
      variantIndex: 0,
      bgMode: "cutout", // cutout | original
      canvasBg: "float", // float | checker | white | black
      formNodeId: null,
      galleryFilter: "all", // all | outfit | turnaround | design | ensemble
      artistFilter: "all",
      collapsedTree: new Set()
    };

    function getScopedVariants(c) {
      let list = c.variants || [];
      if (pState.formNodeId && TAX && c.formTree) {
        const node = TAX.findNodeById(c.formTree, pState.formNodeId);
        if (node) {
          const ids = TAX.collectNodeWorkIds(node);
          list = list.filter(v => ids.has(v.workId));
        }
      }
      if (pState.galleryFilter === "outfit") {
        list = list.filter(v => ["outfit", "festive", "alternate"].includes(v.artType));
      } else if (pState.galleryFilter === "turnaround") {
        list = list.filter(v => v.artType === "turnaround");
      } else if (pState.galleryFilter === "design") {
        list = list.filter(v => ["turnaround", "reference", "costume"].includes(v.artType));
      } else if (pState.galleryFilter === "ensemble") {
        list = list.filter(v => ["duo", "family", "group", "tribute"].includes(v.artType));
      }
      if (pState.artistFilter !== "all") {
        list = list.filter(v => v.artist === pState.artistFilter);
      }
      return list;
    }

    function resolveScopedSelection(c, preferredWorkId = null) {
      const scopedVariants = getScopedVariants(c);
      if (!scopedVariants.length) {
        pState.activeWorkId = null;
        pState.variantIndex = -1;
        return { scopedVariants, currentVariant: null, scopedIdx: -1 };
      }

      const candidates = [];
      if (preferredWorkId) candidates.push(preferredWorkId);
      if (pState.activeWorkId) candidates.push(pState.activeWorkId);
      if (pState.formNodeId && TAX && c.formTree) {
        const node = TAX.findNodeById(c.formTree, pState.formNodeId);
        if (node?.leadWorkId) candidates.push(node.leadWorkId);
      }

      let chosen = null;
      for (const wid of candidates) {
        const hit = scopedVariants.find(v => v.workId === wid);
        if (hit) {
          chosen = hit;
          break;
        }
      }
      if (!chosen) chosen = scopedVariants[0];

      pState.activeWorkId = chosen.workId;
      pState.variantIndex = c.variants.indexOf(chosen);
      return {
        scopedVariants,
        currentVariant: chosen,
        scopedIdx: scopedVariants.indexOf(chosen)
      };
    }

    function selectWorkById(workId, shouldSync = false) {
      const c = pState.character;
      if (!c || !workId) return;
      const hit = (c.variants || []).find(v => v.workId === workId);
      if (!hit) return;
      pState.activeWorkId = hit.workId;
      pState.variantIndex = c.variants.indexOf(hit);
      render();
      if (shouldSync) deps.syncUrlState(true);
    }

    function openCharacterPage(character, opts = {}) {
      if (!character) return;
      const changed = pState.character?.id !== character.id;
      pState.character = character;
      if (changed) {
        pState.collapsedTree.clear();
        pState.galleryFilter = "all";
        pState.artistFilter = "all";
        pState.canvasBg = "float";
      }
      if (opts.galleryFilter !== undefined) pState.galleryFilter = opts.galleryFilter || "all";
      if (opts.artistFilter !== undefined) pState.artistFilter = opts.artistFilter || "all";
      pState.bgMode = opts.bgMode === "original" ? "original" : "cutout";
      pState.formNodeId = opts.formNodeId || null;

      let preferredWorkId = null;
      if (opts.workId && character.variants.some(v => v.workId === opts.workId)) {
        preferredWorkId = opts.workId;
      } else if (Number.isInteger(opts.variantIndex) && opts.variantIndex >= 0 && opts.variantIndex < character.variants.length) {
        preferredWorkId = character.variants[opts.variantIndex]?.workId || null;
      } else {
        preferredWorkId = (character.lead || character.variants[0])?.workId || null;
      }
      pState.activeWorkId = preferredWorkId;
      resolveScopedSelection(character, preferredWorkId);
      render();
    }

    function render() {
      const root = deps.viewEl;
      const c = pState.character;
      if (!root || !c) return;
      root.replaceChildren();
      root.style.setProperty("--char-accent", c.accent || "#1d4ed8");

      const { scopedVariants, currentVariant, scopedIdx } = resolveScopedSelection(c);

      // 1. Top banner bar
      const topBar = document.createElement("header");
      topBar.className = "char-page-header";

      const titleGroup = document.createElement("div");
      titleGroup.className = "char-page-title-group";

      const backBtn = document.createElement("button");
      backBtn.type = "button";
      backBtn.className = "text-action char-page-back";
      backBtn.textContent = "← 返回角色图鉴";
      backBtn.addEventListener("click", () => deps.onBack());

      const headingRow = document.createElement("div");
      headingRow.className = "char-page-heading-row";
      const dot = document.createElement("span");
      dot.className = "swatch-dot char-page-dot";
      dot.setAttribute("aria-hidden", "true");
      const h1 = document.createElement("h1");
      h1.textContent = c.name;
      headingRow.append(dot, h1);

      const aliasLine = document.createElement("p");
      aliasLine.className = "char-page-aliases";
      aliasLine.textContent = c.aliases?.length
        ? `常见称呼：${c.aliases.join(" / ")} · ${c.model}`
        : c.model;

      titleGroup.append(backBtn, headingRow, aliasLine);

      const topActions = document.createElement("div");
      topActions.className = "char-page-actions";

      const favBtn = document.createElement("button");
      favBtn.type = "button";
      favBtn.className = "favorite-btn char-page-fav";
      favBtn.dataset.favoriteChar = c.id;
      favBtn.appendChild(deps.icon("heart"));
      deps.syncFavoriteButton(favBtn, c);
      favBtn.addEventListener("click", () => deps.toggleFavorite(c));

      const shareBtn = document.createElement("button");
      shareBtn.type = "button";
      shareBtn.className = "modal-share-btn";
      shareBtn.textContent = "复制角色页面链接";
      shareBtn.addEventListener("click", async () => {
        deps.syncUrlState(true);
        const copied = await deps.copyTextToClipboard(location.href);
        deps.showToast(copied ? `已复制 ${c.name} 独立详情页链接` : "复制失败，请手动复制地址栏");
      });

      topActions.append(favBtn, shareBtn);
      if (currentVariant && window.AtlasCompare?.createAddButton) {
        topActions.appendChild(window.AtlasCompare.createAddButton({
          character: c,
          variant: currentVariant,
          workId: currentVariant.workId
        }, "加入对比"));
      }
      topBar.append(titleGroup, topActions);
      root.appendChild(topBar);
      const jump = document.createElement("nav");
      jump.className = "atlas-section-nav";
      jump.setAttribute("aria-label", "角色档案目录");
      root.appendChild(jump);
      function addSection(label, section) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.textContent = label;
        section.tabIndex = -1;
        btn.addEventListener("click", () => {
          section.focus({ preventScroll: true });
          section.scrollIntoView({ block: "start", behavior: "instant" });
        });
        jump.appendChild(btn);
      }

      // 2. Two-column main hero: Left HD transparent stage, Right dossier specs
      const mainGrid = document.createElement("div");
      mainGrid.className = "char-page-main";

      // Left stage
      const stageCol = document.createElement("div");
      stageCol.className = "char-page-stage-col";

      const frame = document.createElement("div");
      const hasCutout = Boolean(currentVariant?.cutoutFile);
      const useCutout = hasCutout && pState.bgMode === "cutout";
      frame.className = "char-page-frame" + (useCutout ? " is-cutout" : "") + (!currentVariant ? " is-empty" : "");
      frame.dataset.canvasBg = pState.canvasBg;
      if (currentVariant?.workId) frame.dataset.workId = currentVariant.workId;

      const openCurrentLb = () => {
        if (!currentVariant || !scopedVariants.length) return;
        const idx = Math.max(0, scopedVariants.findIndex(v => v.workId === currentVariant.workId));
        deps.openVariantsLightbox(c, scopedVariants, idx, pState.bgMode);
      };

      if (!currentVariant) {
        const emptyStage = document.createElement("div");
        emptyStage.className = "char-page-empty-stage";
        const msg = document.createElement("p");
        msg.textContent = "当前分支、分类或绘制者筛选下暂无作品。";
        const resetBtn = document.createElement("button");
        resetBtn.type = "button";
        resetBtn.className = "primary-action-btn";
        resetBtn.textContent = "重置筛选查看全部立绘";
        resetBtn.addEventListener("click", () => {
          pState.formNodeId = null;
          pState.galleryFilter = "all";
          pState.artistFilter = "all";
          resolveScopedSelection(c, (c.lead || c.variants[0])?.workId || null);
          render();
          deps.syncUrlState(true);
        });
        emptyStage.append(msg, resetBtn);
        frame.appendChild(emptyStage);
      } else {
        const img = document.createElement("img");
        img.alt = `${c.name} ${currentVariant.label || ""}`;
        img.loading = "eager";
        img.tabIndex = 0;
        img.setAttribute("role", "button");
        img.setAttribute("aria-label", `高清查看 ${c.name} ${currentVariant.label || ""}`);
        if (useCutout) img.className = "is-cutout";
        deps.applyImageFallback(img, currentVariant, useCutout, false);
        img.addEventListener("click", openCurrentLb);
        img.addEventListener("keydown", (e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            openCurrentLb();
          }
        });

        const canStep = scopedVariants.length > 1;
        const prev = document.createElement("button");
        prev.type = "button";
        prev.className = "stage-nav-btn stage-prev";
        prev.setAttribute("aria-label", "上一张作品");
        prev.disabled = !canStep;
        prev.setAttribute("aria-disabled", String(!canStep));
        prev.title = canStep ? "上一张作品" : "当前筛选下仅此 1 张作品";
        prev.appendChild(deps.icon("chevron-left"));
        prev.addEventListener("click", (e) => {
          e.stopPropagation();
          if (!canStep) return;
          const nextIdx = (scopedIdx - 1 + scopedVariants.length) % scopedVariants.length;
          pState.activeWorkId = scopedVariants[nextIdx].workId;
          pState.variantIndex = c.variants.indexOf(scopedVariants[nextIdx]);
          render();
          deps.syncUrlState(true);
        });

        const next = document.createElement("button");
        next.type = "button";
        next.className = "stage-nav-btn stage-next";
        next.setAttribute("aria-label", "下一张作品");
        next.disabled = !canStep;
        next.setAttribute("aria-disabled", String(!canStep));
        next.title = canStep ? "下一张作品" : "当前筛选下仅此 1 张作品";
        next.appendChild(deps.icon("chevron-right"));
        next.addEventListener("click", (e) => {
          e.stopPropagation();
          if (!canStep) return;
          const nextIdx = (scopedIdx + 1) % scopedVariants.length;
          pState.activeWorkId = scopedVariants[nextIdx].workId;
          pState.variantIndex = c.variants.indexOf(scopedVariants[nextIdx]);
          render();
          deps.syncUrlState(true);
        });

        frame.append(prev, img, next);
      }

      // Stage toolbar: cutout/original, background swatch, open HD lightbox
      const stageBar = document.createElement("div");
      stageBar.className = "char-page-stage-bar";

      if (currentVariant && hasCutout) {
        const cutSeg = document.createElement("div");
        cutSeg.className = "segmented segmented-compact";
        for (const [key, label] of [["cutout", "透明去背"], ["original", "原图"]]) {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "segmented-item" + (pState.bgMode === key ? " is-active" : "");
          btn.textContent = label;
          btn.addEventListener("click", () => {
            pState.bgMode = key;
            render();
            deps.syncUrlState(true);
          });
          cutSeg.appendChild(btn);
        }
        stageBar.appendChild(cutSeg);
      }

      const bgSeg = document.createElement("div");
      bgSeg.className = "segmented segmented-compact";
      bgSeg.setAttribute("aria-label", "展示背景");
      for (const [key, label] of [["float", "透明"], ["checker", "棋盘"], ["white", "纯白"], ["black", "纯黑"]]) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "segmented-item" + (pState.canvasBg === key ? " is-active" : "");
        btn.textContent = label;
        btn.addEventListener("click", () => {
          pState.canvasBg = key;
          render();
        });
        bgSeg.appendChild(btn);
      }
      stageBar.appendChild(bgSeg);

      const hdBtn = document.createElement("button");
      hdBtn.type = "button";
      hdBtn.className = "artworks-toggle-btn";
      hdBtn.textContent = "高清浏览器打开";
      hdBtn.disabled = !currentVariant;
      hdBtn.addEventListener("click", openCurrentLb);
      stageBar.appendChild(hdBtn);

      const captionRow = document.createElement("div");
      captionRow.className = "char-page-caption";
      const capLeft = document.createElement("span");
      if (currentVariant) {
        const isFiltered = scopedVariants.length !== c.variants.length;
        capLeft.textContent = `${deps.artNames.get(currentVariant.artType) || ""} · ${currentVariant.label}（${scopedIdx + 1} / ${scopedVariants.length}${isFiltered ? " · 当前筛选" : ""}）`;
        captionRow.appendChild(capLeft);
        if (currentVariant.publishedAt) {
          const date = document.createElement("time");
          date.dateTime = currentVariant.publishedAt;
          date.textContent = "原帖发布 " + currentVariant.publishedAt;
          captionRow.appendChild(date);
        }
        if (currentVariant.artist) {
          const artistBtn = document.createElement("button");
          artistBtn.type = "button";
          artistBtn.className = "text-action";
          artistBtn.textContent = `绘制者：${currentVariant.artist}`;
          artistBtn.addEventListener("click", () => deps.openArtist(currentVariant.artist));
          captionRow.appendChild(artistBtn);
        }
        const cleanSrc = (currentVariant.originalSource || currentVariant.sourceUrl || "").trim();
        if (cleanSrc) {
          const srcA = document.createElement("a");
          srcA.className = "source-link";
          srcA.href = cleanSrc;
          srcA.target = "_blank";
          srcA.rel = "noopener noreferrer";
          srcA.textContent = "查看原帖出处 ↗";
          captionRow.appendChild(srcA);
        }
      } else {
        capLeft.textContent = "当前筛选结果：0 张作品";
        captionRow.appendChild(capLeft);
      }

      const pathEl = document.createElement("div");
      pathEl.className = "variant-form-path";
      const tagsEl = document.createElement("div");
      tagsEl.className = "variant-tags-row";
      if (TAX && currentVariant) {
        TAX.renderVariantMeta(pathEl, tagsEl, currentVariant, c, {
          onSelectFormNode: (nodeId) => {
            pState.formNodeId = nodeId;
            resolveScopedSelection(c);
            render();
            deps.syncUrlState(true);
          },
          onClickTag: (dimKey, val) => deps.openArtworkTag(dimKey, val)
        });
      }

      stageCol.append(frame, stageBar, captionRow, pathEl, tagsEl);

      // Right dossier column
      const infoCol = document.createElement("div");
      infoCol.className = "char-page-info-col";
      addSection("角色百科", infoCol);
      const intro = document.createElement("div");
      intro.className = "dossier-heading";
      const title = document.createElement("h2");
      title.textContent = "角色百科";
      const count = document.createElement("span");
      const creators = new Set(c.variants.map(v => v.artist).filter(Boolean));
      count.textContent = c.variants.length + " 张作品 · " + creators.size + " 组绘制署名";
      intro.append(title, count);
      infoCol.appendChild(intro);

      const summaryP = document.createElement("p");
      summaryP.className = "char-page-summary";
      summaryP.textContent = c.summary;
      infoCol.appendChild(summaryP);

      const specs = document.createElement("dl");
      specs.className = "spec-grid";
      const primaryArtist = deps.illustrator(c.creator);
      const specRows = [
        ["对应模型", c.model],
        ["研发方", c.developer],
        ["原设画师", c.creator || "资料待补", primaryArtist],
        ["所属谱系", `${c.lineage} · ${c.archetype}`]
      ];
      for (const [label, value, artistJump] of specRows) {
        const wrap = document.createElement("div");
        wrap.className = "spec-item";
        const dt = document.createElement("dt");
        dt.textContent = label;
        const dd = document.createElement("dd");
        if (artistJump && artistJump !== "绘制者待补") {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "char-spec-artist-btn";
          btn.textContent = value;
          btn.title = `前往画师 ${artistJump} 主页`;
          btn.addEventListener("click", () => deps.openArtist(artistJump));
          dd.appendChild(btn);
        } else {
          dd.textContent = value;
        }
        wrap.append(dt, dd);
        specs.appendChild(wrap);
      }
      infoCol.appendChild(specs);

      const notes = c.variants.filter(v => v.designNote && /^https?:\/\//i.test(v.sourceUrl));
      if (notes.length) {
        const box = document.createElement("section");
        box.className = "dossier-primary";
        const h = document.createElement("h3");
        h.textContent = "画师说明 · 原帖摘编";
        box.appendChild(h);
        for (const v of notes) {
          const note = document.createElement("p");
          note.textContent = v.designNote;
          const link = document.createElement("a");
          link.href = v.sourceUrl;
          link.rel = "noopener noreferrer";
          link.target = "_blank";
          link.textContent = v.label + " ↗";
          note.append(" ", link);
          box.appendChild(note);
        }
        infoCol.appendChild(box);
      }

      for (const [heading, text] of [
        ["外貌与造型 · 本站整理", c.appearance],
        ["性格与角色梗 · 社区解读", c.personality],
        ["版本差异 · 本站整理", c.comparison],
        ["出处与授权说明", c.attribution || "署名与原帖链接沿用各作品记录。"]
      ]) {
        if (!text) continue;
        const block = document.createElement("div");
        block.className = "dossier-section";
        const h3 = document.createElement("h3");
        h3.textContent = heading;
        const p = document.createElement("p");
        p.textContent = text;
        block.append(h3, p);
        if (text.length > 120) {
          p.classList.add("is-clamped");
          const moreBtn = document.createElement("button");
          moreBtn.type = "button";
          moreBtn.className = "text-action dossier-expand-btn";
          moreBtn.textContent = "展开全文";
          moreBtn.setAttribute("aria-expanded", "false");
          moreBtn.addEventListener("click", () => {
            const expanded = !p.classList.toggle("is-clamped");
            moreBtn.textContent = expanded ? "收起" : "展开全文";
            moreBtn.setAttribute("aria-expanded", String(expanded));
          });
          block.appendChild(moreBtn);
        }
        infoCol.appendChild(block);
      }

      if (c.designSource || (c.videos && c.videos.length)) {
        const linksWrap = document.createElement("div");
        linksWrap.className = "video-links";
        if (c.designSource) {
          const a = document.createElement("a");
          a.href = c.designSource;
          a.target = "_blank";
          a.rel = "noopener noreferrer";
          a.textContent = "角色设定原文 ↗";
          linksWrap.appendChild(a);
        }
        for (const vUrl of c.videos || []) {
          const matched = deps.findVideoByUrl(vUrl);
          if (matched) {
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = "modal-video-play-link";
            btn.textContent = `▶ 播放：${matched.title}`;
            btn.addEventListener("click", () => deps.openVideo(matched));
            linksWrap.appendChild(btn);
          }
        }
        infoCol.appendChild(linksWrap);
      }

      mainGrid.append(stageCol, infoCol);
      root.appendChild(mainGrid);

      // 3. Lower structured sections: Form Tree + Filtered Variant Gallery
      const lowerGrid = document.createElement("div");
      lowerGrid.className = "char-page-lower";

      if (TAX && c.formTree) {
        const treeSec = document.createElement("section");
        treeSec.className = "char-page-block char-page-tree-block";
        TAX.renderFormTree(treeSec, c, {
          selectedNodeId: pState.formNodeId,
          activeWorkId: currentVariant?.workId || null,
          collapsedSet: pState.collapsedTree,
          applyImageFallback: deps.applyImageFallback,
          onSelectNode: (nodeId) => {
            pState.formNodeId = nodeId;
            let preferredId = null;
            if (nodeId) {
              const node = TAX.findNodeById(c.formTree, nodeId);
              preferredId = node?.leadWorkId || [...TAX.collectNodeWorkIds(node)][0] || null;
            }
            resolveScopedSelection(c, preferredId);
            render();
            deps.syncUrlState(true);
          }
        });
        lowerGrid.appendChild(treeSec);
        addSection("形态树", treeSec);
      }

      // Character's categorized artwork gallery (All / Outfits / Turnarounds / Design / Ensembles)
      const gallerySec = document.createElement("section");
      gallerySec.className = "char-page-block char-page-gallery-block";
      const gHead = document.createElement("div");
      gHead.className = "char-page-block-head";
      const gTitle = document.createElement("h2");
      gTitle.textContent = `全部收录立绘与设定（${scopedVariants.length}）`;

      const gControls = document.createElement("div");
      gControls.className = "char-page-gallery-controls";
      const tabSeg = document.createElement("div");
      tabSeg.className = "segmented segmented-compact";
      const filterDefs = [
        ["all", "全部"],
        ["outfit", "换装造型"],
        ["turnaround", "三视图"],
        ["design", "设定资料"],
        ["ensemble", "群像贺图"]
      ];
      for (const [key, label] of filterDefs) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "segmented-item" + (pState.galleryFilter === key ? " is-active" : "");
        btn.textContent = label;
        btn.addEventListener("click", () => {
          pState.galleryFilter = key;
          resolveScopedSelection(c);
          render();
          deps.syncUrlState(true);
        });
        tabSeg.appendChild(btn);
      }

      const artists = [...new Set(c.variants.map(v => v.artist))];
      gControls.appendChild(tabSeg);
      if (artists.length > 1) {
        const aSel = document.createElement("select");
        aSel.className = "control-select";
        aSel.setAttribute("aria-label", "按绘制者筛选");
        aSel.add(new Option("全部绘制者", "all"));
        for (const a of artists) aSel.add(new Option(a, a));
        aSel.value = pState.artistFilter;
        aSel.addEventListener("change", () => {
          pState.artistFilter = aSel.value;
          resolveScopedSelection(c);
          render();
          deps.syncUrlState(true);
        });
        gControls.appendChild(aSel);
      }

      gHead.append(gTitle, gControls);
      gallerySec.appendChild(gHead);

      if (!scopedVariants.length) {
        const empty = document.createElement("p");
        empty.className = "char-page-empty";
        empty.textContent = "当前分支或子分类下暂无作品，可切回「全部」查看。";
        gallerySec.appendChild(empty);
      } else {
        const grid = document.createElement("div");
        grid.className = "char-page-variants-grid";
        scopedVariants.forEach((v) => {
          const origIdx = c.variants.indexOf(v);
          const card = document.createElement("article");
          card.className = "char-variant-card" + (currentVariant && v.workId === currentVariant.workId ? " is-active" : "");
          card.dataset.workId = v.workId;

          const thumbWrap = document.createElement("div");
          thumbWrap.className = "char-variant-thumb" + (v.cutoutFile ? " is-cutout" : "");
          const tImg = document.createElement("img");
          tImg.alt = v.label;
          tImg.loading = "lazy";
          if (v.cutoutFile) tImg.className = "is-cutout";
          deps.applyImageFallback(tImg, v, Boolean(v.cutoutFile), true);
          thumbWrap.appendChild(tImg);
          thumbWrap.addEventListener("click", () => {
            pState.activeWorkId = v.workId;
            pState.variantIndex = origIdx;
            render();
            deps.syncUrlState(true);
            window.scrollTo({ top: 0, behavior: "smooth" });
          });

          const cap = document.createElement("div");
          cap.className = "char-variant-meta";
          const nameEl = document.createElement("span");
          nameEl.className = "char-variant-name";
          nameEl.textContent = v.label;
          const subRow = document.createElement("div");
          subRow.className = "char-variant-sub";
          const artistSpan = document.createElement("span");
          artistSpan.textContent = `${deps.artNames.get(v.artType) || ""} · ${v.artist}`;
          subRow.appendChild(artistSpan);
          if (window.AtlasCompare?.createAddButton) {
            subRow.appendChild(window.AtlasCompare.createAddButton({ character: c, variant: v, workId: v.workId }));
          }
          cap.append(nameEl, subRow);
          card.append(thumbWrap, cap);
          grid.appendChild(card);
        });
        gallerySec.appendChild(grid);
      }
      lowerGrid.appendChild(gallerySec);
      addSection("立绘画廊", gallerySec);
      root.appendChild(lowerGrid);

      // 4. Character design evolution timeline (if AtlasArtists timeline helper is available)
      if (window.AtlasArtists?.renderCharacterTimeline) {
        const timelineSec = document.createElement("section");
        timelineSec.className = "char-page-block";
        window.AtlasArtists.renderCharacterTimeline(timelineSec, c);
        if (timelineSec.childElementCount) {
          root.appendChild(timelineSec);
          addSection("设计演变", timelineSec);
        }
      }

      // 5. Related characters, CPs, videos, comics
      const relatedWrap = document.createElement("section");
      relatedWrap.className = "char-page-block char-page-related-block";
      deps.renderRelatedBundle(relatedWrap, c);
      if (relatedWrap.childElementCount) {
        root.appendChild(relatedWrap);
        addSection("关联作品", relatedWrap);
      }
    }

    return {
      state: pState,
      openCharacterPage,
      selectWorkById,
      render,
      getActiveCharacter: () => pState.character,
      getActiveWorkId: () => pState.activeWorkId
    };
  }

  window.AtlasCharacterPage = {
    createCharacterPageController
  };
})();
