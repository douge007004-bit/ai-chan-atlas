(function () {
  "use strict";

  function createCharacterPageController(deps) {
    const TAX = window.AtlasTaxonomy;
    const pState = {
      character: null,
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
      pState.bgMode = opts.bgMode === "original" ? "original" : "cutout";
      pState.formNodeId = opts.formNodeId || null;
      const idx = Number.isInteger(opts.variantIndex) && opts.variantIndex >= 0 && opts.variantIndex < character.variants.length
        ? opts.variantIndex
        : character.leadIndex;
      pState.variantIndex = idx;
      render();
    }

    function render() {
      const root = deps.viewEl;
      const c = pState.character;
      if (!root || !c) return;
      root.replaceChildren();
      root.style.setProperty("--char-accent", c.accent || "#1d4ed8");

      const currentVariant = c.variants[pState.variantIndex] || c.lead || c.variants[0];
      const scopedVariants = getScopedVariants(c);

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

      // 2. Two-column main hero: Left HD transparent stage, Right dossier specs
      const mainGrid = document.createElement("div");
      mainGrid.className = "char-page-main";

      // Left stage
      const stageCol = document.createElement("div");
      stageCol.className = "char-page-stage-col";

      const frame = document.createElement("div");
      const hasCutout = Boolean(currentVariant?.cutoutFile);
      const useCutout = hasCutout && pState.bgMode === "cutout";
      frame.className = "char-page-frame" + (useCutout ? " is-cutout" : "");
      frame.dataset.canvasBg = pState.canvasBg;

      const img = document.createElement("img");
      img.alt = `${c.name} ${currentVariant?.label || ""}`;
      img.loading = "eager";
      img.tabIndex = 0;
      img.setAttribute("role", "button");
      img.setAttribute("aria-label", `高清查看 ${c.name} ${currentVariant?.label || ""}`);
      if (useCutout) img.className = "is-cutout";
      deps.applyImageFallback(img, currentVariant, useCutout, false);

      const openCurrentLb = () => {
        const list = scopedVariants.length ? scopedVariants : c.variants;
        const idx = Math.max(0, list.indexOf(currentVariant));
        deps.openVariantsLightbox(c, list, idx, pState.bgMode);
      };
      img.addEventListener("click", openCurrentLb);
      img.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          openCurrentLb();
        }
      });

      if (c.variants.length > 1) {
        const prev = document.createElement("button");
        prev.type = "button";
        prev.className = "stage-nav-btn stage-prev";
        prev.setAttribute("aria-label", "上一张作品");
        prev.appendChild(deps.icon("chevron-left"));
        prev.addEventListener("click", (e) => {
          e.stopPropagation();
          pState.variantIndex = (pState.variantIndex - 1 + c.variants.length) % c.variants.length;
          render();
          deps.syncUrlState(true);
        });
        const next = document.createElement("button");
        next.type = "button";
        next.className = "stage-nav-btn stage-next";
        next.setAttribute("aria-label", "下一张作品");
        next.appendChild(deps.icon("chevron-right"));
        next.addEventListener("click", (e) => {
          e.stopPropagation();
          pState.variantIndex = (pState.variantIndex + 1) % c.variants.length;
          render();
          deps.syncUrlState(true);
        });
        frame.append(prev, img, next);
      } else {
        frame.appendChild(img);
      }

      // Stage toolbar: cutout/original, background swatch, open HD lightbox
      const stageBar = document.createElement("div");
      stageBar.className = "char-page-stage-bar";

      if (hasCutout) {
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
      hdBtn.addEventListener("click", openCurrentLb);
      stageBar.appendChild(hdBtn);

      const captionRow = document.createElement("div");
      captionRow.className = "char-page-caption";
      const capLeft = document.createElement("span");
      capLeft.textContent = `${deps.artNames.get(currentVariant.artType) || ""} · ${currentVariant.label}（${pState.variantIndex + 1} / ${c.variants.length}）`;
      captionRow.appendChild(capLeft);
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

      const pathEl = document.createElement("div");
      pathEl.className = "variant-form-path";
      const tagsEl = document.createElement("div");
      tagsEl.className = "variant-tags-row";
      if (TAX) {
        TAX.renderVariantMeta(pathEl, tagsEl, currentVariant, c, {
          onSelectFormNode: (nodeId) => {
            pState.formNodeId = nodeId;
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

      for (const [heading, text] of [
        ["外貌与造型", c.appearance],
        ["性格与角色梗", c.personality],
        ["造型对照", c.comparison],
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
          collapsedSet: pState.collapsedTree,
          applyImageFallback: deps.applyImageFallback,
          onSelectNode: (nodeId) => {
            pState.formNodeId = nodeId;
            if (nodeId) {
              const node = TAX.findNodeById(c.formTree, nodeId);
              const firstId = node?.leadWorkId || [...TAX.collectNodeWorkIds(node)][0];
              const hitIdx = c.variants.findIndex(v => v.workId === firstId);
              if (hitIdx >= 0) pState.variantIndex = hitIdx;
            }
            render();
            deps.syncUrlState(true);
          }
        });
        lowerGrid.appendChild(treeSec);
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
          render();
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
          render();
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
          card.className = "char-variant-card" + (origIdx === pState.variantIndex ? " is-active" : "");

          const thumbWrap = document.createElement("div");
          thumbWrap.className = "char-variant-thumb" + (v.cutoutFile ? " is-cutout" : "");
          const tImg = document.createElement("img");
          tImg.alt = v.label;
          tImg.loading = "lazy";
          if (v.cutoutFile) tImg.className = "is-cutout";
          deps.applyImageFallback(tImg, v, Boolean(v.cutoutFile), true);
          thumbWrap.appendChild(tImg);
          thumbWrap.addEventListener("click", () => {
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
      root.appendChild(lowerGrid);

      // 4. Character design evolution timeline (if AtlasArtists timeline helper is available)
      if (window.AtlasArtists?.renderCharacterTimeline) {
        const timelineSec = document.createElement("section");
        timelineSec.className = "char-page-block";
        window.AtlasArtists.renderCharacterTimeline(timelineSec, c);
        if (timelineSec.childElementCount) root.appendChild(timelineSec);
      }

      // 5. Related characters, CPs, videos, comics
      const relatedWrap = document.createElement("section");
      relatedWrap.className = "char-page-block char-page-related-block";
      deps.renderRelatedBundle(relatedWrap, c);
      if (relatedWrap.childElementCount) root.appendChild(relatedWrap);
    }

    return {
      state: pState,
      openCharacterPage,
      render,
      getActiveCharacter: () => pState.character
    };
  }

  window.AtlasCharacterPage = {
    createCharacterPageController
  };
})();
