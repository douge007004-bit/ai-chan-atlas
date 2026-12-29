(function () {
  "use strict";

  const BG_MODES = [
    { key: "float", label: "透明" },
    { key: "checker", label: "棋盘格" },
    { key: "white", label: "纯白" },
    { key: "black", label: "纯黑" },
    { key: "custom", label: "自定义" }
  ];

  const MIN_SCALE = 0.5;
  const MAX_SCALE = 6;
  const CUSTOM_BG_KEY = "ai_girls_atlas_lb_custom_bg";

  function createProLightbox(deps) {
    const {
      lightbox,
      mediaEl,
      imgEl,
      zoomBtn,
      actualSizeBtn,
      fullscreenBtn,
      cutoutSwitchBtn,
      bgToggleEl,
      customColorInput,
      zoomBadgeEl,
      thumbRailEl,
      metaBarEl,
      onStep,
      onJump,
      onClose,
      onSourceModeChange,
      applyImageFallback,
      encodeRelativeAsset
    } = deps;

    const pState = {
      scale: 1,
      tx: 0,
      ty: 0,
      bgMode: "float",
      customColor: "#1e293b",
      dragging: false,
      dragStartX: 0,
      dragStartY: 0,
      dragBaseTx: 0,
      dragBaseTy: 0,
      pinchDist: 0,
      pinchScale: 1,
      touchSwipeX: 0,
      touchSwipeY: 0,
      touchSwipeActive: false,
      lastTapTime: 0,
      preloadCache: new Set(),
      items: [],
      currentIndex: 0
    };

    try {
      const savedColor = localStorage.getItem(CUSTOM_BG_KEY);
      if (/^#[0-9a-f]{6}$/i.test(savedColor || "")) pState.customColor = savedColor;
    } catch {}

    function clampScale(val) {
      return Math.min(MAX_SCALE, Math.max(MIN_SCALE, val));
    }

    function applyTransform() {
      const isZoomed = Math.abs(pState.scale - 1) > 0.015 || Math.abs(pState.tx) > 1 || Math.abs(pState.ty) > 1;
      imgEl.style.transform = isZoomed
        ? `translate3d(${pState.tx.toFixed(1)}px, ${pState.ty.toFixed(1)}px, 0) scale(${pState.scale.toFixed(3)})`
        : "";
      mediaEl.classList.toggle("is-transformed", isZoomed);
      mediaEl.classList.toggle("is-panning", pState.dragging);
      if (zoomBadgeEl) {
        zoomBadgeEl.textContent = `${Math.round(pState.scale * 100)}%`;
      }
      if (zoomBtn) {
        zoomBtn.textContent = pState.scale > 1.05 ? "复位缩放" : "放大 200%";
        zoomBtn.setAttribute("aria-pressed", String(pState.scale > 1.05));
      }
    }

    function resetTransform() {
      pState.scale = 1;
      pState.tx = 0;
      pState.ty = 0;
      applyTransform();
    }

    function zoomTo(targetScale, originX, originY) {
      const next = clampScale(targetScale);
      if (Math.abs(next - 1) < 0.03) {
        resetTransform();
        return;
      }
      if (Number.isFinite(originX) && Number.isFinite(originY)) {
        const rect = mediaEl.getBoundingClientRect();
        const cx = originX - (rect.left + rect.width / 2);
        const cy = originY - (rect.top + rect.height / 2);
        const ratio = next / pState.scale;
        pState.tx = cx - (cx - pState.tx) * ratio;
        pState.ty = cy - (cy - pState.ty) * ratio;
      }
      pState.scale = next;
      applyTransform();
    }

    function zoomToActualPixels() {
      if (!imgEl.naturalWidth || !imgEl.clientWidth) return;
      const actualScale = imgEl.naturalWidth / imgEl.clientWidth;
      if (actualScale <= 1.02) {
        resetTransform();
      } else {
        pState.scale = clampScale(actualScale);
        pState.tx = 0;
        pState.ty = 0;
        applyTransform();
      }
    }

    function applyBackgroundMode(mode) {
      pState.bgMode = BG_MODES.some(b => b.key === mode) ? mode : "float";
      mediaEl.dataset.lbbg = pState.bgMode;
      mediaEl.classList.toggle("is-checker", pState.bgMode === "checker");
      if (pState.bgMode === "custom") {
        mediaEl.style.setProperty("--lb-custom-bg", pState.customColor);
      } else {
        mediaEl.style.removeProperty("--lb-custom-bg");
      }
      if (bgToggleEl) {
        bgToggleEl.querySelectorAll("[data-lbbg]").forEach(btn => {
          const active = btn.dataset.lbbg === pState.bgMode;
          btn.classList.toggle("is-active", active);
          btn.setAttribute("aria-selected", String(active));
        });
      }
      if (customColorInput) {
        customColorInput.value = pState.customColor;
      }
    }

    function toggleFullscreen() {
      if (!document.fullscreenEnabled && !document.webkitFullscreenEnabled) return;
      if (!document.fullscreenElement) {
        lightbox.requestFullscreen?.().catch(() => {});
      } else {
        document.exitFullscreen?.().catch(() => {});
      }
    }

    function syncFullscreenButton() {
      if (!fullscreenBtn) return;
      const canFs = Boolean(document.fullscreenEnabled || document.webkitFullscreenEnabled);
      fullscreenBtn.hidden = !canFs;
      const active = document.fullscreenElement === lightbox;
      fullscreenBtn.setAttribute("aria-pressed", String(active));
      fullscreenBtn.textContent = active ? "退出全屏" : "全屏";
    }

    function preloadAdjacent(items, idx) {
      if (!Array.isArray(items) || items.length <= 1) return;
      const targets = [idx - 1, idx + 1].filter(i => i >= 0 && i < items.length);
      for (const t of targets) {
        const entry = items[t];
        const raw = (entry.useCutout && entry.variant?.cutoutFile) || entry.variant?.file || entry.src;
        if (!raw || pState.preloadCache.has(raw) || !/^assets(?:_webp)?\//.test(raw)) continue;
        pState.preloadCache.add(raw);
        const pre = new Image();
        pre.referrerPolicy = "no-referrer";
        pre.src = encodeRelativeAsset(deps.resolvePreferredHdSrc(raw));
      }
    }

    function renderThumbRail(items, currentIndex) {
      if (!thumbRailEl) return;
      if (!Array.isArray(items) || items.length <= 1) {
        thumbRailEl.hidden = true;
        thumbRailEl.replaceChildren();
        return;
      }
      thumbRailEl.hidden = false;
      const sig = `${items.length}:${items[0]?.workId || items[0]?.src || ""}:${items.at(-1)?.workId || items.at(-1)?.src || ""}`;
      if (thumbRailEl.dataset.railSig !== sig) {
        thumbRailEl.dataset.railSig = sig;
        thumbRailEl.replaceChildren();
        const frag = document.createDocumentFragment();
        items.forEach((entry, idx) => {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "lb-thumb-btn";
          btn.dataset.index = String(idx);
          btn.setAttribute("aria-label", `查看第 ${idx + 1} 张`);
          const thumb = document.createElement("img");
          thumb.alt = "";
          thumb.loading = "lazy";
          thumb.decoding = "async";
          const srcObj = entry.variant || { file: entry.src, thumbFile: entry.thumbFile };
          applyImageFallback(thumb, srcObj, Boolean(entry.useCutout), true);
          btn.appendChild(thumb);
          btn.addEventListener("click", () => onJump(idx));
          frag.appendChild(btn);
        });
        thumbRailEl.appendChild(frag);
      }

      for (const btn of thumbRailEl.children) {
        const active = Number(btn.dataset.index) === currentIndex;
        btn.classList.toggle("is-active", active);
        btn.setAttribute("aria-current", active ? "true" : "false");
        if (active) {
          requestAnimationFrame(() => btn.scrollIntoView({ inline: "center", block: "nearest", behavior: "smooth" }));
        }
      }
    }

    function renderMetaInfo(item) {
      if (!metaBarEl) return;
      metaBarEl.replaceChildren();
      const chips = [];
      const w = imgEl.naturalWidth || item.width || item.variant?.width || 0;
      const h = imgEl.naturalHeight || item.height || item.variant?.height || 0;
      if (w > 0 && h > 0) chips.push(`${w} × ${h} px`);
      const posted = item.publishedAt || item.variant?.publishedAt;
      if (posted) chips.push("发布 " + posted);
      if (item.artType && deps.artNames?.has(item.artType)) chips.push(deps.artNames.get(item.artType));
      const tags = item.tags || item.variant?.tags;
      if (tags) {
        for (const dim of ["source", "form", "composition", "outfit", "festival", "background"]) {
          for (const val of tags[dim] || []) chips.push(val);
        }
      }
      if (item.license || item.variant?.licenseNote) {
        chips.unshift(`许可：${item.license || item.variant.licenseNote}`);
      }
      for (const text of [...new Set(chips)].slice(0, 8)) {
        const span = document.createElement("span");
        span.className = "lb-meta-chip";
        span.textContent = text;
        metaBarEl.appendChild(span);
      }
      metaBarEl.hidden = !metaBarEl.childElementCount;
    }

    function onItemRendered(items, currentIndex, item) {
      pState.items = items;
      pState.currentIndex = currentIndex;
      resetTransform();

      if (cutoutSwitchBtn) {
        const hasCutout = Boolean(item?.variant?.cutoutFile);
        cutoutSwitchBtn.hidden = !hasCutout;
        if (hasCutout) {
          cutoutSwitchBtn.textContent = item.useCutout ? "切至原图" : "切至透明去背";
          cutoutSwitchBtn.setAttribute("aria-pressed", String(Boolean(item.useCutout)));
        }
      }

      if (bgToggleEl) bgToggleEl.hidden = false;
      applyBackgroundMode(pState.bgMode);
      renderThumbRail(items, currentIndex);
      renderMetaInfo(item);
      preloadAdjacent(items, currentIndex);
    }

    // Bind interactive controls & gestures.
    if (bgToggleEl) {
      bgToggleEl.querySelectorAll("[data-lbbg]").forEach(btn => {
        btn.addEventListener("click", () => applyBackgroundMode(btn.dataset.lbbg));
      });
    }
    if (customColorInput) {
      customColorInput.value = pState.customColor;
      customColorInput.addEventListener("input", () => {
        pState.customColor = customColorInput.value;
        try { localStorage.setItem(CUSTOM_BG_KEY, pState.customColor); } catch {}
        applyBackgroundMode("custom");
      });
    }
    zoomBtn?.addEventListener("click", () => {
      if (pState.scale > 1.05) resetTransform();
      else zoomTo(2);
    });
    actualSizeBtn?.addEventListener("click", zoomToActualPixels);
    fullscreenBtn?.addEventListener("click", toggleFullscreen);
    cutoutSwitchBtn?.addEventListener("click", () => onSourceModeChange?.());
    document.addEventListener("fullscreenchange", syncFullscreenButton);
    syncFullscreenButton();

    imgEl.addEventListener("load", () => {
      const item = pState.items[pState.currentIndex];
      if (item) renderMetaInfo(item);
    });

    // Mouse wheel zoom around pointer.
    mediaEl.addEventListener("wheel", (e) => {
      if (lightbox.hidden) return;
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.18 : 1 / 1.18;
      zoomTo(pState.scale * factor, e.clientX, e.clientY);
    }, { passive: false });

    // Double click to toggle 2x / reset.
    mediaEl.addEventListener("dblclick", (e) => {
      if (lightbox.hidden) return;
      if (pState.scale > 1.05) resetTransform();
      else zoomTo(2, e.clientX, e.clientY);
    });

    // Pointer drag pan when zoomed.
    mediaEl.addEventListener("mousedown", (e) => {
      if (e.button !== 0 || pState.scale <= 1.02) return;
      e.preventDefault();
      pState.dragging = true;
      pState.dragStartX = e.clientX;
      pState.dragStartY = e.clientY;
      pState.dragBaseTx = pState.tx;
      pState.dragBaseTy = pState.ty;
      applyTransform();
    });
    window.addEventListener("mousemove", (e) => {
      if (!pState.dragging) return;
      pState.tx = pState.dragBaseTx + (e.clientX - pState.dragStartX);
      pState.ty = pState.dragBaseTy + (e.clientY - pState.dragStartY);
      applyTransform();
    });
    window.addEventListener("mouseup", () => {
      if (!pState.dragging) return;
      pState.dragging = false;
      applyTransform();
    });

    // Touch pinch-to-zoom, zoomed pan, double-tap, and unzoomed horizontal swipe.
    const dist = (t1, t2) => Math.hypot(t1.clientX - t2.clientX, t1.clientY - t2.clientY);
    mediaEl.addEventListener("touchstart", (e) => {
      if (e.touches.length === 2) {
        pState.touchSwipeActive = false;
        pState.dragging = false;
        pState.pinchDist = dist(e.touches[0], e.touches[1]);
        pState.pinchScale = pState.scale;
      } else if (e.touches.length === 1) {
        const now = Date.now();
        if (now - pState.lastTapTime < 280) {
          pState.lastTapTime = 0;
          if (pState.scale > 1.05) resetTransform();
          else zoomTo(2, e.touches[0].clientX, e.touches[0].clientY);
          return;
        }
        pState.lastTapTime = now;
        if (pState.scale > 1.05) {
          pState.dragging = true;
          pState.dragStartX = e.touches[0].clientX;
          pState.dragStartY = e.touches[0].clientY;
          pState.dragBaseTx = pState.tx;
          pState.dragBaseTy = pState.ty;
        } else {
          pState.touchSwipeActive = true;
          pState.touchSwipeX = e.touches[0].clientX;
          pState.touchSwipeY = e.touches[0].clientY;
        }
      }
    }, { passive: true });

    mediaEl.addEventListener("touchmove", (e) => {
      if (e.touches.length === 2 && pState.pinchDist > 0) {
        e.preventDefault();
        const nextDist = dist(e.touches[0], e.touches[1]);
        const cx = (e.touches[0].clientX + e.touches[1].clientX) / 2;
        const cy = (e.touches[0].clientY + e.touches[1].clientY) / 2;
        zoomTo(pState.pinchScale * (nextDist / pState.pinchDist), cx, cy);
      } else if (e.touches.length === 1 && pState.dragging) {
        e.preventDefault();
        pState.tx = pState.dragBaseTx + (e.touches[0].clientX - pState.dragStartX);
        pState.ty = pState.dragBaseTy + (e.touches[0].clientY - pState.dragStartY);
        applyTransform();
      }
    }, { passive: false });

    mediaEl.addEventListener("touchend", (e) => {
      if (e.touches.length < 2) pState.pinchDist = 0;
      if (pState.dragging && e.touches.length === 0) {
        pState.dragging = false;
        applyTransform();
      }
      if (pState.touchSwipeActive && e.changedTouches.length === 1 && e.touches.length === 0) {
        pState.touchSwipeActive = false;
        const dx = e.changedTouches[0].clientX - pState.touchSwipeX;
        const dy = e.changedTouches[0].clientY - pState.touchSwipeY;
        if (pState.items.length > 1 && Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy)) {
          onStep(dx < 0 ? 1 : -1);
        }
      }
    }, { passive: true });

    // Keyboard shortcuts when lightbox is open (+, -, 0, 1, f).
    window.addEventListener("keydown", (e) => {
      if (lightbox.hidden || e.altKey || e.ctrlKey || e.metaKey || e.isComposing) return;
      if (e.target instanceof Element && e.target.matches("input, textarea, select")) return;
      if (e.key === "+" || e.key === "=") {
        e.preventDefault();
        zoomTo(pState.scale * 1.25);
      } else if (e.key === "-" || e.key === "_") {
        e.preventDefault();
        zoomTo(pState.scale / 1.25);
      } else if (e.key === "0") {
        e.preventDefault();
        resetTransform();
      } else if (e.key === "1") {
        e.preventDefault();
        zoomToActualPixels();
      } else if (e.key === "f" || e.key === "F") {
        e.preventDefault();
        toggleFullscreen();
      }
    });

    // Click backdrop closes only when unzoomed and not dragging.
    lightbox.addEventListener("click", (e) => {
      if (e.target === lightbox || (e.target === mediaEl && pState.scale <= 1.02)) {
        onClose();
      }
    });

    function cleanup() {
      resetTransform();
      pState.items = [];
      pState.currentIndex = 0;
      pState.dragging = false;
      pState.touchSwipeActive = false;
      if (thumbRailEl) {
        thumbRailEl.replaceChildren();
        thumbRailEl.hidden = true;
      }
      if (metaBarEl) metaBarEl.replaceChildren();
      if (pState.preloadCache.size > 40) {
        pState.preloadCache.clear();
      }
    }

    return {
      onItemRendered,
      resetTransform,
      cleanup,
      zoomTo,
      zoomToActualPixels,
      toggleFullscreen,
      applyBackgroundMode,
      getScale: () => pState.scale
    };
  }

  window.AtlasLightboxPro = {
    createProLightbox
  };
})();
