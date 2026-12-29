(function () {
  "use strict";

  const ART_TYPE_OPTIONS = [
    ["base", "基础立绘"],
    ["early", "早期设定"],
    ["model", "模型分支"],
    ["alternate", "衍生造型"],
    ["outfit", "服装差分"],
    ["festive", "节日换装"],
    ["chibi", "Q 版立绘"],
    ["turnaround", "三视图"],
    ["reference", "人设与设定卡"],
    ["costume", "服装设定"],
    ["scene", "场景插画"],
    ["wallpaper", "壁纸"],
    ["poster", "海报与封面"],
    ["closeup", "头像与特写"],
    ["duo", "双人同框"],
    ["family", "家族对照"],
    ["group", "多人群像"],
    ["tribute", "纪念贺图"]
  ];

  const ART_TYPE_LABELS = new Map(ART_TYPE_OPTIONS);

  function createAdminWorkbench(deps) {
    const TAX = window.AtlasTaxonomy;
    const panelEl = document.getElementById("adminPanel");
    const toggleBtn = document.getElementById("adminToggleBtn");
    const closeBtn = document.getElementById("adminCloseBtn");
    const refreshBtn = document.getElementById("adminRefreshBtn");
    const tabsEl = document.getElementById("adminTabs");
    const bodyEl = document.getElementById("adminBody");

    if (!panelEl || !toggleBtn || !tabsEl || !bodyEl) return null;

    const aState = {
      overview: null,
      loading: false,
      activeTab: "missing",
      batchQueue: "all",
      selectedCharId: "deepseek",
      selectedWorkId: "",
      workFilterChar: "all",
      workFilterReview: "all", // all | needs_review | verified
      workQuery: "",
      batchSelected: new Set(),
      selectedArtist: "ZipZipPipe",
      selectedCoupleId: "",
      integrityOutput: null,
      pendingDiff: null // { title, lines: [{field, before, after}], onConfirm }
    };

    function canWrite() {
      return Boolean(deps.isOnline() && !deps.isReadOnly());
    }

    function alignPanel(el) {
      const bar = document.querySelector(".bar");
      const offset = bar && getComputedStyle(bar).position === "sticky" ? bar.offsetHeight : 0;
      el.style.scrollMarginTop = (offset + 10) + "px";
      el.scrollIntoView({ block: "start" });
    }

    async function apiJson(url, method = "GET", payload = undefined) {
      const opts = { method, cache: "no-store" };
      if (payload !== undefined) {
        opts.headers = { "Content-Type": "application/json" };
        opts.body = JSON.stringify(payload);
      }
      const res = await fetch(url, opts);
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || `HTTP ${res.status}`);
      return data;
    }

    async function loadOverview(silent = false) {
      if (!deps.isOnline()) return;
      aState.pendingDiff = null;
      aState.loading = true;
      if (!silent) render();
      try {
        const res = await apiJson("/api/admin/overview");
        aState.overview = res;
        if (!aState.selectedCoupleId && res.data?.couples?.[0]) {
          aState.selectedCoupleId = res.data.couples[0].id;
        }
        if (!aState.selectedWorkId && res.data?.characters?.[0]?.variants?.[0]) {
          aState.selectedWorkId = res.data.characters[0].variants[0].workId || "";
        }
      } catch (err) {
        deps.showToast(`加载管理工作台失败：${err.message}`, "error");
      } finally {
        aState.loading = false;
        render();
      }
    }

    function collectUniqueWorks() {
      const map = new Map();
      for (const c of aState.overview?.data?.characters || []) {
        for (const v of c.variants || []) {
          const wid = v.workId || v.file;
          if (!map.has(wid)) {
            map.set(wid, { ...v, workId: wid, primaryChar: c, chars: [c] });
          } else {
            map.get(wid).chars.push(c);
          }
        }
      }
      return [...map.values()];
    }

    function openDiffPreview(title, lines, onConfirm) {
      aState.pendingDiff = { title, lines, onConfirm };
      // Keep the draft and selection intact when the user cancels a preview.
      for (const el of bodyEl.children) el.hidden = true;
      renderDiffBanner(bodyEl);
      alignPanel(bodyEl.lastElementChild);
    }

    function renderDiffBanner(parent) {
      if (!aState.pendingDiff) return;
      const box = document.createElement("div");
      box.className = "admin-diff-box";
      const h = document.createElement("h4");
      h.textContent = `修改差异预览 · ${aState.pendingDiff.title}`;
      const list = document.createElement("ul");
      list.className = "admin-diff-list";
      for (const line of aState.pendingDiff.lines) {
        const li = document.createElement("li");
        const field = document.createElement("strong");
        field.textContent = line.field + "：";
        const before = document.createElement("span");
        before.className = "diff-before";
        before.textContent = line.before || "（空）";
        const arrow = document.createElement("span");
        arrow.textContent = " → ";
        const after = document.createElement("span");
        after.className = "diff-after";
        after.textContent = line.after || "（空）";
        li.append(field, before, arrow, after);
        list.appendChild(li);
      }
      const note = document.createElement("p");
      note.className = "admin-hint";
      note.textContent = "确认写入后将自动创建快照备份、写入 data/taxonomy_overrides.json 与 data/characters.json 并执行同步。";
      const acts = document.createElement("div");
      acts.className = "admin-actions-row";
      const confirmBtn = document.createElement("button");
      confirmBtn.type = "button";
      confirmBtn.className = "action-btn admin-primary-btn";
      confirmBtn.textContent = "确认保存并同步";
      confirmBtn.disabled = !canWrite();
      confirmBtn.addEventListener("click", async () => {
        const fn = aState.pendingDiff.onConfirm;
        cancelBtn.disabled = true;
        confirmBtn.disabled = true;
        confirmBtn.textContent = "保存并同步中...";
        try {
          await fn();
          aState.pendingDiff = null;
          render();
        } catch (err) {
          cancelBtn.disabled = false;
          deps.showToast(`保存失败：${err.message}`, "error");
          confirmBtn.disabled = false;
          confirmBtn.textContent = "确认保存并同步";
        }
      });
      const cancelBtn = document.createElement("button");
      cancelBtn.type = "button";
      cancelBtn.className = "action-btn";
      cancelBtn.textContent = "取消";
      cancelBtn.addEventListener("click", () => {
        aState.pendingDiff = null;
        box.remove();
        for (const el of bodyEl.children) el.hidden = false;
      });
      acts.append(confirmBtn, cancelBtn);
      box.append(h, list, note, acts);
      parent.appendChild(box);
    }

    // ---- Tab 1: Character Profile, Default Portrait & Form Tree ----
    function renderCharacterTab(parent) {
      const chars = aState.overview?.data?.characters || [];
      if (!chars.length) return;
      let target = chars.find(c => c.id === aState.selectedCharId) || chars[0];
      aState.selectedCharId = target.id;

      const pickerRow = document.createElement("div");
      pickerRow.className = "admin-toolbar-row";
      const sel = document.createElement("select");
      sel.className = "admin-select";
      sel.setAttribute("aria-label", "选择要编辑的角色");
      for (const c of chars) sel.add(new Option(`${c.name} (${c.id}) · ${(c.variants || []).length} 张`, c.id));
      sel.value = target.id;
      sel.addEventListener("change", () => {
        aState.selectedCharId = sel.value;
        aState.pendingDiff = null;
        render();
      });
      pickerRow.appendChild(sel);
      parent.appendChild(pickerRow);

      const form = document.createElement("div");
      form.className = "admin-form-grid";

      const inputs = {};
      const fieldSpecs = [
        ["name", "角色名称", target.name || ""],
        ["aliases", "常见称呼（逗号分隔）", (target.aliases || []).join(", ")],
        ["model", "对应模型", target.model || ""],
        ["developer", "研发方", target.developer || ""],
        ["creator", "原设画师", target.creator || ""],
        ["lineage", "所属谱系", target.lineage || ""],
        ["archetype", "角色原型", target.archetype || ""],
        ["accent", "主题色 Hex", target.accent || "#2563eb"],
        ["designSource", "设定来源链接", target.designSource || ""]
      ];

      for (const [key, label, val] of fieldSpecs) {
        const lbl = document.createElement("label");
        lbl.className = "admin-field";
        const span = document.createElement("span");
        span.textContent = label;
        const inp = document.createElement("input");
        inp.type = "text";
        inp.value = val;
        inputs[key] = inp;
        lbl.append(span, inp);
        form.appendChild(lbl);
      }

      const areaSpecs = [
        ["summary", "角色简介", target.summary || ""],
        ["appearance", "外貌与造型", target.appearance || ""],
        ["personality", "性格与角色梗", target.personality || ""],
        ["comparison", "造型对照", target.comparison || ""],
        ["attribution", "出处与授权说明", target.attribution || ""]
      ];
      for (const [key, label, val] of areaSpecs) {
        const lbl = document.createElement("label");
        lbl.className = "admin-field is-wide";
        const span = document.createElement("span");
        span.textContent = label;
        const ta = document.createElement("textarea");
        ta.rows = 2;
        ta.value = val;
        inputs[key] = ta;
        lbl.append(span, ta);
        form.appendChild(lbl);
      }

      // Default portrait selector (uses independent defaultWorkId without reordering variants)
      const defWrap = document.createElement("div");
      defWrap.className = "admin-field is-wide";
      const defLabel = document.createElement("span");
      defLabel.textContent = "默认立绘选择（通过独立 defaultWorkId 指定，不重排作品顺序，确保旧分享链接永不失效）";
      const defSel = document.createElement("select");
      defSel.className = "admin-select";
      const fallbackLead = (target.variants || []).find(v => v.group !== "fanart") || target.variants?.[0];
      const currentLeadId = target.defaultWorkId || fallbackLead?.workId || fallbackLead?.file || "";
      for (const v of target.variants || []) {
        const vid = v.workId || v.file;
        const isCurrent = vid === currentLeadId;
        defSel.add(new Option(`${isCurrent ? "[当前默认] " : ""}${v.label} · ${v.creator || ""} (${v.workId || ""})`, vid));
      }
      defSel.value = currentLeadId;
      defWrap.append(defLabel, defSel);
      form.appendChild(defWrap);

      // Form Tree editor (JSON with validation + visual summary + add branch helper)
      const treeWrap = document.createElement("div");
      treeWrap.className = "admin-field is-wide";
      const treeHead = document.createElement("div");
      treeHead.className = "admin-inline-head";
      const treeLbl = document.createElement("span");
      treeLbl.textContent = `角色形态树管理（保存后将写入人工锁定账本，同步永不覆盖）`;
      const addBranchBtn = document.createElement("button");
      addBranchBtn.type = "button";
      addBranchBtn.className = "action-btn";
      addBranchBtn.textContent = "+ 添加分支模板";
      treeHead.append(treeLbl, addBranchBtn);

      const treeArea = document.createElement("textarea");
      treeArea.rows = 8;
      treeArea.className = "admin-code-area";
      treeArea.value = target.formTree ? JSON.stringify(target.formTree, null, 2) : "";
      treeArea.placeholder = "留空则由自动规则构建；编辑保存 JSON 将锁定为人工确认形态树";
      addBranchBtn.addEventListener("click", () => {
        try {
          const cur = treeArea.value.trim()
            ? JSON.parse(treeArea.value)
            : { id: `${target.id}-root`, name: target.name, kind: "family", children: [] };
          cur.children = Array.isArray(cur.children) ? cur.children : [];
          cur.children.push({
            id: `${target.id}-branch-${cur.children.length + 1}`,
            name: "新形态分支",
            kind: "branch",
            summary: "",
            workIds: []
          });
          treeArea.value = JSON.stringify(cur, null, 2);
        } catch (err) {
          deps.showToast(`当前形态树 JSON 格式错误：${err.message}`, "error");
        }
      });
      treeWrap.append(treeHead, treeArea);
      form.appendChild(treeWrap);

      const saveBar = document.createElement("div");
      saveBar.className = "admin-actions-row";
      const previewBtn = document.createElement("button");
      previewBtn.type = "button";
      previewBtn.className = "action-btn admin-primary-btn";
      previewBtn.textContent = "预览差异并保存角色资料";
      previewBtn.disabled = !canWrite();
      previewBtn.addEventListener("click", () => {
        const diffLines = [];
        const payload = { id: target.id };
        for (const [key, label] of [...fieldSpecs, ...areaSpecs]) {
          if (key === "aliases") {
            const nextArr = inputs.aliases.value.split(/[,，/]+/).map(s => s.trim()).filter(Boolean);
            const prevStr = (target.aliases || []).join(", ");
            const nextStr = nextArr.join(", ");
            if (prevStr !== nextStr) {
              diffLines.push({ field: label, before: prevStr, after: nextStr });
              payload.aliases = nextArr;
            }
            continue;
          }
          const prevVal = String(target[key] || "").trim();
          const nextVal = inputs[key].value.trim();
          if (prevVal !== nextVal) {
            diffLines.push({ field: label, before: prevVal, after: nextVal });
            payload[key] = nextVal;
          }
        }
        if (defSel.value && defSel.value !== currentLeadId) {
          diffLines.push({ field: "默认立绘", before: currentLeadId, after: defSel.value });
          payload.defaultWorkId = defSel.value;
        }
        const origTreeStr = target.formTree ? JSON.stringify(target.formTree, null, 2) : "";
        if (treeArea.value.trim() !== origTreeStr.trim()) {
          if (!treeArea.value.trim()) {
            payload.formTree = null;
            diffLines.push({ field: "形态树", before: "已定义", after: "重置为自动构建" });
          } else {
            try {
              payload.formTree = JSON.parse(treeArea.value);
              diffLines.push({ field: "形态树", before: target.formTree ? "原形态树" : "无", after: "人工锁定形态树（已更新）" });
            } catch (err) {
              deps.showToast(`形态树 JSON 语法错误：${err.message}`, "error");
              return;
            }
          }
        }
        if (!diffLines.length) {
          deps.showToast("未检测到任何修改", "info");
          return;
        }
        openDiffPreview(`角色「${target.name}」`, diffLines, async () => {
          const res = await apiJson("/api/admin/save-character", "POST", payload);
          aState.overview = res.overview;
          deps.showToast(`角色「${target.name}」已保存并自动备份（${res.backup.filename}）`, "success");
        });
      });
      saveBar.appendChild(previewBtn);

      parent.append(form, saveBar);
    }

    // ---- Tab 2: Single Work Editor (Classification, Tags, Source, License) ----
    function renderWorkTab(parent) {
      const works = collectUniqueWorks();
      const chars = aState.overview?.data?.characters || [];

      const filterRow = document.createElement("div");
      filterRow.className = "admin-toolbar-row";

      const charSel = document.createElement("select");
      charSel.className = "admin-select";
      charSel.add(new Option("全部角色", "all"));
      for (const c of chars) charSel.add(new Option(c.name, c.id));
      charSel.value = aState.workFilterChar;
      charSel.addEventListener("change", () => { aState.workFilterChar = charSel.value; render(); });

      const revSel = document.createElement("select");
      revSel.className = "admin-select";
      revSel.add(new Option("全部核实状态", "all"));
      revSel.add(new Option("仅看待核实 (needs_review)", "needs_review"));
      revSel.add(new Option("仅看人工已确认", "verified"));
      revSel.value = aState.workFilterReview;
      revSel.addEventListener("change", () => { aState.workFilterReview = revSel.value; render(); });

      const qInp = document.createElement("input");
      qInp.type = "search";
      qInp.className = "admin-input";
      qInp.placeholder = "搜索作品标题、workId 或画师";
      qInp.value = aState.workQuery;
      let qTimer = null;
      qInp.addEventListener("input", () => {
        aState.workQuery = qInp.value;
        if (qTimer) clearTimeout(qTimer);
        qTimer = setTimeout(() => {
          if (!qInp.isConnected || aState.pendingDiff) return;
          render();
          const re = bodyEl.querySelector(".admin-input");
          if (re) {
            re.focus();
            re.setSelectionRange?.(re.value.length, re.value.length);
          }
        }, 180);
      });

      filterRow.append(charSel, revSel, qInp);
      parent.appendChild(filterRow);

      const q = aState.workQuery.trim().toLowerCase();
      const filtered = works.filter(w => {
        if (aState.workFilterChar !== "all" && !w.chars.some(c => c.id === aState.workFilterChar)) return false;
        if (aState.workFilterReview === "needs_review" && w.reviewStatus !== "needs_review") return false;
        if (aState.workFilterReview === "verified" && w.classificationSource !== "manual") return false;
        if (q && !`${w.workId} ${w.label} ${w.creator} ${w.primaryChar.name}`.toLowerCase().includes(q)) return false;
        return true;
      });

      const workSel = document.createElement("select");
      workSel.className = "admin-select is-full";
      for (const w of filtered) {
        const flag = w.reviewStatus === "needs_review" ? "[待核实] " : w.classificationSource === "manual" ? "[人工] " : "";
        workSel.add(new Option(`${flag}${w.primaryChar.name} · ${w.label} (${ART_TYPE_LABELS.get(w.artType) || w.artType}) [${w.workId}]`, w.workId));
      }
      const activeWork = filtered.find(w => w.workId === aState.selectedWorkId) || filtered[0] || null;
      if (activeWork) {
        aState.selectedWorkId = activeWork.workId;
        workSel.value = activeWork.workId;
      }
      workSel.addEventListener("change", () => {
        aState.selectedWorkId = workSel.value;
        aState.pendingDiff = null;
        render();
      });
      parent.appendChild(workSel);

      if (!activeWork) {
        const p = document.createElement("p");
        p.className = "admin-hint";
        p.textContent = "当前筛选条件下没有匹配作品。";
        parent.appendChild(p);
        return;
      }

      const split = document.createElement("div");
      split.className = "admin-work-split";

      const preview = document.createElement("div");
      preview.className = "admin-work-preview";
      const img = document.createElement("img");
      img.alt = activeWork.label;
      deps.applyImageFallback(img, activeWork, true);
      const meta = document.createElement("div");
      meta.className = "admin-hint";
      meta.textContent = `ID：${activeWork.workId} · 分辨率：${activeWork.width || "?"}×${activeWork.height || "?"} · 当前优先级：${activeWork.classificationSource || "inferred"}${activeWork.reviewReason ? " · 提示：" + activeWork.reviewReason : ""}`;
      preview.append(img, meta);
      if (/^https?:\/\//i.test(activeWork.sourceUrl || "")) {
        const source = ui("a", "text-link-btn", "核对原帖 ↗");
        source.href = activeWork.sourceUrl;
        source.target = "_blank";
        source.rel = "noopener noreferrer";
        preview.append(source);
      }
      preview.append(ui("p", "admin-hint", "关联角色 " + activeWork.chars.map(c => c.name).join("、") +
        "。构图人数按画面判断。本站收录日 " + (activeWork.addedAt || "未知") + "，请单独核对发布日期。"));

      const form = document.createElement("div");
      form.className = "admin-form-grid";

      const labelInp = document.createElement("input");
      labelInp.value = activeWork.label || "";
      const creatorInp = document.createElement("input");
      creatorInp.value = activeWork.creator || "";
      const typeSel = document.createElement("select");
      typeSel.className = "admin-select";
      for (const [k, name] of ART_TYPE_OPTIONS) typeSel.add(new Option(`${name} (${k})`, k));
      typeSel.value = activeWork.artType || "base";
      const srcInp = document.createElement("input");
      srcInp.value = activeWork.sourceUrl || "";
      const licInp = document.createElement("input");
      licInp.value = activeWork.license || activeWork.licenseNote || "";
      const dateInp = document.createElement("input");
      dateInp.type = "date";
      dateInp.value = activeWork.publishedAt || "";
      const revStatusSel = document.createElement("select");
      revStatusSel.className = "admin-select";
      revStatusSel.add(new Option("人工已核实确认 (verified)", "verified"));
      revStatusSel.add(new Option("标记为待核实 (needs_review)", "needs_review"));
      if (activeWork.reviewStatus === "inferred") revStatusSel.add(new Option("保留自动推断", "inferred"));
      revStatusSel.value = activeWork.reviewStatus || "verified";
      const reasonInp = ui("input");
      reasonInp.value = activeWork.reviewReason || "";
      const noteInp = ui("textarea");
      noteInp.value = activeWork.designNote || "";

      for (const [lblText, el] of [
        ["作品标题", labelInp],
        ["具体绘制者", creatorInp],
        ["作品主分类（18 细类）", typeSel],
        ["原帖出处 sourceUrl", srcInp],
        ["素材许可 / 授权说明", licInp],
        ["已知发布日期（未知留空）", dateInp],
        ["画师说明摘要（需有原帖依据）", noteInp],
        ["核实状态", revStatusSel],
        ["待核实原因", reasonInp]
      ]) {
        const l = document.createElement("label");
        l.className = "admin-field";
        const s = document.createElement("span");
        s.textContent = lblText;
        l.append(s, el);
        form.appendChild(l);
      }

      // Tag checkboxes share the public gallery vocabulary.
      const tagEdits = {};
      const dims = TAX?.TAG_DIMENSIONS || [];
      const tagGrid = document.createElement("div");
      tagGrid.className = "admin-field is-wide admin-tags-editor";
      for (const dim of dims) {
        const row = document.createElement("div");
        row.className = "admin-tag-dim";
        const name = document.createElement("span");
        name.textContent = dim.label;
        const wrap = document.createElement("div");
        wrap.className = "admin-tag-checks";
        const curSet = new Set(activeWork.tags?.[dim.key] || []);
        tagEdits[dim.key] = curSet;
        for (const opt of new Set([...dim.order, ...curSet])) {
          const chkLbl = document.createElement("label");
          chkLbl.className = "admin-chk-chip";
          const cb = document.createElement("input");
          cb.type = "checkbox";
          cb.checked = curSet.has(opt);
          cb.addEventListener("change", () => {
            if (cb.checked) curSet.add(opt);
            else curSet.delete(opt);
          });
          chkLbl.append(cb, opt);
          wrap.appendChild(chkLbl);
        }
        row.append(name, wrap);
        tagGrid.appendChild(row);
      }
      form.appendChild(tagGrid);

      const saveBtn = document.createElement("button");
      saveBtn.type = "button";
      saveBtn.className = "action-btn admin-primary-btn";
      saveBtn.textContent = "预览作品差异";
      saveBtn.disabled = !canWrite();
      saveBtn.addEventListener("click", () => {
        const lines = [];
        const payload = { workId: activeWork.workId };
        for (const [key, label, el] of [
          ["label", "作品标题", labelInp], ["creator", "绘制者", creatorInp], ["artType", "主分类", typeSel],
          ["sourceUrl", "出处链接", srcInp], ["license", "许可说明", licInp], ["publishedAt", "发布日期", dateInp],
          ["designNote", "画师说明摘要", noteInp],
          ["reviewStatus", "核实状态", revStatusSel], ["reviewReason", "待核实原因", reasonInp]
        ]) {
          if (key === "reviewReason" && revStatusSel.value !== "needs_review") continue;
          const before = activeWork[key] || (key === "license" ? activeWork.licenseNote : "") || "";
          const after = el.value.trim();
          if (before === after) continue;
          if (!after && ["label", "creator"].includes(key)) return deps.showToast(label + "不能为空", "error");
          payload[key] = after;
          lines.push({ field: label, before, after });
        }
        for (const dim of dims) {
          const before = activeWork.tags?.[dim.key] || [];
          const after = [...tagEdits[dim.key]];
          if (before.length === after.length && before.every(tag => after.includes(tag))) continue;
          payload.tags ||= {};
          payload.tags[dim.key] = after;
          lines.push({ field: dim.label, before: before.join("、"), after: after.join("、") });
        }
        if (!lines.length) return deps.showToast("没有需要保存的更改", "error");
        openDiffPreview(`作品「${activeWork.label}」`, lines, async () => {
          const res = await apiJson("/api/admin/save-work", "POST", payload);
          aState.overview = res.overview;
          deps.showToast(`作品已保存（备份：${res.backup.filename}）`, "success");
        });
      });

      const rightCol = document.createElement("div");
      rightCol.append(form, saveBtn);
      split.append(preview, rightCol);
      parent.appendChild(split);
    }

    // ---- Tab 3: Batch Tag & Classification Manager ----
    const reviewLabel = { verified: "人工确认", inferred: "自动推断", needs_review: "待核实" };
    const workQueues = [
      ["all", "全部作品", () => true],
      ["needs_review", "待核实", w => w.reviewStatus === "needs_review"],
      ["inferred", "自动推断", w => w.reviewStatus === "inferred"],
      ["verified", "人工确认", w => w.reviewStatus === "verified"],
      ["date", "缺发布日期", w => !w.publishedAt],
      ["source", "外部出处待补", w => !w.sourceUrl && !/(站长自制|本站)/.test(w.creator)],
      ["original", "本站自制无外链", w => !w.sourceUrl && /(站长自制|本站)/.test(w.creator)],
      ["outfit", "未标服装", w => !w.tags?.outfit?.length],
      ["composition", "未标构图", w => !w.tags?.composition?.length]
    ];

    function ui(tag, className, text) {
      const el = document.createElement(tag);
      if (className) el.className = className;
      if (text) el.textContent = text;
      if (tag === "button") el.type = "button";
      return el;
    }

    function selectControl(label, entries) {
      const el = ui("select", "admin-select");
      el.setAttribute("aria-label", label);
      for (const [key, name] of entries) el.add(new Option(name, key));
      return el;
    }

    function editWork(workId) {
      Object.assign(aState, { selectedWorkId: workId, workFilterChar: "all",
        workFilterReview: "all", workQuery: "", activeTab: "work", pendingDiff: null });
      render();
      alignPanel(tabsEl);
    }

    function renderBatchTab(parent) {
      const works = collectUniqueWorks();
      const dims = TAX.TAG_DIMENSIONS;
      const filters = ui("div", "admin-toolbar-row");
      const queue = selectControl("数据质量筛选", workQueues);
      queue.value = aState.batchQueue;
      const who = selectControl("筛选角色", [["", "全部角色"], ...aState.overview.data.characters.map(c => [c.id, c.name])]);
      const query = ui("input", "admin-input");
      query.type = "search";
      query.placeholder = "搜索标题、署名、标签或作品 ID";
      query.setAttribute("aria-label", query.placeholder);
      const total = ui("strong", "admin-count");
      total.setAttribute("aria-live", "polite");
      const select = ui("button", "action-btn", "全选筛选结果");
      const clear = ui("button", "action-btn", "清空勾选");
      filters.append(queue, who, query, total, select, clear);

      const list = ui("div", "admin-batch-list");
      const bar = ui("div", "admin-toolbar-row");
      const dim = selectControl("标签维度", [["", "不改标签"], ...dims.map(d => [d.key, d.label])]);
      const mode = selectControl("标签操作", [["add", "追加标签"], ["remove", "移除标签"], ["set", "覆盖该维度"]]);
      const tags = ui("input", "admin-input");
      tags.placeholder = "标签值，可用逗号分隔";
      tags.setAttribute("aria-label", "标签值");
      const suggestions = ui("datalist");
      suggestions.id = "batch-tag-options";
      tags.setAttribute("list", suggestions.id);
      function updateDimension() {
        mode.disabled = tags.disabled = !dim.value;
        tags.value = "";
        suggestions.replaceChildren();
        for (const opt of dims.find(d => d.key === dim.value)?.order || []) suggestions.append(new Option(opt, opt));
      }
      dim.onchange = updateDimension;
      updateDimension();
      const type = selectControl("作品分类", [["", "不改主分类"], ...ART_TYPE_OPTIONS]);
      const status = selectControl("核实状态", [["", "保持核实状态"], ["verified", "人工确认"], ["needs_review", "标为待核实"]]);
      const credit = ui("input", "admin-input");
      credit.placeholder = "完整绘制署名，留空不改";
      credit.setAttribute("aria-label", "批量修改绘制署名");
      const preview = ui("button", "action-btn admin-primary-btn", "预览逐件差异");
      const hint = ui("p", "admin-hint", "切换筛选会清空勾选。只对所选作品生效，共用图片同步更新。改标签不会自动确认整件作品。");
      bar.append(dim, mode, tags, suggestions, type, status, credit, preview);

      let visible = [];
      const selected = aState.batchSelected;
      selected.clear();
      function updateCount() {
        total.textContent = "已选 " + selected.size + " / " + visible.length + " 张";
        preview.disabled = !canWrite() || selected.size === 0;
        clear.disabled = selected.size === 0;
        select.disabled = !visible.length;
      }
      function refreshList() {
        list.replaceChildren();
        list.scrollTop = 0;
        selected.clear();
        aState.batchQueue = queue.value;
        const match = workQueues.find(row => row[0] === queue.value)[2];
        const terms = query.value.trim().toLowerCase().split(/\s+/);
        visible = works.filter(w => {
          if (!match(w) || (who.value && !w.chars.some(c => c.id === who.value))) return false;
          const index = [w.label, w.creator, w.workId, ...w.chars.flatMap(c => [c.name, ...(c.aliases || [])]),
            ...Object.values(w.tags || {}).flat()].join(" ").toLowerCase();
          return terms.every(term => index.includes(term));
        });
        updateCount();
        if (!visible.length) list.append(ui("p", "admin-hint", "没有符合条件的作品。"));
        for (const w of visible) {
          const row = ui("div", "admin-batch-row");
          const lab = ui("label", "batch-choice");
          const box = ui("input");
          box.type = "checkbox";
          box.value = w.workId;
          box.onchange = () => {
            if (box.checked) selected.add(w.workId);
            else selected.delete(w.workId);
            updateCount();
          };
          const img = ui("img");
          img.alt = "";
          img.loading = "lazy";
          deps.applyImageFallback(img, w, true);
          const title = ui("span", "batch-name", w.label);
          title.append(ui("small", "", [w.creator, reviewLabel[w.reviewStatus], w.publishedAt].filter(Boolean).join(" · ")));
          lab.append(box, img, title);
          const edit = ui("button", "text-link-btn", "编辑");
          edit.setAttribute("aria-label", "编辑 " + w.label);
          edit.onclick = () => editWork(w.workId);
          row.append(lab, edit);
          list.append(row);
        }
      }
      queue.onchange = who.onchange = query.oninput = refreshList;
      for (const btn of [select, clear]) btn.onclick = () => {
        selected.clear();
        for (const box of list.querySelectorAll("input")) {
          box.checked = btn === select;
          if (box.checked) selected.add(box.value);
        }
        updateCount();
      };
      preview.onclick = async () => {
        const body = { workIds: [...selected], dimension: dim.value, mode: mode.value,
          values: tags.value.split(/[,，]+/).map(s => s.trim()).filter(Boolean),
          artType: type.value, reviewStatus: status.value };
        if (credit.value.trim()) body.creator = credit.value.trim();
        const fields = { creator: "绘制署名", artType: "分类", reviewStatus: "核实状态",
          ...Object.fromEntries(dims.map(d => [d.key, d.label])) };
        const format = (key, value) => key === "reviewStatus" ? reviewLabel[value] :
          key === "artType" ? ART_TYPE_LABELS.get(value) : value;
        preview.disabled = true;
        try {
          const result = await apiJson("/api/admin/preview-batch", "POST", body);
          if (!preview.isConnected) return;
          if (!result.changes.length) return deps.showToast("没有需要保存的更改", "error");
          const lines = result.changes.flatMap(w => Object.entries(w.fields).map(([key, pair]) => ({
            field: w.label + " · " + w.workId + " · " + fields[key],
            before: format(key, pair[0]), after: format(key, pair[1])
          })));
          openDiffPreview("实际修改 " + result.changes.length + " / " + body.workIds.length + " 张", lines, async () => {
            const res = await apiJson("/api/admin/batch-tags", "POST", { ...body, revision: result.revision });
            aState.overview = res.overview;
            selected.clear();
            deps.showToast("已更新 " + res.updatedCount + " 张作品，同步前备份为 " + res.backup.filename, "success");
          });
        } catch (err) {
          deps.showToast("预览失败：" + err.message, "error");
        } finally {
          updateCount();
        }
      };
      parent.append(filters, list, bar, hint);
      refreshList();
    }

    function renderArtistsAndRelationsTab(parent) {
      const overrides = aState.overview?.overrides || {};
      const data = aState.overview?.data || {};
      const artists = new Set(["ZipZipPipe", "甶丶", "极光StarrySkye", "InEEdMorETokEn", "Cirnumia", "站长自制企划"]);
      for (const c of data.characters || []) {
        if (c.creator) artists.add(c.creator);
        for (const v of c.variants || []) if (v.creator) artists.add(v.creator);
      }
      Object.keys(overrides.artists || {}).forEach(k => artists.add(k));

      // Section A: Artist editor
      const artistBox = document.createElement("div");
      artistBox.className = "admin-subcard";
      const ah = document.createElement("h4");
      ah.textContent = "画师信息与授权管理";
      const aSel = document.createElement("select");
      aSel.className = "admin-select";
      for (const a of [...artists].sort()) aSel.add(new Option(a, a));
      if (!artists.has(aState.selectedArtist)) aState.selectedArtist = [...artists][0];
      aSel.value = aState.selectedArtist;
      aSel.addEventListener("change", () => { aState.selectedArtist = aSel.value; render(); });

      const existing = overrides.artists?.[aState.selectedArtist] || data.artistProfiles?.[aState.selectedArtist] || {};
      const roleInp = document.createElement("input");
      roleInp.value = existing.role || "";
      roleInp.placeholder = "画师定位，如 核心原设画师 / 同人画师";
      const bioTa = document.createElement("textarea");
      bioTa.rows = 2;
      bioTa.value = existing.bio || "";
      const licTa = document.createElement("textarea");
      licTa.rows = 2;
      licTa.value = existing.license || "";
      const linksTa = document.createElement("textarea");
      linksTa.rows = 2;
      linksTa.placeholder = "每行一条：标签|https://链接";
      linksTa.value = (existing.links || []).map(l => `${l.label}|${l.url}`).join("\n");

      const aForm = document.createElement("div");
      aForm.className = "admin-form-grid";
      for (const [lbl, el] of [["画师定位", roleInp], ["画师简介", bioTa], ["授权说明", licTa], ["原始主页链接", linksTa]]) {
        const wrap = document.createElement("label");
        wrap.className = "admin-field is-wide";
        const s = document.createElement("span");
        s.textContent = lbl;
        wrap.append(s, el);
        aForm.appendChild(wrap);
      }
      const aSaveBtn = document.createElement("button");
      aSaveBtn.type = "button";
      aSaveBtn.className = "action-btn admin-primary-btn";
      aSaveBtn.textContent = "保存画师资料";
      aSaveBtn.disabled = !canWrite();
      aSaveBtn.addEventListener("click", () => {
        const links = linksTa.value.split(/\r?\n/).map(l => l.trim()).filter(Boolean).map(line => {
          const [label, url] = line.includes("|") ? line.split("|") : ["原始主页", line];
          return { label: label.trim(), url: (url || "").trim() };
        });
        openDiffPreview(`画师「${aState.selectedArtist}」`, [
          { field: "画师定位", before: existing.role || "", after: roleInp.value.trim() },
          { field: "画师简介", before: existing.bio || "", after: bioTa.value.trim() },
          { field: "授权说明", before: existing.license || "", after: licTa.value.trim() }
        ], async () => {
          const res = await apiJson("/api/admin/save-artist", "POST", {
            name: aState.selectedArtist,
            role: roleInp.value.trim(),
            bio: bioTa.value.trim(),
            license: licTa.value.trim(),
            links
          });
          aState.overview = res.overview;
          deps.showToast(`画师「${aState.selectedArtist}」信息已保存并同步`, "success");
        });
      });
      artistBox.append(ah, aSel, aForm, aSaveBtn);

      // Section B: Character relations (couples) editor
      const relBox = document.createElement("div");
      relBox.className = "admin-subcard";
      const rh = document.createElement("h4");
      rh.textContent = "角色关联（CP 与群像组合）管理";
      const couples = data.couples || [];
      const rSel = document.createElement("select");
      rSel.className = "admin-select";
      for (const cp of couples) rSel.add(new Option(`${cp.title} (${(cp.members || []).join(", ")})`, cp.id));
      const activeCp = couples.find(cp => cp.id === aState.selectedCoupleId) || couples[0];
      if (activeCp) {
        aState.selectedCoupleId = activeCp.id;
        rSel.value = activeCp.id;
      }
      rSel.addEventListener("change", () => { aState.selectedCoupleId = rSel.value; render(); });
      relBox.append(rh, rSel);

      if (activeCp) {
        const titleInp = document.createElement("input");
        titleInp.value = activeCp.title || "";
        const memInp = document.createElement("input");
        memInp.value = (activeCp.members || []).join(", ");
        const descTa = document.createElement("textarea");
        descTa.rows = 2;
        descTa.value = activeCp.description || "";
        const rForm = document.createElement("div");
        rForm.className = "admin-form-grid";
        for (const [lbl, el] of [["组合标题", titleInp], ["关联角色 ID（逗号分隔）", memInp], ["组合说明", descTa]]) {
          const w = document.createElement("label");
          w.className = "admin-field is-wide";
          const s = document.createElement("span");
          s.textContent = lbl;
          w.append(s, el);
          rForm.appendChild(w);
        }
        const rSaveBtn = document.createElement("button");
        rSaveBtn.type = "button";
        rSaveBtn.className = "action-btn admin-primary-btn";
        rSaveBtn.textContent = "保存角色关联";
        rSaveBtn.disabled = !canWrite();
        rSaveBtn.addEventListener("click", () => {
          const members = memInp.value.split(/[,，\s]+/).map(s => s.trim()).filter(Boolean);
          openDiffPreview(`关联组合「${activeCp.title}」`, [
            { field: "组合标题", before: activeCp.title, after: titleInp.value.trim() },
            { field: "成员列表", before: (activeCp.members || []).join(", "), after: members.join(", ") }
          ], async () => {
            const res = await apiJson("/api/admin/save-relation", "POST", {
              id: activeCp.id,
              title: titleInp.value.trim(),
              members,
              description: descTa.value.trim()
            });
            aState.overview = res.overview;
            deps.showToast(`组合「${titleInp.value.trim()}」关联已更新并同步`, "success");
          });
        });
        relBox.append(rForm, rSaveBtn);
      }

      parent.append(artistBox, relBox);
    }

    // ---- Tab 5: Missing Data Stats & Duplicate Comparison ----
    function renderMissingTab(parent) {
      const m = aState.overview?.missing;
      const dups = aState.overview?.duplicates || [];
      if (!m) return;

      const works = collectUniqueWorks();
      const kpis = ui("div", "admin-kpi-grid");
      const intro = ui("div", "admin-toolbar-row");
      intro.append(ui("strong", "", "立绘数据质量"),
        ui("span", "admin-hint", "按作品去重 · 点选一项打开对应清单，可逐件核对或批量编辑"));
      for (const [key, label, matches] of workQueues) {
        const count = works.filter(matches).length;
        const button = ui("button", "admin-kpi");
        button.append(ui("strong", "", String(count)), ui("span", "", label));
        button.disabled = !count;
        button.dataset.queue = key;
        button.onclick = () => {
          aState.activeTab = "batch";
          aState.batchQueue = key;
          render();
        };
        kpis.append(button);
      }
      const note = ui("p", "admin-hint", "未标服装含头像和群像，按实际画面补充。本站自制作品无需外链。");
      parent.append(intro, kpis, note);
      const listBox = ui("div", "admin-subcard");
      listBox.append(ui("h4", "", "待核实作品 · " + m.needsReviewWorks.length));
      for (const item of m.needsReviewWorks) {
        const btn = ui("button", "text-link-btn", item.label + " · " + item.reason);
        btn.onclick = () => editWork(item.workId);
        listBox.append(btn);
      }
      listBox.append(ui("p", "admin-hint", "角色资料 · 无透明立绘 " + m.missingCutout.length +
        " 组 · 缺外貌说明 " + m.missingAppearance.length + " 组 · 缺性格说明 " + m.missingPersonality.length + " 组"));

      const dupBox = document.createElement("div");
      dupBox.className = "admin-subcard";
      const dh = document.createElement("h4");
      dh.textContent = `重复图片对照区（${dups.length} 项）`;
      dupBox.appendChild(dh);
      if (!dups.length) {
        const p = document.createElement("p");
        p.className = "admin-hint";
        p.textContent = "当前 inbox_duplicates/ 为空，没有待对照的重复图片。";
        dupBox.appendChild(p);
      } else {
        const openInboxBtn = document.createElement("button");
        openInboxBtn.type = "button";
        openInboxBtn.className = "action-btn";
        openInboxBtn.textContent = "前往收件箱并排对照重复图";
        openInboxBtn.addEventListener("click", () => deps.openInbox());
        dupBox.appendChild(openInboxBtn);
      }

      parent.append(listBox, dupBox);
    }

    // ---- Tab 6: Auto Backups & Restore ----
    function renderBackupsTab(parent) {
      const backups = aState.overview?.backups || [];
      const bar = document.createElement("div");
      bar.className = "admin-toolbar-row";
      const reasonInp = document.createElement("input");
      reasonInp.className = "admin-input";
      reasonInp.placeholder = "手动备份备注（可选，如 before-edit）";
      const createBtn = document.createElement("button");
      createBtn.type = "button";
      createBtn.className = "action-btn admin-primary-btn";
      createBtn.textContent = "立即创建快照备份";
      createBtn.disabled = !canWrite();
      createBtn.addEventListener("click", async () => {
        createBtn.disabled = true;
        try {
          const res = await apiJson("/api/admin/backup", "POST", { reason: reasonInp.value.trim() || "manual" });
          aState.overview.backups = res.backups;
          deps.showToast(`已创建快照备份：${res.backup.filename}`, "success");
          render();
        } catch (err) {
          deps.showToast(`备份失败：${err.message}`, "error");
        } finally {
          createBtn.disabled = false;
        }
      });
      bar.append(reasonInp, createBtn);
      parent.appendChild(bar);

      const list = document.createElement("div");
      list.className = "admin-backup-list";
      for (const b of backups) {
        const row = document.createElement("div");
        row.className = "admin-backup-row";
        const info = document.createElement("div");
        const strong = document.createElement("strong");
        strong.textContent = b.filename;
        const meta = document.createElement("span");
        meta.className = "admin-hint";
        meta.textContent = `${(b.bytes / 1024).toFixed(1)} KB · ${new Date(b.modifiedAt).toLocaleString("zh-CN")}${b.reason ? " · " + b.reason : ""}`;
        info.append(strong, meta);

        const restoreBtn = document.createElement("button");
        restoreBtn.type = "button";
        restoreBtn.className = "action-btn";
        restoreBtn.textContent = "恢复此快照";
        restoreBtn.disabled = !canWrite();
        restoreBtn.addEventListener("click", () => {
          openDiffPreview(`恢复备份 ${b.filename}`, [
            { field: "操作", before: "当前 data/characters.json 与人工账本", after: `恢复至 ${b.filename}（恢复前会自动先做防误操作安全备份）` }
          ], async () => {
            const res = await apiJson("/api/admin/restore", "POST", { filename: b.filename });
            aState.overview = res.overview;
            deps.showToast(`已恢复至 ${b.filename} 并重新同步`, "success");
          });
        });
        row.append(info, restoreBtn);
        list.appendChild(row);
      }
      parent.appendChild(list);
    }

    // ---- Tab 7: Data Integrity Check ----
    function renderIntegrityTab(parent) {
      const bar = document.createElement("div");
      bar.className = "admin-toolbar-row";
      const runBtn = document.createElement("button");
      runBtn.type = "button";
      runBtn.className = "action-btn admin-primary-btn";
      runBtn.textContent = "运行全量数据完整性检查 (check_atlas.mjs)";
      runBtn.disabled = !canWrite();
      runBtn.addEventListener("click", async () => {
        runBtn.disabled = true;
        runBtn.textContent = "检查中...";
        try {
          const res = await fetch("/api/admin/integrity-check", { method: "POST" });
          aState.integrityOutput = await res.json();
          deps.showToast(aState.integrityOutput.ok ? "数据完整性检查全部通过" : "检测到数据问题，请查看下方详情", aState.integrityOutput.ok ? "success" : "error");
        } catch (err) {
          aState.integrityOutput = { ok: false, stderr: err.message };
        } finally {
          render();
        }
      });
      bar.appendChild(runBtn);
      parent.appendChild(bar);

      if (aState.integrityOutput) {
        const pre = document.createElement("pre");
        pre.className = "admin-integrity-log " + (aState.integrityOutput.ok ? "is-ok" : "is-fail");
        pre.textContent = [
          `检查时间：${aState.integrityOutput.checkedAt || ""}`,
          `状态：${aState.integrityOutput.ok ? "PASS（全部通过）" : "FAIL（存在问题）"}`,
          aState.integrityOutput.stdout || "",
          aState.integrityOutput.stderr || ""
        ].filter(Boolean).join("\n");
        parent.appendChild(pre);
      }
    }

    function render() {
      if (panelEl.hidden) return;
      tabsEl.replaceChildren();
      const tabDefs = [
        ["missing", "数据质量"],
        ["character", "角色 · 默认图 · 形态树"],
        ["work", "作品分类 · 标签 · 出处"],
        ["batch", "批量编辑"],
        ["artists", "画师与角色关联"],
        ["backups", "自动备份与恢复"],
        ["integrity", "数据完整性检查"]
      ];
      for (const [k, label] of tabDefs) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = aState.activeTab === k ? "active" : "";
        btn.textContent = label;
        btn.addEventListener("click", () => {
          aState.activeTab = k;
          aState.pendingDiff = null;
          render();
        });
        tabsEl.appendChild(btn);
      }

      bodyEl.replaceChildren();
      if (!deps.isOnline()) {
        const p = document.createElement("p");
        p.className = "admin-hint";
        p.textContent = "离线或公开发布模式下仅支持只读预览。请在本机运行「启动AI娘图谱.bat」或 npm run serve 后访问 http://127.0.0.1:8765/cutout-check.html 使用完整管理工作台。";
        bodyEl.appendChild(p);
        return;
      }
      if (aState.loading || !aState.overview) {
        const p = document.createElement("p");
        p.className = "admin-hint";
        p.textContent = "正在加载实时图谱数据与人工覆盖账本...";
        bodyEl.appendChild(p);
        return;
      }

      if (aState.pendingDiff) return renderDiffBanner(bodyEl);

      if (aState.activeTab === "character") renderCharacterTab(bodyEl);
      else if (aState.activeTab === "work") renderWorkTab(bodyEl);
      else if (aState.activeTab === "batch") renderBatchTab(bodyEl);
      else if (aState.activeTab === "artists") renderArtistsAndRelationsTab(bodyEl);
      else if (aState.activeTab === "missing") renderMissingTab(bodyEl);
      else if (aState.activeTab === "backups") renderBackupsTab(bodyEl);
      else if (aState.activeTab === "integrity") renderIntegrityTab(bodyEl);
    }

    function toggle(opening) {
      panelEl.hidden = !opening;
      toggleBtn.classList.toggle("is-active", opening);
      toggleBtn.setAttribute("aria-expanded", String(opening));
      if (opening) {
        alignPanel(panelEl);
        loadOverview();
      }
    }

    toggleBtn.addEventListener("click", () => toggle(panelEl.hidden));
    closeBtn?.addEventListener("click", () => toggle(false));
    refreshBtn?.addEventListener("click", () => loadOverview());

    let lastAvailability = "";
    return {
      updateAvailability() {
        const mode = !deps.isOnline() ? "offline" : canWrite() ? "write" : "read";
        if (mode === lastAvailability) return;
        lastAvailability = mode;
        toggleBtn.disabled = !deps.isOnline() && panelEl.hidden;
        if (!panelEl.hidden) render();
      },
      toggle,
      loadOverview
    };
  }

  window.AtlasAdminWorkbench = {
    createAdminWorkbench
  };
})();
