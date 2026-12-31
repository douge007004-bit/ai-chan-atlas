(function () {
  "use strict";

  const MAX_ITEMS = 4;
  const MIN_SCALE = 0.4;
  const MAX_SCALE = 4;

  // Measure the existing transparent artwork, including accessories. Never alter
  // or re-encode the image. Return fractional bounds so they survive resizing.
  function visibleBounds(pixels, width, height) {
    let left = width, top = height, right = -1, bottom = -1;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (pixels[4 * (y * width + x) + 3] < 32) continue;
        left = Math.min(left, x);
        right = Math.max(right, x);
        top = Math.min(top, y);
        bottom = Math.max(bottom, y);
      }
    }
    if (right < left) return null;
    return { x: (right + left + 1) / (2 * width), y: top / height,
      w: (right - left + 1) / width, h: (bottom - top + 1) / height };
  }

  function createCompareController(deps) {
    const TAX = window.AtlasTaxonomy;
    const dockEl = document.getElementById("compareDock");
    const dockItemsEl = document.getElementById("compareDockItems");
    const dockCountEl = document.getElementById("compareDockCount");
    const dockOpenBtn = document.getElementById("compareDockOpen");
    const dockClearBtn = document.getElementById("compareDockClear");

    const modalEl = document.getElementById("compareModal");
    const closeBtn = document.getElementById("closeCompareModal");
    const syncToggleBtn = document.getElementById("compareSyncToggle");
    const equalBtn = document.getElementById("compareEqualHeight");
    const baselineToggleBtn = document.getElementById("compareBaselineToggle");
    const alignSelect = document.getElementById("compareAlignSelect");
    const bgSelect = document.getElementById("compareBgSelect");
    const globalScaleRange = document.getElementById("compareGlobalScale");
    const globalScaleLabel = document.getElementById("compareGlobalScaleVal");
    const resetViewBtn = document.getElementById("compareResetView");
    const clearAllBtn = document.getElementById("compareClearAll");
    const stageEl = document.getElementById("compareStage");

    const cState = {
      items: [], // { workId, label, character, variant, artist, artType, formPath, width, height, scale, tx, ty, useCutout }
      syncTransform: true,
      equalHeight: false,
      showBaseline: true,
      align: "bottom", // bottom | center | top
      bg: "float", // float | checker | white | black | slate
      globalScale: 1,
      triggerEl: null
    };

    function normalizeEntry(raw) {
      if (!raw) return null;
      const variant = raw.variant || raw;
      const workId = raw.workId || variant.workId || variant.file;
      if (!workId) return null;
      const character = raw.character || raw.primaryChar || null;
      const formTrail = TAX && character?.formTree && workId
        ? TAX.findFormPath(character.formTree, workId)
        : null;
      return {
        workId,
        label: raw.label || variant.label || "未命名作品",
        character,
        variant,
        artist: raw.artist || variant.artist || deps.illustrator(variant.creator || character?.creator),
        artType: raw.artType || variant.artType || "base",
        formPath: formTrail ? formTrail.slice(1).map(n => n.name).join(" › ") : "",
        width: raw.width || variant.width || 0,
        height: raw.height || variant.height || 0,
        useCutout: Boolean(variant.cutoutFile),
        scale: 1,
        tx: 0,
        ty: 0
      };
    }

    function has(workId) {
      return cState.items.some(it => it.workId === workId);
    }

    function syncAllButtons() {
      document.querySelectorAll("[data-compare-work]").forEach(btn => {
        const active = has(btn.dataset.compareWork);
        btn.setAttribute("aria-pressed", String(active));
        btn.classList.toggle("is-active", active);
        btn.title = active ? "已在对比栏（点击移除）" : "加入立绘对比（最多 4 张）";
        if (btn.dataset.compareLabel !== undefined) {
          btn.textContent = active ? "已在对比栏" : btn.dataset.compareLabel;
        }
      });
    }

    function renderDock() {
      if (!dockEl || !dockItemsEl) return;
      const n = cState.items.length;
      dockEl.hidden = n === 0;
      document.body.classList.toggle("has-compare-dock", n > 0);
      if (dockCountEl) dockCountEl.textContent = `${n} / ${MAX_ITEMS}`;
      if (dockOpenBtn) {
        dockOpenBtn.disabled = n < 2;
        dockOpenBtn.textContent = n < 2 ? "再选 1 张即可对比" : `开始并排对比（${n} 张）`;
      }
      dockItemsEl.replaceChildren();
      cState.items.forEach((item, idx) => {
        const chip = document.createElement("div");
        chip.className = "compare-dock-chip";
        const thumb = document.createElement("img");
        thumb.alt = item.label;
        thumb.loading = "lazy";
        if (item.variant.cutoutFile) thumb.className = "is-cutout";
        deps.applyImageFallback(thumb, item.variant, Boolean(item.variant.cutoutFile), true);
        const name = document.createElement("span");
        name.textContent = item.character ? `${item.character.name} · ${item.label}` : item.label;
        const rm = document.createElement("button");
        rm.type = "button";
        rm.className = "compare-dock-remove";
        rm.setAttribute("aria-label", `移出对比：${item.label}`);
        rm.textContent = "×";
        rm.addEventListener("click", () => removeAt(idx));
        chip.append(thumb, name, rm);
        dockItemsEl.appendChild(chip);
      });
      syncAllButtons();
    }

    function toggle(raw) {
      const entry = normalizeEntry(raw);
      if (!entry) return false;
      const idx = cState.items.findIndex(it => it.workId === entry.workId);
      if (idx >= 0) {
        cState.items.splice(idx, 1);
        deps.showToast(`已从对比栏移除《${entry.label}》`);
      } else {
        if (cState.items.length >= MAX_ITEMS) {
          deps.showToast(`对比栏最多同时比较 ${MAX_ITEMS} 张作品`);
          return false;
        }
        cState.items.push(entry);
        deps.showToast(`已加入对比栏（${cState.items.length}/${MAX_ITEMS}）`);
      }
      renderDock();
      if (modalEl && !modalEl.hidden) {
        if (cState.items.length < 2) closeModal();
        else renderStage();
      }
      return idx < 0;
    }

    function removeAt(idx) {
      if (idx < 0 || idx >= cState.items.length) return;
      cState.items.splice(idx, 1);
      renderDock();
      if (modalEl && !modalEl.hidden) {
        if (cState.items.length < 2) closeModal();
        else renderStage();
      }
    }

    function swap(idxA, idxB) {
      if (idxA < 0 || idxB < 0 || idxA >= cState.items.length || idxB >= cState.items.length) return;
      const tmp = cState.items[idxA];
      cState.items[idxA] = cState.items[idxB];
      cState.items[idxB] = tmp;
      renderDock();
      renderStage();
    }

    function clearAll() {
      cState.items = [];
      cState.globalScale = 1;
      renderDock();
      if (modalEl && !modalEl.hidden) closeModal();
    }

    const boundsCache = new Map();
    function getBounds(img) {
      if (img.dataset.fallbackStage !== "cutout" || !img.naturalHeight) return null;
      if (boundsCache.has(img.currentSrc)) return boundsCache.get(img.currentSrc);
      const canvas = document.createElement("canvas");
      const ratio = Math.min(1, 512 / Math.max(img.naturalWidth, img.naturalHeight));
      canvas.width = Math.max(1, Math.round(img.naturalWidth * ratio));
      canvas.height = Math.max(1, Math.round(img.naturalHeight * ratio));
      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const bounds = visibleBounds(data, canvas.width, canvas.height);
      boundsCache.set(img.currentSrc, bounds);
      return bounds;
    }

    function fitFigures() {
      if (!cState.equalHeight || modalEl.hidden) return;
      const images = [...stageEl.querySelectorAll(".compare-slot-img")];
      if (images.some(img => !img.complete) || images.length < 2) return;
      let bounds;
      try { bounds = images.map(getBounds); } catch { bounds = []; }
      if (bounds.length !== images.length || bounds.some(b => !b)) {
        cState.equalHeight = false;
        renderStage();
        deps.showToast("无法读取透明轮廓，已恢复普通对比");
        return;
      }
      const target = Math.min(...images.map((img, i) => {
        const view = img.parentElement;
        const b = bounds[i];
        return Math.min(view.clientHeight - 48, (view.clientWidth - 24) * b.h * img.naturalHeight / (b.w * img.naturalWidth));
      }));
      if (target <= 0) return;
      images.forEach((img, i) => {
        const b = bounds[i];
        const anchor = cState.align === "bottom" ? 1 : cState.align === "top" ? 0 : 0.5;
        const x = b.x * 100;
        const y = (b.y + b.h * anchor) * 100;
        Object.assign(img.style, {
          position: "absolute", left: "50%",
          top: anchor === 1 ? "calc(100% - 24px)" : anchor === 0 ? "24px" : "50%",
          maxWidth: "none", maxHeight: "none",
          height: target / b.h + "px", width: "auto",
          translate: `-${x}% -${y}%`, transformOrigin: `${x}% ${y}%`
        });
      });
    }

    const resize = typeof ResizeObserver === "function" ? new ResizeObserver(fitFigures) : null;

    function resetTransforms() {
      cState.globalScale = 1;
      for (const it of cState.items) {
        it.scale = 1;
        it.tx = 0;
        it.ty = 0;
      }
      if (globalScaleRange) globalScaleRange.value = "100";
      if (globalScaleLabel) globalScaleLabel.textContent = "100%";
      updateAllSlotTransforms();
    }

    function updateAllSlotTransforms() {
      if (!stageEl) return;
      const slots = stageEl.querySelectorAll(".compare-slot");
      slots.forEach((slotEl, idx) => {
        const it = cState.items[idx];
        if (!it) return;
        slotEl.classList.toggle("is-zoomed", it.scale > 1);
        const img = slotEl.querySelector(".compare-slot-img");
        const scaleEl = slotEl.querySelector(".compare-slot-scale");
        if (img) {
          img.style.transform = `translate3d(${it.tx.toFixed(1)}px, ${it.ty.toFixed(1)}px, 0) scale(${it.scale.toFixed(3)})`;
        }
        if (scaleEl) scaleEl.textContent = `${Math.round(it.scale * 100)}%`;
      });
    }

    function applyZoomToTarget(slotIdx, nextScale) {
      const clamped = Math.min(MAX_SCALE, Math.max(MIN_SCALE, nextScale));
      if (cState.syncTransform) {
        cState.globalScale = clamped;
        for (const it of cState.items) it.scale = clamped;
        if (globalScaleRange) globalScaleRange.value = String(Math.round(clamped * 100));
        if (globalScaleLabel) globalScaleLabel.textContent = `${Math.round(clamped * 100)}%`;
      } else if (cState.items[slotIdx]) {
        cState.items[slotIdx].scale = clamped;
      }
      updateAllSlotTransforms();
    }

    function renderStage() {
      if (!stageEl) return;
      const scrollTop = stageEl.scrollTop;
      resize?.disconnect();
      stageEl.replaceChildren();
      const canFit = cState.items.every(it => it.useCutout);
      if (!canFit) cState.equalHeight = false;
      if (equalBtn) {
        equalBtn.disabled = !canFit;
        equalBtn.title = canFit ? "按去背图的可见轮廓等高对齐，含头饰与配件" : "请为所有对比作品切换到透明去背图";
        equalBtn.setAttribute("aria-pressed", String(cState.equalHeight));
        equalBtn.classList.toggle("is-active", cState.equalHeight);
      }
      stageEl.dataset.cols = String(cState.items.length);
      stageEl.dataset.bg = cState.bg;
      stageEl.dataset.align = cState.align;
      stageEl.classList.toggle("show-baseline", cState.showBaseline);

      if (syncToggleBtn) {
        syncToggleBtn.setAttribute("aria-pressed", String(cState.syncTransform));
        syncToggleBtn.classList.toggle("is-active", cState.syncTransform);
        syncToggleBtn.textContent = cState.syncTransform ? "同步缩放：开" : "独立缩放：开";
      }
      if (baselineToggleBtn) {
        baselineToggleBtn.setAttribute("aria-pressed", String(cState.showBaseline));
        baselineToggleBtn.classList.toggle("is-active", cState.showBaseline);
      }
      if (alignSelect) alignSelect.value = cState.align;
      if (bgSelect) bgSelect.value = cState.bg;
      if (globalScaleRange) globalScaleRange.value = String(Math.round(cState.globalScale * 100));
      if (globalScaleLabel) globalScaleLabel.textContent = `${Math.round(cState.globalScale * 100)}%`;

      cState.items.forEach((item, idx) => {
        const slot = document.createElement("div");
        slot.className = "compare-slot";

        const head = document.createElement("div");
        head.className = "compare-slot-head";

        const titleWrap = document.createElement("div");
        titleWrap.className = "compare-slot-meta";
        const title = document.createElement("strong");
        title.textContent = item.character ? `${item.character.name} · ${item.label}` : item.label;
        const sub = document.createElement("span");
        const parts = [
          item.artist,
          deps.artNames.get(item.artType) || "",
          item.formPath,
          item.width && item.height ? `${item.width}×${item.height}` : ""
        ].filter(Boolean);
        sub.textContent = parts.join(" · ");
        titleWrap.append(title, sub);

        const actions = document.createElement("div");
        actions.className = "compare-slot-actions";

        if (item.variant.cutoutFile) {
          const cutBtn = document.createElement("button");
          cutBtn.type = "button";
          cutBtn.className = "compare-mini-btn";
          cutBtn.textContent = item.useCutout ? "去背" : "原图";
          cutBtn.title = "切换去背透明图与原图";
          cutBtn.addEventListener("click", () => {
            item.useCutout = !item.useCutout;
            renderStage();
          });
          actions.appendChild(cutBtn);
        }

        const scaleBadge = document.createElement("span");
        scaleBadge.className = "compare-slot-scale";
        actions.appendChild(scaleBadge);

        if (idx > 0) {
          const leftBtn = document.createElement("button");
          leftBtn.type = "button";
          leftBtn.className = "compare-mini-btn";
          leftBtn.textContent = "←";
          leftBtn.title = "与左侧交换位置";
          leftBtn.setAttribute("aria-label", "向左交换位置");
          leftBtn.addEventListener("click", () => swap(idx, idx - 1));
          actions.appendChild(leftBtn);
        }
        if (idx < cState.items.length - 1) {
          const rightBtn = document.createElement("button");
          rightBtn.type = "button";
          rightBtn.className = "compare-mini-btn";
          rightBtn.textContent = "→";
          rightBtn.title = "与右侧交换位置";
          rightBtn.setAttribute("aria-label", "向右交换位置");
          rightBtn.addEventListener("click", () => swap(idx, idx + 1));
          actions.appendChild(rightBtn);
        }

        const rmBtn = document.createElement("button");
        rmBtn.type = "button";
        rmBtn.className = "compare-mini-btn";
        rmBtn.textContent = "×";
        rmBtn.title = "移出对比";
        rmBtn.setAttribute("aria-label", `移出 ${item.label}`);
        rmBtn.addEventListener("click", () => removeAt(idx));
        actions.appendChild(rmBtn);

        head.append(titleWrap, actions);

        const viewport = document.createElement("div");
        viewport.className = "compare-slot-viewport";

        const img = document.createElement("img");
        img.className = "compare-slot-img" + (item.useCutout ? " is-cutout" : "");
        img.alt = item.label;
        img.draggable = false;
        if (cState.equalHeight) {
          img.addEventListener("load", () => { if (img.isConnected) fitFigures(); }, { once: true });
          resize?.observe(viewport);
        }
        deps.applyImageFallback(img, item.variant, item.useCutout, false);
        viewport.appendChild(img);

        // Stacked slots need the wheel to reach the other artworks.
        viewport.addEventListener("wheel", (e) => {
          if (stageEl.scrollHeight > stageEl.clientHeight && !e.ctrlKey) return;
          e.preventDefault();
          const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
          applyZoomToTarget(idx, item.scale * factor);
        }, { passive: false });

        // Drag pan (synced or independent).
        let dragActive = false;
        let sx = 0, sy = 0;
        let baseCoords = [];
        viewport.addEventListener("pointerdown", (e) => {
          if (e.button !== 0) return;
          if (e.pointerType === "touch" && getComputedStyle(viewport).touchAction === "pan-y") return;
          dragActive = true;
          sx = e.clientX;
          sy = e.clientY;
          baseCoords = cState.items.map(it => ({ tx: it.tx, ty: it.ty }));
          viewport.setPointerCapture?.(e.pointerId);
          viewport.classList.add("is-dragging");
        });
        viewport.addEventListener("pointermove", (e) => {
          if (!dragActive) return;
          const dx = e.clientX - sx;
          const dy = e.clientY - sy;
          if (cState.syncTransform) {
            cState.items.forEach((it, i) => {
              it.tx = baseCoords[i].tx + dx;
              it.ty = baseCoords[i].ty + dy;
            });
          } else {
            item.tx = baseCoords[idx].tx + dx;
            item.ty = baseCoords[idx].ty + dy;
          }
          updateAllSlotTransforms();
        });
        const endDrag = () => {
          if (!dragActive) return;
          dragActive = false;
          viewport.classList.remove("is-dragging");
        };
        viewport.addEventListener("pointerup", endDrag);
        viewport.addEventListener("pointercancel", endDrag);

        slot.append(head, viewport);
        stageEl.appendChild(slot);
      });
      updateAllSlotTransforms();
      stageEl.scrollTop = scrollTop;
    }

    function openModal() {
      if (!modalEl || cState.items.length < 2) {
        deps.showToast("请先至少选择 2 张作品加入对比栏");
        return;
      }
      if (document.activeElement instanceof HTMLElement && document.activeElement !== document.body) {
        cState.triggerEl = document.activeElement;
      }
      modalEl.hidden = false;
      renderStage();
      deps.syncDialogState();
      closeBtn?.focus({ preventScroll: true });
    }

    function closeModal() {
      if (!modalEl || modalEl.hidden) return;
      modalEl.hidden = true;
      resize?.disconnect();
      deps.syncDialogState();
      const t = cState.triggerEl;
      cState.triggerEl = null;
      if (t?.isConnected) t.focus({ preventScroll: true });
    }

    function createAddButton(raw, labelText = "") {
      const entry = normalizeEntry(raw);
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = labelText ? "compare-add-text-btn" : "artwork-icon-btn compare-add-btn";
      btn.dataset.compareWork = entry ? entry.workId : "";
      const active = entry ? has(entry.workId) : false;
      btn.setAttribute("aria-pressed", String(active));
      btn.classList.toggle("is-active", active);
      btn.title = active ? "已在对比栏（点击移除）" : "加入立绘对比（最多 4 张）";
      if (labelText) {
        btn.dataset.compareLabel = labelText;
        btn.textContent = active ? "已在对比栏" : labelText;
      } else {
        btn.setAttribute("aria-label", `加入对比：${entry?.label || ""}`);
        btn.textContent = "比";
      }
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        toggle(raw);
      });
      return btn;
    }

    dockOpenBtn?.addEventListener("click", openModal);
    dockClearBtn?.addEventListener("click", clearAll);
    closeBtn?.addEventListener("click", closeModal);
    modalEl?.addEventListener("click", (e) => {
      if (e.target === modalEl) closeModal();
    });
    equalBtn?.addEventListener("click", () => {
      cState.equalHeight = !cState.equalHeight;
      if (cState.equalHeight) {
        cState.syncTransform = true;
        resetTransforms();
      }
      renderStage();
    });
    syncToggleBtn?.addEventListener("click", () => {
      cState.syncTransform = !cState.syncTransform;
      renderStage();
    });
    baselineToggleBtn?.addEventListener("click", () => {
      cState.showBaseline = !cState.showBaseline;
      renderStage();
    });
    alignSelect?.addEventListener("change", () => {
      cState.align = alignSelect.value;
      renderStage();
    });
    bgSelect?.addEventListener("change", () => {
      cState.bg = bgSelect.value;
      renderStage();
    });
    globalScaleRange?.addEventListener("input", () => {
      const next = Number(globalScaleRange.value) / 100;
      cState.globalScale = next;
      for (const it of cState.items) it.scale = next;
      if (globalScaleLabel) globalScaleLabel.textContent = `${Math.round(next * 100)}%`;
      updateAllSlotTransforms();
    });
    resetViewBtn?.addEventListener("click", resetTransforms);
    clearAllBtn?.addEventListener("click", clearAll);

    return {
      state: cState,
      toggle,
      has,
      openModal,
      closeModal,
      clearAll,
      createAddButton,
      syncAllButtons,
      isOpen: () => Boolean(modalEl && !modalEl.hidden)
    };
  }

  window.AtlasCompare = {
    visibleBounds,
    createCompareController,
    createAddButton: null // bound on runtime instance
  };
})();
