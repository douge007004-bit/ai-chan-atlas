(function () {
  "use strict";

  const TAG_DIMENSIONS = [
    {
      key: "source",
      label: "创作来源",
      order: ["原作者", "官方", "社区二创", "站长企划"]
    },
    {
      key: "form",
      label: "角色形态",
      order: ["初代", "模型分支", "特殊形态"]
    },
    {
      key: "outfit",
      label: "服装类型",
      order: ["女仆装", "礼服", "长裙", "短裙", "长袍", "制服", "JK", "冬装", "旗袍", "古风", "水手服", "节日装", "科幻机能", "奇幻幻想", "换装常服", "工装", "外套", "泳装", "机甲"]
    },
    {
      key: "festival",
      label: "节日主题",
      order: ["圣诞节", "万圣节", "春节", "七夕", "中秋节", "国庆", "周年庆", "里程碑贺图"]
    },
    {
      key: "composition",
      label: "人物构图",
      order: ["单人", "双人", "多人", "家族群像", "造型对照", "分镜漫画"]
    },
    {
      key: "framing",
      label: "画面范围",
      order: ["全身", "七分身", "半身", "胸像", "头像", "三视图", "设定资料", "多人群像"]
    },
    {
      key: "background",
      label: "背景类型",
      order: ["透明", "白底", "纯色", "场景", "实景合成"]
    },
    {
      key: "style",
      label: "画风类型",
      order: ["正比", "Q版", "3D", "写实", "像素风", "厚涂"]
    },
    {
      key: "usage",
      label: "作品用途",
      order: ["立绘", "壁纸", "海报", "设定参考", "插画欣赏", "同框纪念"]
    }
  ];

  const DIMENSION_MAP = new Map(TAG_DIMENSIONS.map(d => [d.key, d]));

  const KIND_LABELS = {
    family: "家族",
    branch: "分支",
    form: "形态",
    outfit: "造型",
    ensemble: "群像"
  };

  function emptyTagFilters() {
    const obj = {};
    for (const d of TAG_DIMENSIONS) obj[d.key] = [];
    return obj;
  }

  function cloneTagFilters(src) {
    const out = emptyTagFilters();
    if (!src || typeof src !== "object") return out;
    for (const d of TAG_DIMENSIONS) {
      if (Array.isArray(src[d.key])) {
        out[d.key] = [...new Set(src[d.key].filter(Boolean))];
      }
    }
    return out;
  }

  function countActiveTags(activeTags) {
    if (!activeTags) return 0;
    let total = 0;
    for (const d of TAG_DIMENSIONS) {
      if (Array.isArray(activeTags[d.key])) total += activeTags[d.key].length;
    }
    return total;
  }

  function serializeTagFilters(activeTags) {
    if (!activeTags) return "";
    const parts = [];
    for (const d of TAG_DIMENSIONS) {
      const vals = activeTags[d.key];
      if (Array.isArray(vals) && vals.length) {
        parts.push(`${d.key}:${vals.join(",")}`);
      }
    }
    return parts.join("|");
  }

  function parseTagFilters(raw) {
    const out = emptyTagFilters();
    if (!raw || typeof raw !== "string") return out;
    for (const part of raw.split("|")) {
      const idx = part.indexOf(":");
      if (idx <= 0) continue;
      const key = part.slice(0, idx).trim();
      if (!DIMENSION_MAP.has(key)) continue;
      const vals = part.slice(idx + 1).split(",").map(s => s.trim()).filter(Boolean);
      out[key] = [...new Set(vals)];
    }
    return out;
  }

  function matchesTagFilters(work, activeTags, onlyNeedsReview = false) {
    if (onlyNeedsReview && work.reviewStatus !== "needs_review") return false;
    if (!activeTags) return true;
    const tags = work.tags || {};
    for (const d of TAG_DIMENSIONS) {
      const selected = activeTags[d.key];
      if (!selected || !selected.length) continue;
      const values = Array.isArray(tags[d.key]) ? tags[d.key] : [];
      // Within the same dimension match any selected tag (OR); across dimensions require all (AND).
      if (!selected.some(tag => values.includes(tag))) return false;
    }
    return true;
  }

  function collectTagFacets(works, activeTags, onlyNeedsReview = false) {
    const facets = new Map();
    for (const dim of TAG_DIMENSIONS) {
      const others = cloneTagFilters(activeTags);
      others[dim.key] = [];
      const counts = new Map();
      for (const work of works) {
        if (!matchesTagFilters(work, others, onlyNeedsReview)) continue;
        const vals = Array.isArray(work.tags?.[dim.key]) ? work.tags[dim.key] : [];
        for (const v of vals) counts.set(v, (counts.get(v) || 0) + 1);
      }
      // Keep canonical order first, then any extra custom tags alphabetically.
      const ordered = [];
      for (const name of dim.order) {
        const count = counts.get(name) || 0;
        const isSelected = Boolean(activeTags?.[dim.key]?.includes(name));
        if (count > 0 || isSelected) ordered.push({ value: name, count, selected: isSelected });
        counts.delete(name);
      }
      for (const [name, count] of [...counts.entries()].sort((a, b) => b[1] - a[1])) {
        ordered.push({ value: name, count, selected: Boolean(activeTags?.[dim.key]?.includes(name)) });
      }
      facets.set(dim.key, ordered);
    }
    return facets;
  }

  function collectNodeWorkIds(node, set = new Set()) {
    if (!node) return set;
    for (const wid of node.workIds || []) set.add(wid);
    for (const child of node.children || []) collectNodeWorkIds(child, set);
    return set;
  }

  function findNodeById(node, targetId) {
    if (!node || !targetId) return null;
    if (node.id === targetId) return node;
    for (const child of node.children || []) {
      const hit = findNodeById(child, targetId);
      if (hit) return hit;
    }
    return null;
  }

  function findFormPath(node, workId, trail = []) {
    if (!node || !workId) return null;
    const next = [...trail, node];
    if (Array.isArray(node.workIds) && node.workIds.includes(workId)) return next;
    for (const child of node.children || []) {
      const hit = findFormPath(child, workId, next);
      if (hit) return hit;
    }
    return null;
  }

  function collectTreeKeywords(node, out = []) {
    if (!node) return out;
    if (node.name) out.push(node.name);
    if (node.summary) out.push(node.summary);
    for (const child of node.children || []) collectTreeKeywords(child, out);
    return out;
  }

  function renderTagFilterPanel(container, works, activeTags, options = {}) {
    if (!container) return;
    const onlyNeedsReview = Boolean(options.onlyNeedsReview);
    const expanded = Boolean(options.expanded);
    const onToggleTag = options.onToggleTag || (() => {});
    const onToggleReview = options.onToggleReview || (() => {});
    const onClearAll = options.onClearAll || (() => {});
    const onToggleExpand = options.onToggleExpand || (() => {});

    const activeCount = countActiveTags(activeTags);
    const reviewCount = works.filter(w => w.reviewStatus === "needs_review").length;
    container.replaceChildren();

    const headerBar = document.createElement("div");
    headerBar.className = "tag-filter-bar";

    const expandBtn = document.createElement("button");
    expandBtn.type = "button";
    expandBtn.className = "tag-filter-toggle";
    expandBtn.setAttribute("aria-expanded", String(expanded));
    expandBtn.textContent = activeCount > 0
      ? `多维标签筛选（已选 ${activeCount}）`
      : "多维标签筛选";
    expandBtn.addEventListener("click", () => onToggleExpand(!expanded));
    headerBar.appendChild(expandBtn);

    if (reviewCount > 0 || onlyNeedsReview) {
      const reviewBtn = document.createElement("button");
      reviewBtn.type = "button";
      reviewBtn.className = "tag-review-toggle" + (onlyNeedsReview ? " is-active" : "");
      reviewBtn.setAttribute("aria-pressed", String(onlyNeedsReview));
      reviewBtn.textContent = `待核实 ${reviewCount}`;
      reviewBtn.title = "查看自动推断存在疑问、建议人工核实的条目";
      reviewBtn.addEventListener("click", () => onToggleReview(!onlyNeedsReview));
      headerBar.appendChild(reviewBtn);
    }

    if (activeCount > 0) {
      const activeList = document.createElement("div");
      activeList.className = "tag-active-pills";
      for (const dim of TAG_DIMENSIONS) {
        for (const val of activeTags[dim.key] || []) {
          const chip = document.createElement("button");
          chip.type = "button";
          chip.className = "tag-active-pill";
          chip.title = `移除 ${dim.label}：${val}`;
          const dimSpan = document.createElement("span");
          dimSpan.className = "tag-active-dim";
          dimSpan.textContent = dim.label;
          const valSpan = document.createElement("span");
          valSpan.textContent = val;
          const closeSpan = document.createElement("span");
          closeSpan.className = "tag-active-x";
          closeSpan.setAttribute("aria-hidden", "true");
          closeSpan.textContent = "×";
          chip.append(dimSpan, valSpan, closeSpan);
          chip.addEventListener("click", () => onToggleTag(dim.key, val));
          activeList.appendChild(chip);
        }
      }
      const clearBtn = document.createElement("button");
      clearBtn.type = "button";
      clearBtn.className = "text-action tag-clear-btn";
      clearBtn.textContent = "清空标签";
      clearBtn.addEventListener("click", onClearAll);
      activeList.appendChild(clearBtn);
      headerBar.appendChild(activeList);
    }

    container.appendChild(headerBar);

    if (!expanded) return;

    const facets = collectTagFacets(works, activeTags, onlyNeedsReview);
    const panel = document.createElement("div");
    panel.className = "tag-filter-panel";
    const hint = document.createElement("p");
    hint.className = "atlas-filter-hint";
    hint.textContent = "同行任选，跨行同时满足。人物构图按画面统计，同一角色的三视图按单人计。";
    panel.appendChild(hint);

    for (const dim of TAG_DIMENSIONS) {
      const items = facets.get(dim.key) || [];
      if (!items.length) continue;
      const row = document.createElement("div");
      row.className = "tag-dim-row";

      const label = document.createElement("span");
      label.className = "tag-dim-label";
      label.textContent = dim.label;

      const optionsWrap = document.createElement("div");
      optionsWrap.className = "tag-dim-options";
      optionsWrap.setAttribute("role", "group");
      optionsWrap.setAttribute("aria-label", dim.label);

      for (const item of items) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "tag-opt-btn" + (item.selected ? " is-active" : "");
        btn.setAttribute("aria-pressed", String(item.selected));
        btn.disabled = item.count === 0 && !item.selected;

        const nameEl = document.createElement("span");
        nameEl.textContent = item.value;
        const countEl = document.createElement("span");
        countEl.className = "tag-opt-count";
        countEl.textContent = String(item.count);
        btn.append(nameEl, countEl);
        btn.addEventListener("click", () => onToggleTag(dim.key, item.value));
        optionsWrap.appendChild(btn);
      }

      row.append(label, optionsWrap);
      panel.appendChild(row);
    }

    container.appendChild(panel);
  }

  function renderFormTree(container, character, options = {}) {
    if (!container) return;
    const tree = character?.formTree;
    if (!tree || !Array.isArray(tree.children) || !tree.children.length) {
      container.hidden = true;
      container.replaceChildren();
      return;
    }

    container.hidden = false;
    container.replaceChildren();

    const selectedNodeId = options.selectedNodeId || null;
    const collapsedSet = options.collapsedSet || new Set();
    const activeWorkId = options.activeWorkId || null;
    const onSelectNode = options.onSelectNode || (() => {});
    const applyImageFallback = options.applyImageFallback;
    const variantByWorkId = new Map((character.variants || []).map(v => [v.workId, v]));

    // Locate the branch trail containing the currently active artwork and auto-expand its ancestors.
    const activeWorkTrail = activeWorkId ? findFormPath(tree, activeWorkId) : null;
    const activeWorkNodeId = activeWorkTrail?.length ? activeWorkTrail[activeWorkTrail.length - 1].id : null;
    if (activeWorkTrail && activeWorkTrail.length > 1 && !options.skipAutoExpand) {
      for (let i = 1; i < activeWorkTrail.length - 1; i++) {
        collapsedSet.delete(activeWorkTrail[i].id);
      }
    }

    const head = document.createElement("div");
    head.className = "form-tree-head";

    const titleWrap = document.createElement("div");
    titleWrap.className = "form-tree-title-wrap";
    const heading = document.createElement("h3");
    heading.textContent = "角色形态树";
    const totalIds = collectNodeWorkIds(tree);
    const totalCount = document.createElement("span");
    totalCount.className = "form-tree-total";
    totalCount.textContent = `${totalIds.size} 件作品`;
    titleWrap.append(heading, totalCount);

    const tools = document.createElement("div");
    tools.className = "form-tree-tools";

    if (activeWorkNodeId && activeWorkNodeId !== selectedNodeId) {
      const locateBtn = document.createElement("button");
      locateBtn.type = "button";
      locateBtn.className = "text-action";
      locateBtn.textContent = "定位当前形态";
      locateBtn.addEventListener("click", () => {
        if (activeWorkTrail) {
          for (let i = 1; i < activeWorkTrail.length; i++) collapsedSet.delete(activeWorkTrail[i].id);
        }
        onSelectNode(activeWorkNodeId);
      });
      tools.appendChild(locateBtn);
    }

    if (selectedNodeId) {
      const resetBtn = document.createElement("button");
      resetBtn.type = "button";
      resetBtn.className = "text-action";
      resetBtn.textContent = "查看全部分支";
      resetBtn.addEventListener("click", () => onSelectNode(null));
      tools.appendChild(resetBtn);
    }

    const expandableIds = [];
    const walkExpandable = (node, depth) => {
      if (depth > 0 && Array.isArray(node.children) && node.children.length) {
        expandableIds.push(node.id);
      }
      for (const ch of node.children || []) walkExpandable(ch, depth + 1);
    };
    walkExpandable(tree, 0);

    if (expandableIds.length > 0) {
      const expandAllBtn = document.createElement("button");
      expandAllBtn.type = "button";
      expandAllBtn.className = "text-action";
      expandAllBtn.textContent = "展开全部";
      expandAllBtn.addEventListener("click", () => {
        collapsedSet.clear();
        renderFormTree(container, character, { ...options, skipAutoExpand: true });
      });
      const collapseAllBtn = document.createElement("button");
      collapseAllBtn.type = "button";
      collapseAllBtn.className = "text-action";
      collapseAllBtn.textContent = "折叠全部";
      collapseAllBtn.addEventListener("click", () => {
        expandableIds.forEach(id => collapsedSet.add(id));
        renderFormTree(container, character, { ...options, skipAutoExpand: true });
      });
      tools.append(expandAllBtn, collapseAllBtn);
    }

    head.append(titleWrap, tools);
    container.appendChild(head);

    // Selected node info card (summary, representative portrait, source link).
    const activeNode = selectedNodeId ? findNodeById(tree, selectedNodeId) : tree;
    if (activeNode && (activeNode.summary || (selectedNodeId && (activeNode.leadWorkId || activeNode.sourceUrl)))) {
      const infoCard = document.createElement("div");
      infoCard.className = "form-node-card";

      const leadVariant = variantByWorkId.get(activeNode.leadWorkId) ||
        variantByWorkId.get([...collectNodeWorkIds(activeNode)][0]);
      if (leadVariant && applyImageFallback && selectedNodeId) {
        const thumbBox = document.createElement("div");
        thumbBox.className = "form-node-thumb";
        const img = document.createElement("img");
        img.alt = `${character.name} ${activeNode.name}`;
        img.loading = "lazy";
        if (leadVariant.cutoutFile) img.className = "is-cutout";
        applyImageFallback(img, leadVariant, true, true);
        thumbBox.appendChild(img);
        infoCard.appendChild(thumbBox);
      }

      const infoBody = document.createElement("div");
      infoBody.className = "form-node-info";
      if (selectedNodeId) {
        const nodeName = document.createElement("div");
        nodeName.className = "form-node-title";
        nodeName.textContent = activeNode.name;
        infoBody.appendChild(nodeName);
      }
      if (activeNode.summary) {
        const p = document.createElement("p");
        p.className = "form-node-summary";
        p.textContent = activeNode.summary;
        infoBody.appendChild(p);
      }
      const srcUrl = activeNode.sourceUrl || leadVariant?.originalSource || leadVariant?.sourceUrl;
      if (selectedNodeId && srcUrl) {
        const link = document.createElement("a");
        link.className = "inline-ext-link form-node-source";
        link.href = srcUrl;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.textContent = "查看该形态出处 ↗";
        infoBody.appendChild(link);
      }
      infoCard.appendChild(infoBody);
      container.appendChild(infoCard);
    }

    const listRoot = document.createElement("ul");
    listRoot.className = "form-tree-list";
    listRoot.setAttribute("role", "tree");
    listRoot.setAttribute("aria-label", `${character.name} 形态树`);

    function buildBranch(node, depth) {
      const li = document.createElement("li");
      li.className = "form-tree-item";
      li.setAttribute("role", "treeitem");

      const hasChildren = Array.isArray(node.children) && node.children.length > 0;
      const isCollapsed = hasChildren && collapsedSet.has(node.id);
      const isSelected = selectedNodeId === node.id;
      const isCurrentWorkBranch = activeWorkNodeId === node.id;
      const count = collectNodeWorkIds(node).size;

      if (hasChildren) li.setAttribute("aria-expanded", String(!isCollapsed));
      li.setAttribute("aria-selected", String(isSelected));

      const row = document.createElement("div");
      row.className = "form-tree-row" + (isSelected ? " is-active" : "") + (isCurrentWorkBranch ? " is-current-work" : "");

      if (hasChildren) {
        const caret = document.createElement("button");
        caret.type = "button";
        caret.className = "form-tree-caret";
        caret.setAttribute("aria-label", (isCollapsed ? "展开 " : "折叠 ") + node.name);
        caret.textContent = isCollapsed ? "▸" : "▾";
        caret.addEventListener("click", (e) => {
          e.stopPropagation();
          if (collapsedSet.has(node.id)) collapsedSet.delete(node.id);
          else collapsedSet.add(node.id);
          renderFormTree(container, character, { ...options, skipAutoExpand: true });
        });
        row.appendChild(caret);
      } else {
        const spacer = document.createElement("span");
        spacer.className = "form-tree-leaf-dot";
        spacer.setAttribute("aria-hidden", "true");
        row.appendChild(spacer);
      }

      const selectBtn = document.createElement("button");
      selectBtn.type = "button";
      selectBtn.className = "form-tree-btn";
      const labelEl = document.createElement("span");
      labelEl.className = "form-tree-label";
      labelEl.textContent = node.name;
      const metaEl = document.createElement("span");
      metaEl.className = "form-tree-meta";
      const kindText = KIND_LABELS[node.kind] || "";
      metaEl.textContent = kindText ? `${kindText} · ${count}` : String(count);
      selectBtn.append(labelEl, metaEl);
      selectBtn.addEventListener("click", () => {
        onSelectNode(isSelected ? null : node.id);
      });
      row.appendChild(selectBtn);
      li.appendChild(row);

      if (hasChildren && !isCollapsed) {
        const ul = document.createElement("ul");
        ul.className = "form-tree-children";
        ul.setAttribute("role", "group");
        for (const child of node.children) {
          ul.appendChild(buildBranch(child, depth + 1));
        }
        li.appendChild(ul);
      }
      return li;
    }

    for (const branch of tree.children) {
      listRoot.appendChild(buildBranch(branch, 1));
    }
    container.appendChild(listRoot);
  }

  function renderVariantMeta(pathEl, tagsEl, variant, character, options = {}) {
    const onSelectFormNode = options.onSelectFormNode || (() => {});
    const onClickTag = options.onClickTag || (() => {});

    if (pathEl) {
      pathEl.replaceChildren();
      const trail = character?.formTree && variant?.workId
        ? findFormPath(character.formTree, variant.workId)
        : null;
      if (trail && trail.length > 1) {
        pathEl.hidden = false;
        trail.forEach((node, idx) => {
          if (idx > 0) {
            const sep = document.createElement("span");
            sep.className = "form-path-sep";
            sep.setAttribute("aria-hidden", "true");
            sep.textContent = "›";
            pathEl.appendChild(sep);
          }
          if (idx === 0) {
            const rootSpan = document.createElement("span");
            rootSpan.className = "form-path-root";
            rootSpan.textContent = node.name;
            pathEl.appendChild(rootSpan);
          } else {
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = "form-path-node";
            btn.textContent = node.name;
            btn.title = `筛选形态分支：${node.name}`;
            btn.addEventListener("click", () => onSelectFormNode(node.id));
            pathEl.appendChild(btn);
          }
        });
      } else {
        pathEl.hidden = true;
      }
    }

    if (tagsEl) {
      tagsEl.replaceChildren();
      const tags = variant?.tags || {};
      let added = 0;
      for (const dim of TAG_DIMENSIONS) {
        const vals = Array.isArray(tags[dim.key]) ? tags[dim.key] : [];
        for (const val of vals) {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "variant-tag-btn";
          btn.title = `按「${dim.label}：${val}」在图鉴中筛选同类作品`;
          btn.textContent = val;
          btn.addEventListener("click", () => onClickTag(dim.key, val));
          tagsEl.appendChild(btn);
          added++;
        }
      }
      if (variant?.width && variant?.height) {
        const dimNote = document.createElement("span");
        dimNote.className = "variant-meta-note";
        dimNote.textContent = `${variant.width}×${variant.height}`;
        tagsEl.appendChild(dimNote);
        added++;
      }
      if (variant?.reviewStatus === "needs_review") {
        const reviewNote = document.createElement("span");
        reviewNote.className = "variant-review-flag";
        reviewNote.textContent = `待核实：${variant.reviewReason || "建议人工确认"}`;
        tagsEl.appendChild(reviewNote);
        added++;
      } else if (variant?.classificationSource === "manual") {
        const manualNote = document.createElement("span");
        manualNote.className = "variant-verified-flag";
        manualNote.textContent = "人工已确认";
        tagsEl.appendChild(manualNote);
        added++;
      }
      tagsEl.hidden = added === 0;
    }
  }

  window.AtlasTaxonomy = {
    TAG_DIMENSIONS,
    KIND_LABELS,
    emptyTagFilters,
    cloneTagFilters,
    countActiveTags,
    serializeTagFilters,
    parseTagFilters,
    matchesTagFilters,
    collectTagFacets,
    collectNodeWorkIds,
    findNodeById,
    findFormPath,
    collectTreeKeywords,
    renderTagFilterPanel,
    renderFormTree,
    renderVariantMeta
  };
})();
