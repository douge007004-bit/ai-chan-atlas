(function () {
  "use strict";

  const STORAGE = "ai_girls_atlas_library_v1";
  const FORMAT = "ai-girls-atlas-favorites";
  const MAX_RECENT = 60;
  const MAX_FOLDERS = 80;

  function remember(recent, id) {
    return [id, ...recent.filter(key => key !== id)].slice(0, MAX_RECENT);
  }

  // Only exact artwork links identify a set. Artist homepages and mirrors often
  // appear on hundreds of unrelated works.
  function relatedWorks(work, catalog) {
    const matches = [];
    for (const other of catalog) {
      if (other.workId === work.workId || !other.isBundled) continue;
      const shared = other.characters.filter(c => work.characterIds.includes(c.id));
      const character = shared.length > 0;
      const form = character && work.variant.formNodeId && work.variant.formNodeId === other.variant.formNodeId;
      const artist = work.artist && !/待补|不详|未知|待核实/.test(work.artist) && work.artist === other.artist;
      const series = work.sourceUrl === other.sourceUrl &&
        /\/(?:artworks|opus|read\/cv|dynamic)\/?\d+|t\.bilibili\.com\/\d+/.test(work.sourceUrl || "");
      const changedOutfit = character && work.tags.outfit?.length &&
        other.tags.outfit?.some(t => !work.tags.outfit.includes(t));
      const common = dim => (work.tags[dim] || []).filter(t => other.tags[dim]?.includes(t));
      const festival = common("festival")[0];
      const outfit = common("outfit")[0];
      const style = common("style").find(t => t !== "正比");
      const theme = festival || outfit || style;
      if (!character && !artist && !theme && !series) continue;
      const reasons = [];
      if (series) reasons.push("同帖组图");
      if (form) reasons.push("同一形态");
      else if (character) reasons.push(shared[0].name);
      if (festival) reasons.push(festival);
      if (outfit && !festival) reasons.push(outfit);
      if (style) reasons.push(style);
      if (artist) reasons.push(work.artist);
      const score = (series ? 14 : 0) + (form ? 8 : 0) + (character ? 6 : 0) +
        (festival ? 9 : 0) + (style ? 4 : 0) + (outfit ? 3 : 0) + (artist ? 2 : 0);
      matches.push({ other, character, artist, form, changedOutfit, series, theme, reasons, score });
    }
    return matches.sort((a, b) => b.score - a.score || a.other.workId.localeCompare(b.other.workId));
  }

  function cleanIds(ids, known) {
    if (!Array.isArray(ids)) throw new Error("缺少收藏列表");
    return [...new Set(ids.filter(id => typeof id === "string" && known.has(id)))];
  }

  // Build the merged collection before committing anything to storage.
  function mergeBackup(data, knownWorks, knownCharacters, folders) {
    if (data?.format !== FORMAT || data.version !== 1 || !Array.isArray(data.folders) ||
        data.folders.length > MAX_FOLDERS) throw new Error("请选择 AI 娘图谱导出的收藏文件");
    const saved = new Set(cleanIds(data.works, knownWorks));
    const characters = cleanIds(data.characters, knownCharacters);
    const merged = new Map(folders);
    for (const row of data.folders) {
      const name = typeof row?.name === "string" ? row.name.trim() : "";
      if (!name || name.length > 32) throw new Error("收藏夹名称无效");
      const ids = cleanIds(row.works, knownWorks);
      ids.forEach(id => saved.add(id));
      merged.set(name, [...new Set([...(merged.get(name) || []), ...ids])]);
    }
    if (merged.size > MAX_FOLDERS) throw new Error("合并后超过 80 个收藏夹");
    return { saved, characters, folders: merged };
  }

  function createLibrary(deps) {
    const { gallery, applyImageFallback } = deps;
    const catalog = gallery.state.catalog;
    const works = new Map(catalog.map(entry => [entry.workId, entry]));
    const saved = gallery.state.savedWorks;
    const byId = id => document.getElementById(id);
    const dialog = byId("workLibrary");
    const title = byId("libraryTitle");
    const content = byId("libraryContent");
    const status = byId("libraryStatus");
    const collect = byId("lbCollect");
    const tools = byId("lbWorkTools");
    const back = byId("lbReturn");
    const stack = [];
    let current = null;
    let folders = new Map();
    let recent = [];
    let paused = false;
    let storageWarning = false;

    function loadLibrary() {
      try {
        const cache = JSON.parse(localStorage.getItem(STORAGE) || "{}");
        paused = cache.paused === true;
        recent = cleanIds(cache.recent || [], works).slice(0, MAX_RECENT);
        const next = new Map();
        for (const row of cache.folders || []) {
          if (typeof row?.name === "string" && row.name.trim() && row.name.length <= 32 && Array.isArray(row.works)) {
            next.set(row.name, cleanIds(row.works, works).filter(id => saved.has(id)));
          }
        }
        folders = next;
      } catch { storageWarning = true; }
    }
    loadLibrary();

    // Reading in a second tab must not undo a pause, a cleared history, or
    // edits to a folder in the first tab. Storage events never write back.
    window.addEventListener("storage", event => {
      if (event.key !== STORAGE && event.key !== gallery.savedKey && event.key !== null) return;
      if (event.key !== STORAGE) gallery.reloadSavedWorks();
      loadLibrary();
      refreshCollect();
      if (!dialog.open || dialog.querySelector("input:focus")) return;
      if (dialog.dataset.mode === "collect") showCollect();
      if (dialog.dataset.mode === "library") {
        const { view, folder } = dialog.dataset;
        if (folder && !folders.has(folder)) showLibrary();
        else showLibrary(view, folder);
      }
    });

    function folderRows() {
      return Array.from(folders, ([name, works]) => ({ name, works }));
    }

    function persist() {
      try {
        localStorage.setItem(STORAGE, JSON.stringify({ folders: folderRows(), recent, paused }));
      } catch { storageWarning = true; }
      if (storageWarning) status.textContent = "浏览器存储不可用，修改可能仅在本页有效，请导出收藏备份。";
    }

    function element(tag, className, label) {
      const node = document.createElement(tag);
      if (className) node.className = className;
      if (label) node.textContent = label;
      return node;
    }

    function button(label, action, active) {
      const el = element("button", "", label);
      el.type = "button";
      if (active !== undefined) el.setAttribute("aria-pressed", String(active));
      el.addEventListener("click", action);
      return el;
    }

    function show(mode, label, hint) {
      title.textContent = label;
      content.replaceChildren();
      dialog.dataset.mode = mode;
      status.textContent = storageWarning ? "浏览器存储不可用，修改可能仅在本页有效，请导出收藏备份。" : hint;
      if (!dialog.open) {
        deps.pause();
        dialog.showModal();
      } else if (!dialog.contains(document.activeElement)) {
        byId("libraryClose").focus({ preventScroll: true });
      }
    }

    function confirmUnsave(id) {
      const inFolders = [...folders.values()].some(ids => ids.includes(id));
      return !inFolders || confirm("取消收藏会同时从所有收藏夹移除这张作品，继续吗？");
    }

    function removeFromFolders(id) {
      for (const [name, ids] of folders) {
        if (ids.includes(id)) folders.set(name, ids.filter(key => key !== id));
      }
      persist();
    }

    function thumb(work) {
      const img = element("img");
      img.alt = "";
      img.loading = "lazy";
      applyImageFallback(img, work.variant, Boolean(work.cutoutFile), true);
      return img;
    }

    function grid(list, reasons, emptyText) {
      if (!list.length) return element("p", "library-empty", emptyText);
      const result = element("div", "library-grid");
      for (const [index, work] of list.entries()) {
        const tile = button("", () => {
          dialog.close();
          if (current) {
            stack.push(deps.getReader());
            if (stack.length > 12) stack.shift();
          }
          gallery.openItemInLightbox(list, index);
        });
        tile.className = "library-tile";
        tile.append(thumb(work), element("strong", "", work.label),
          element("small", "", reasons?.get(work.workId) || work.characters.map(c => c.name).join(" / ")));
        tile.title = work.characters.map(c => c.name).join(" / ") + " · " + work.label;
        result.append(tile);
      }
      return result;
    }

    function showRelated() {
      if (!current) return;
      const matches = relatedWorks(current, catalog);
      show("related", "相关作品", "根据当前作品的角色、形态、画师和主题匹配。点开后可返回上组。");
      const nav = element("nav", "library-actions");
      nav.setAttribute("aria-label", "关联方式");
      const body = element("div", "library-body");
      const categories = [
        ["精选", matches.slice(0, 12)],
        ["同角色", matches.filter(m => m.character)],
        ["同帖组图", matches.filter(m => m.series)],
        ["同画师", matches.filter(m => m.artist)],
        ["同主题", matches.filter(m => m.theme && !m.character)],
        ["其他服装", matches.filter(m => m.changedOutfit)],
        ["同形态 · 不同画师", matches.filter(m => m.form && !m.artist && m.other.artist && current.artist)]
      ];
      if (current.characters.length > 1) {
        for (const c of current.characters) {
          categories.push([c.name, matches.filter(m => m.other.characterIds.includes(c.id))]);
        }
      }
      for (const [label, rows] of categories) {
        if (!rows.length) continue;
        const tab = button(label + " " + rows.length, () => {
          for (const child of nav.children) child.setAttribute("aria-pressed", String(child === tab));
          const reasons = new Map(rows.map(m => [m.other.workId, m.reasons.slice(0, 2).join(" · ")]));
          body.replaceChildren(grid(rows.map(m => m.other), reasons));
          body.scrollTop = 0;
        });
        nav.append(tab);
      }
      content.append(nav, body);
      if (matches.length) nav.firstChild.click();
      else body.append(element("p", "library-empty", "还没有相同角色、画师或主题的其他作品。"));
    }

    function folderForm(onSave, oldName) {
      const form = element("form", "library-form");
      const input = element("input");
      input.placeholder = oldName ? "新名称" : "新收藏夹名称";
      input.setAttribute("aria-label", input.placeholder);
      input.required = true;
      input.maxLength = 32;
      input.value = oldName || "";
      const submit = element("button", "", oldName ? "保存名称" : "新建收藏夹");
      form.append(input, submit);
      input.addEventListener("input", () => input.setCustomValidity(""));
      form.addEventListener("submit", e => {
        e.preventDefault();
        const name = input.value.trim();
        if (!name || (name !== oldName && folders.has(name)) || (!oldName && folders.size >= MAX_FOLDERS)) {
          input.setCustomValidity(!name ? "请填写名称" : folders.has(name) ? "已有同名收藏夹" : "最多可建 80 个收藏夹");
          input.reportValidity();
          return;
        }
        folders.set(name, folders.get(oldName) || []);
        if (oldName && oldName !== name) folders.delete(oldName);
        onSave(name);
        persist();
      });
      return form;
    }

    function showCollect() {
      if (!current) return;
      const id = current.workId;
      show("collect", "收藏到…", "可加入多个收藏夹。移出收藏夹后，作品仍在全部收藏中。");
      const info = element("div", "library-current");
      info.append(thumb(current), element("strong", "", current.label));
      const list = element("div", "library-body library-folders");
      const save = button(saved.has(id) ? "✓ 已收藏 · 取消收藏" : "加入全部收藏", () => {
        if (gallery.toggleSaveWork(id) === null) return;
        refreshCollect();
        showCollect();
      }, saved.has(id));
      function toggleFolder(name) {
        const ids = folders.get(name);
        folders.set(name, ids.includes(id) ? ids.filter(key => key !== id) : [id, ...ids]);
        if (!saved.has(id)) gallery.toggleSaveWork(id);
        persist();
        refreshCollect();
        showCollect();
        const target = content.querySelector(".library-folders")?.children[[...folders.keys()].indexOf(name)];
        target?.focus();
      }
      for (const [name, ids] of folders) {
        const active = ids.includes(id);
        list.append(button((active ? "✓ " : "＋ ") + name + " · " + ids.length, () => toggleFolder(name), active));
      }
      content.append(info, save, folderForm(toggleFolder), list);
    }

    function exportBackup() {
      const payload = { format: FORMAT, version: 1, works: [...saved], characters: [...deps.favorites], folders: folderRows() };
      const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" }));
      const link = element("a");
      link.href = url;
      link.download = "AI娘图谱收藏-" + new Date().toISOString().slice(0, 10) + ".json";
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    }

    async function importBackup(file) {
      if (!file) return;
      try {
        if (file.size > 2 * 1024 * 1024) throw new Error("收藏文件过大，请选择 2 MB 以内的 JSON 文件");
        const data = JSON.parse(await file.text());
        const result = mergeBackup(data, works, deps.characters, folders);
        const count = saved.size;
        folders = result.folders;
        for (const id of result.saved) saved.add(id);
        for (const id of result.characters) {
          if (!deps.favorites.has(id)) deps.toggleFavorite(deps.characters.get(id));
        }
        if (!gallery.syncSavedWorks()) storageWarning = true;
        persist();
        showLibrary();
        if (!storageWarning) status.textContent = "已合并同名收藏夹，新增 " + (saved.size - count) +
          " 张作品。已跳过重复和未收录的条目。";
      } catch (err) {
        status.textContent = err instanceof SyntaxError ? "文件格式有误，请选择导出的 JSON 收藏文件。" : err.message;
      }
    }

    function showLibrary(mode = "saved", folder = "") {
      show("library", "我的图库", "收藏和浏览记录仅保存在本浏览器。备份含单图、收藏夹和收藏角色，不含浏览记录。导入时合并同名夹。");
      dialog.dataset.view = mode;
      dialog.dataset.folder = folder;
      const nav = element("nav", "library-actions");
      nav.setAttribute("aria-label", "图库分类");
      nav.append(
        button("全部收藏 " + saved.size, () => showLibrary(), mode === "saved"),
        button("最近浏览 " + recent.length, () => showLibrary("recent"), mode === "recent")
      );
      for (const [name, ids] of folders) {
        const tab = button(name + " " + ids.length, () => showLibrary("folder", name), folder === name);
        nav.append(tab);
      }
      const bar = element("div", "library-actions");
      if (mode === "recent") {
        bar.append(button(paused ? "继续记录" : "暂停记录", () => {
          paused = !paused;
          persist();
          showLibrary("recent");
        }), button("清空记录", () => {
          if (!recent.length || !confirm("清空本浏览器的最近浏览记录？收藏会保留。")) return;
          recent = [];
          persist();
          showLibrary("recent");
        }), element("small", "", paused ? "记录已暂停" : "仅记录最近 60 张立绘"));
      } else if (folder) {
        bar.append(button("重命名", () => {
          bar.replaceChildren(folderForm(name => showLibrary("folder", name), folder),
            button("取消", () => showLibrary(mode, folder)));
          bar.querySelector("input").select();
        }), button("删除收藏夹", () => {
          if (!confirm("删除「" + folder + "」？夹内作品仍保留在全部收藏中。")) return;
          folders.delete(folder);
          persist();
          showLibrary();
        }));
      } else {
        const file = element("input");
        file.type = "file";
        file.accept = ".json,application/json";
        file.hidden = true;
        file.addEventListener("change", () => {
          importBackup(file.files[0]);
          file.value = "";
        });
        bar.append(folderForm(name => showLibrary("folder", name)),
          button("导入收藏", () => file.click()), button("导出收藏", exportBackup), file);
      }
      const ids = mode === "recent" ? recent : folder ? folders.get(folder) : [...saved].reverse();
      const body = element("div", "library-body");
      body.append(grid(ids.map(id => works.get(id)).filter(Boolean), null,
        mode === "recent" ? "打开立绘大图后，可以在这里找回看过的作品。" :
          "打开任意立绘大图，点击「收藏到…」就能把作品放进收藏夹。"));
      content.append(nav, bar, body);
      const active = nav.querySelector('[aria-pressed="true"]');
      if (active) nav.scrollLeft = active.offsetLeft - nav.offsetLeft - 6;
    }

    function refreshCollect() {
      const active = current && saved.has(current.workId);
      collect.textContent = active ? "已收藏" : "收藏到…";
      collect.setAttribute("aria-pressed", String(Boolean(active)));
    }

    function onItem(item) {
      const previous = current;
      current = works.get(item.workId || item.variant?.workId || item.variant?.file) || null;
      tools.hidden = !current;
      back.hidden = !stack.length;
      refreshCollect();
      if (current && previous !== current && !paused) {
        recent = remember(recent, current.workId);
        persist();
      }
    }

    function cleanup() {
      if (dialog.open) dialog.close();
      current = null;
      stack.length = 0;
    }

    byId("libraryClose").addEventListener("click", () => dialog.close());
    dialog.addEventListener("keydown", e => e.stopPropagation());
    dialog.addEventListener("click", e => {
      if (e.target === dialog) {
        const { left, right, top, bottom } = dialog.getBoundingClientRect();
        if (e.clientX < left || e.clientX > right || e.clientY < top || e.clientY > bottom) dialog.close();
      }
    });
    byId("lbRelated").addEventListener("click", showRelated);
    collect.addEventListener("click", showCollect);
    back.addEventListener("click", () => {
      const context = stack.pop();
      if (context) deps.openReader(context.items, context.index, context.source);
    });
    return { showLibrary, onItem, confirmUnsave, removeFromFolders, cleanup };
  }

  window.AtlasArtworkLibrary = { createLibrary, relatedWorks, remember, mergeBackup };
})();
