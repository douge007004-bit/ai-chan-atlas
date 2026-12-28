(function () {
  "use strict";

  const RELATION_TYPES = [
    {
      key: "cp",
      label: "CP 关系",
      color: "#e11d48",
      dash: "",
      width: 2.6,
      defaultOn: true
    },
    {
      key: "model_branch",
      label: "模型分支",
      color: "#7c3aed",
      dash: "6 3",
      width: 2.2,
      defaultOn: true
    },
    {
      key: "same_family",
      label: "同模型家族",
      color: "#0891b2",
      dash: "",
      width: 1.8,
      defaultOn: true
    },
    {
      key: "same_company",
      label: "同厂商",
      color: "#2563eb",
      dash: "",
      width: 1.4,
      defaultOn: false
    },
    {
      key: "co_appearance",
      label: "共同出镜",
      color: "#059669",
      dash: "3 3",
      width: 1.5,
      defaultOn: false
    },
    {
      key: "derived_design",
      label: "衍生设计",
      color: "#ea580c",
      dash: "8 4",
      width: 1.9,
      defaultOn: true
    },
    {
      key: "same_artist",
      label: "同原设画师",
      color: "#d97706",
      dash: "4 3 1 3",
      width: 1.3,
      defaultOn: false
    }
  ];

  const REL_MAP = new Map(RELATION_TYPES.map(r => [r.key, r]));

  const SOURCE_KINDS = {
    canon: "原作者设定",
    fanart: "社区二创",
    coappear: "普通共同出镜"
  };

  // Explicit model-branch lineage links strictly grounded in real AI model & character lineage.
  const EXPLICIT_BRANCH_PAIRS = [
    ["gpt", "codex", "ChatGPT 龙娘家族衍生出机械龙娘 Codex 搭档分支"],
    ["gpt", "vera", "同属 ZipZipPipe 龙娘谱系，薇拉塔希顿为银龙分支"],
    ["gemini", "gemma", "同属 Google 猫娘谱系，Gemma 为开源轻量化分支"],
    ["gemini", "nano-banana", "Google 图像生成分支 Nano Banana 娘"],
    ["gemini", "antigravity", "Google 开发工具反重力虹彩猫娘，与 Gemini 家族共享星芒猫娘特征"],
    ["doubao", "seed", "字节跳动豆包与 Seed 幕后模型分支"],
    ["seed", "seedance", "字节跳动 Seed 体系视频生成分支 Seedance"],
    ["qwen", "wan", "阿里通义千问与通义万相多模态分支"],
    ["nvidia", "nemotron", "NVIDIA 硬件主形象与 Nemotron 模型分支"],
    ["windows", "azure", "微软桌面与云端架构姐妹分支"],
    ["windows", "copilot", "微软生态 Copilot 双子分支"]
  ];

  const ZZP_RE = /zipzippipe/i;
  const FUZHU_RE = /甶丶/;

  function normalizeCompany(dev = "") {
    const s = String(dev || "").trim();
    if (!s) return "";
    if (/Google/i.test(s)) return "Google";
    if (/OpenAI/i.test(s)) return "OpenAI";
    if (/Anthropic/i.test(s)) return "Anthropic";
    if (/ByteDance|字节/i.test(s)) return "字节跳动";
    if (/Alibaba|阿里|通义/i.test(s)) return "阿里巴巴";
    if (/Microsoft|微软/i.test(s)) return "Microsoft";
    if (/NVIDIA/i.test(s)) return "NVIDIA";
    if (/Meta/i.test(s)) return "Meta";
    if (/DeepSeek|深度求索/i.test(s)) return "DeepSeek";
    if (/智谱|Zhipu/i.test(s)) return "智谱 AI";
    if (/月之暗面|Moonshot/i.test(s)) return "月之暗面";
    if (/xAI/i.test(s)) return "xAI";
    return s;
  }

  function buildGraphData(data) {
    const characters = data.characters || [];
    const charById = new Map(characters.map(c => [c.id, c]));
    const edgeMap = new Map();

    function addEdge(aId, bId, type, sourceKind, summary, workItem = null) {
      if (!aId || !bId || aId === bId || !charById.has(aId) || !charById.has(bId)) return;
      const [u, v] = aId < bId ? [aId, bId] : [bId, aId];
      const key = `${u}|${v}|${type}`;
      if (!edgeMap.has(key)) {
        edgeMap.set(key, {
          id: key,
          source: u,
          target: v,
          type,
          sourceKind, // canon | fanart | coappear
          summaries: new Set(),
          works: []
        });
      }
      const edge = edgeMap.get(key);
      if (summary) edge.summaries.add(summary);
      // Elevate sourceKind if canon exists alongside coappear
      if (sourceKind === "canon" && edge.sourceKind !== "canon") edge.sourceKind = "canon";
      if (workItem && !edge.works.some(w => w.id === workItem.id && w.kind === workItem.kind)) {
        edge.works.push(workItem);
      }
    }

    // 1. Explicit model branches
    for (const [a, b, desc] of EXPLICIT_BRANCH_PAIRS) {
      addEdge(a, b, "model_branch", "canon", desc);
    }

    // 2. Same company & same family (chain/hub inside group to avoid O(n^2) clutter)
    const byCompany = new Map();
    const byLineage = new Map();
    const byArtist = new Map();
    for (const c of characters) {
      const comp = normalizeCompany(c.developer);
      if (comp && !/开源|社区|独立|未知/.test(comp)) {
        if (!byCompany.has(comp)) byCompany.set(comp, []);
        byCompany.get(comp).push(c);
      }
      if (c.lineage) {
        if (!byLineage.has(c.lineage)) byLineage.set(c.lineage, []);
        byLineage.get(c.lineage).push(c);
      }
      const artist = ZZP_RE.test(c.creator || "") ? "ZipZipPipe"
        : FUZHU_RE.test(c.creator || "") ? "甶丶" : "";
      if (artist) {
        if (!byArtist.has(artist)) byArtist.set(artist, []);
        byArtist.get(artist).push(c);
      }
    }

    for (const [comp, list] of byCompany) {
      if (list.length < 2) continue;
      const hub = [...list].sort((a, b) => (b.variants?.length || 0) - (a.variants?.length || 0))[0];
      for (const peer of list) {
        if (peer.id !== hub.id) addEdge(hub.id, peer.id, "same_company", "canon", `同属 ${comp} 生态`);
      }
    }

    const coreLineages = new Set(["龙娘谱系", "猫娘谱系", "鲸鱼娘谱系", "云与基础设施"]);
    for (const [lin, list] of byLineage) {
      if (list.length < 2) continue;
      if (coreLineages.has(lin) || list.length <= 6) {
        const hub = [...list].sort((a, b) => (b.variants?.length || 0) - (a.variants?.length || 0))[0];
        for (const peer of list) {
          if (peer.id !== hub.id) addEdge(hub.id, peer.id, "same_family", "canon", `同属「${lin}」`);
        }
      }
    }

    // Same artist edges (connect within same category to keep visual clarity when toggled ON)
    for (const [artist, list] of byArtist) {
      const byCat = new Map();
      for (const c of list) {
        const ck = c.category || "other";
        if (!byCat.has(ck)) byCat.set(ck, []);
        byCat.get(ck).push(c);
      }
      for (const group of byCat.values()) {
        if (group.length < 2) continue;
        const hub = [...group].sort((a, b) => (b.variants?.length || 0) - (a.variants?.length || 0))[0];
        for (const peer of group) {
          if (peer.id !== hub.id) addEdge(hub.id, peer.id, "same_artist", "canon", `同为 ${artist} 原设角色`);
        }
      }
    }

    // 3. Couples (CP vs family/group co-appearance)
    for (const cp of data.couples || []) {
      const members = (cp.members || cp.characters || []).filter(id => charById.has(id));
      if (members.length < 2) continue;
      const isZzp = ZZP_RE.test(cp.creator || "");
      const isFuzhuDeriv = /衍生绘制/.test(cp.creator || "");
      const isDuoCp = members.length === 2 || /CP/i.test(cp.title || "") || /CP/i.test(cp.tag || "");
      const workRef = {
        kind: "couple",
        id: cp.id,
        title: cp.title,
        subtitle: cp.subtitle || cp.creator || "",
        creator: cp.creator || "",
        file: cp.images?.[0] || "",
        thumbFile: cp.thumbFiles?.[0] || cp.thumbFile || "",
        item: cp
      };

      for (let i = 0; i < members.length; i++) {
        for (let j = i + 1; j < members.length; j++) {
          if (isFuzhuDeriv) {
            addEdge(members[i], members[j], "derived_design", "fanart", cp.title, workRef);
          } else if (isDuoCp) {
            addEdge(members[i], members[j], "cp", isZzp ? "canon" : "fanart", cp.title, workRef);
          } else {
            addEdge(members[i], members[j], "co_appearance", "coappear", cp.title, workRef);
          }
        }
      }
    }

    // 4. Shared character variants (milestone group art / duo illustrations / derived sets)
    const fileToChars = new Map();
    for (const c of characters) {
      for (const v of c.variants || []) {
        if (!v.file) continue;
        if (!fileToChars.has(v.file)) fileToChars.set(v.file, { variant: v, chars: [] });
        const rec = fileToChars.get(v.file);
        if (!rec.chars.includes(c.id)) rec.chars.push(c.id);
      }
    }
    for (const [file, rec] of fileToChars) {
      if (rec.chars.length < 2 || rec.chars.length > 8) continue;
      const v = rec.variant;
      const isDeriv = /衍生绘制/.test(v.creator || "");
      const workRef = {
        kind: "variant",
        id: v.workId || file,
        title: v.label,
        subtitle: v.creator || "",
        creator: v.creator || "",
        file: v.file,
        thumbFile: v.thumbFile || "",
        variant: v
      };
      for (let i = 0; i < rec.chars.length; i++) {
        for (let j = i + 1; j < rec.chars.length; j++) {
          addEdge(
            rec.chars[i],
            rec.chars[j],
            isDeriv ? "derived_design" : "co_appearance",
            isDeriv ? "fanart" : "coappear",
            v.label,
            workRef
          );
        }
      }
    }

    // 5. Shared videos & comics co-appearances (bounded to <=5 members so big ensembles stay meaningful)
    for (const vid of data.videos || []) {
      const mems = (vid.characters || []).filter(id => charById.has(id));
      if (mems.length < 2 || mems.length > 5) continue;
      const workRef = {
        kind: "video",
        id: vid.id,
        title: vid.title,
        subtitle: vid.creator || "",
        creator: vid.creator || "",
        file: vid.file,
        thumbFile: vid.thumbFile,
        item: vid
      };
      for (let i = 0; i < mems.length; i++) {
        for (let j = i + 1; j < mems.length; j++) {
          addEdge(mems[i], mems[j], "co_appearance", "coappear", `视频：${vid.title}`, workRef);
        }
      }
    }
    for (const comic of data.comics || []) {
      const mems = (comic.characters || []).filter(id => charById.has(id));
      if (mems.length < 2 || mems.length > 5) continue;
      const workRef = {
        kind: "comic",
        id: comic.id,
        title: comic.title,
        subtitle: comic.creator || "",
        creator: comic.creator || "",
        file: comic.cover || comic.pages?.[0]?.file || "",
        thumbFile: comic.coverThumb || comic.pages?.[0]?.thumbFile || "",
        item: comic
      };
      for (let i = 0; i < mems.length; i++) {
        for (let j = i + 1; j < mems.length; j++) {
          addEdge(mems[i], mems[j], "co_appearance", "fanart", `漫画：${comic.title}`, workRef);
        }
      }
    }

    // Clustered spatial layout grouped by ecosystem/family so 72 nodes stay readable with zero label collisions.
    const W = 1480;
    const H = 960;
    const clustersDef = [
      { id: "core", title: "核心主力 AI 娘", cx: 740, cy: 465, rx: 195, ry: 145, color: "#2563eb" },
      { id: "google", title: "Google / 猫娘生态", cx: 300, cy: 235, rx: 160, ry: 115, color: "#7c3aed" },
      { id: "openai", title: "OpenAI / 龙娘与对话系", cx: 1185, cy: 235, rx: 165, ry: 115, color: "#0891b2" },
      { id: "cn-llm", title: "国产大模型家族", cx: 295, cy: 710, rx: 205, ry: 150, color: "#059669" },
      { id: "devtools", title: "编程工具与 Agent", cx: 1180, cy: 705, rx: 205, ry: 150, color: "#d97706" },
      { id: "multimodal", title: "多模态与创意生成", cx: 740, cy: 145, rx: 235, ry: 85, color: "#db2777" },
      { id: "infra", title: "开源基础设施与国际模型", cx: 740, cy: 825, rx: 255, ry: 95, color: "#4f46e5" }
    ];

    const coreSet = new Set(["deepseek", "gpt", "claude", "gemini", "kimi", "glm", "qwen", "grok", "minimax"]);
    const clusterBuckets = new Map(clustersDef.map(c => [c.id, []]));

    for (const ch of characters) {
      if (coreSet.has(ch.id)) {
        clusterBuckets.get("core").push(ch);
      } else if (/Google/i.test(ch.developer || "") || ch.lineage === "猫娘谱系") {
        clusterBuckets.get("google").push(ch);
      } else if (/OpenAI|Anthropic/i.test(ch.developer || "") || ch.lineage === "龙娘谱系") {
        clusterBuckets.get("openai").push(ch);
      } else if (ch.category === "multimodal") {
        clusterBuckets.get("multimodal").push(ch);
      } else if (ch.category === "dev-tools" && !/云与基础设施/.test(ch.lineage || "")) {
        clusterBuckets.get("devtools").push(ch);
      } else if (/云与基础设施/.test(ch.lineage || "") || /Microsoft|NVIDIA|Meta|Amazon|Cloudflare|Linux|Docker|Mistral|xAI|Nous|Perplexity/i.test(ch.developer || "")) {
        clusterBuckets.get("infra").push(ch);
      } else {
        clusterBuckets.get("cn-llm").push(ch);
      }
    }

    const nodes = new Map();
    const clusterHalos = [];
    for (const cl of clustersDef) {
      const list = (clusterBuckets.get(cl.id) || []).sort((a, b) => (b.variants?.length || 0) - (a.variants?.length || 0));
      if (!list.length) continue;
      clusterHalos.push({ ...cl, count: list.length });
      if (cl.id === "core") {
        list.forEach((ch, idx) => {
          const angle = (idx / list.length) * Math.PI * 2 - Math.PI / 2;
          nodes.set(ch.id, {
            id: ch.id,
            char: ch,
            cluster: cl.id,
            x: cl.cx + Math.cos(angle) * cl.rx,
            y: cl.cy + Math.sin(angle) * cl.ry,
            r: 26,
            tier: "core"
          });
        });
      } else {
        // Place cluster members neatly across inner/outer elliptical rings inside their cluster zone
        const innerMax = Math.min(list.length, 6);
        list.forEach((ch, idx) => {
          const isInner = list.length <= 7 || idx < innerMax;
          const ringIdx = isInner ? idx : idx - innerMax;
          const ringTotal = isInner ? (list.length <= 7 ? list.length : innerMax) : (list.length - innerMax);
          const scaleFactor = list.length <= 7 ? 0.76 : (isInner ? 0.48 : 0.96);
          const angle = (ringIdx / Math.max(1, ringTotal)) * Math.PI * 2 - Math.PI / 2 + (isInner ? 0 : 0.28);
          const rx = ringTotal === 1 ? 0 : cl.rx * scaleFactor;
          const ry = ringTotal === 1 ? 0 : cl.ry * scaleFactor;
          nodes.set(ch.id, {
            id: ch.id,
            char: ch,
            cluster: cl.id,
            x: cl.cx + Math.cos(angle) * rx,
            y: cl.cy + Math.sin(angle) * ry,
            r: (ch.variants?.length || 0) >= 5 ? 21 : 17,
            tier: isInner ? "mid" : "outer"
          });
        });
      }
    }

    return {
      width: W,
      height: H,
      clusters: clusterHalos,
      nodes,
      edges: [...edgeMap.values()]
    };
  }

  function createRelationGraphController(deps) {
    const gState = {
      graph: null,
      mode: "network", // network | list
      activeTypes: new Set(RELATION_TYPES.filter(r => r.defaultOn).map(r => r.key)),
      sourceFilter: "all", // all | canon | fanart | coappear
      selectedNodeId: null,
      expandDepth: 1, // 1 | 2
      selectedEdgeId: null,
      searchQuery: "",
      scale: 0.92,
      panX: 0,
      panY: 0
    };

    function refresh(data) {
      gState.graph = buildGraphData(data);
    }

    function getVisibleEdges(allowedIds) {
      if (!gState.graph) return [];
      return gState.graph.edges.filter(e => {
        if (!allowedIds.has(e.source) || !allowedIds.has(e.target)) return false;
        if (!gState.activeTypes.has(e.type)) return false;
        if (gState.sourceFilter !== "all" && e.sourceKind !== gState.sourceFilter) return false;
        return true;
      });
    }

    function computeNeighborSet(nodeId, edges, depth) {
      const visited = new Set([nodeId]);
      let frontier = new Set([nodeId]);
      for (let d = 0; d < depth; d++) {
        const next = new Set();
        for (const e of edges) {
          if (frontier.has(e.source) && !visited.has(e.target)) {
            visited.add(e.target);
            next.add(e.target);
          } else if (frontier.has(e.target) && !visited.has(e.source)) {
            visited.add(e.source);
            next.add(e.source);
          }
        }
        frontier = next;
      }
      return visited;
    }

    function renderInto(container, filteredCharacters, renderLegacyListFn) {
      if (!container || !gState.graph) return;
      container.replaceChildren();

      // Mode bar (Interactive Network vs Classic Lineage Columns)
      const topSwitch = document.createElement("div");
      topSwitch.className = "graph-mode-bar";

      const modeSeg = document.createElement("div");
      modeSeg.className = "segmented segmented-compact";
      modeSeg.setAttribute("role", "tablist");
      for (const [k, label] of [["network", "交互式关系网络"], ["list", "谱系分栏清单"]]) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "segmented-item" + (gState.mode === k ? " is-active" : "");
        btn.setAttribute("role", "tab");
        btn.setAttribute("aria-selected", String(gState.mode === k));
        btn.textContent = label;
        btn.addEventListener("click", () => {
          if (gState.mode === k) return;
          gState.mode = k;
          renderInto(container, filteredCharacters, renderLegacyListFn);
        });
        modeSeg.appendChild(btn);
      }
      topSwitch.appendChild(modeSeg);
      container.appendChild(topSwitch);

      if (gState.mode === "list") {
        const listWrap = document.createElement("div");
        renderLegacyListFn(listWrap, filteredCharacters);
        container.appendChild(listWrap);
        return;
      }

      const allowedIds = new Set(filteredCharacters.map(c => c.id));
      const visibleEdges = getVisibleEdges(allowedIds);
      const focusNeighbors = gState.selectedNodeId && allowedIds.has(gState.selectedNodeId)
        ? computeNeighborSet(gState.selectedNodeId, visibleEdges, gState.expandDepth)
        : null;

      // Controls bar: search locate, relation type filters, source filter, zoom tools
      const controls = document.createElement("div");
      controls.className = "graph-controls";

      const locateForm = document.createElement("div");
      locateForm.className = "graph-locate-box";
      const locateInput = document.createElement("input");
      locateInput.type = "search";
      locateInput.className = "graph-locate-input";
      locateInput.placeholder = "搜索定位角色节点（如 Gemini、DeepSeek）";
      locateInput.value = gState.searchQuery;
      locateInput.setAttribute("aria-label", "搜索定位关系图谱节点");
      const locateBtn = document.createElement("button");
      locateBtn.type = "button";
      locateBtn.className = "artworks-toggle-btn";
      locateBtn.textContent = "定位";

      const doLocate = () => {
        const q = deps.normalizeTerm(locateInput.value);
        gState.searchQuery = locateInput.value;
        if (!q) {
          gState.selectedNodeId = null;
          gState.selectedEdgeId = null;
          renderInto(container, filteredCharacters, renderLegacyListFn);
          return;
        }
        const hit = filteredCharacters.find(c =>
          [c.id, c.name, ...(c.aliases || [])].some(s => deps.normalizeTerm(s).includes(q))
        );
        if (hit) {
          gState.selectedNodeId = hit.id;
          gState.selectedEdgeId = null;
          const node = gState.graph.nodes.get(hit.id);
          if (node) {
            gState.scale = 1.25;
            gState.panX = (gState.graph.width / 2 - node.x) * gState.scale;
            gState.panY = (gState.graph.height / 2 - node.y) * gState.scale;
          }
          renderInto(container, filteredCharacters, renderLegacyListFn);
        } else {
          deps.showToast("当前筛选范围内未找到匹配角色");
        }
      };
      locateBtn.addEventListener("click", doLocate);
      locateInput.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          doLocate();
        }
      });
      locateForm.append(locateInput, locateBtn);

      const srcSelect = document.createElement("select");
      srcSelect.className = "control-select";
      srcSelect.setAttribute("aria-label", "按关系来源性质筛选");
      for (const [v, label] of [
        ["all", "全部关系性质"],
        ["canon", "仅原作者设定"],
        ["fanart", "仅社区二创"],
        ["coappear", "仅普通共同出镜"]
      ]) {
        srcSelect.add(new Option(label, v));
      }
      srcSelect.value = gState.sourceFilter;
      srcSelect.addEventListener("change", () => {
        gState.sourceFilter = srcSelect.value;
        gState.selectedEdgeId = null;
        renderInto(container, filteredCharacters, renderLegacyListFn);
      });

      const zoomTools = document.createElement("div");
      zoomTools.className = "graph-zoom-tools";
      const zIn = document.createElement("button");
      zIn.type = "button";
      zIn.className = "artworks-toggle-btn";
      zIn.textContent = "放大 +";
      const zOut = document.createElement("button");
      zOut.type = "button";
      zOut.className = "artworks-toggle-btn";
      zOut.textContent = "缩小 −";
      const zReset = document.createElement("button");
      zReset.type = "button";
      zReset.className = "artworks-toggle-btn";
      zReset.textContent = "重置视角";
      zoomTools.append(zIn, zOut, zReset);

      controls.append(locateForm, srcSelect, zoomTools);
      container.appendChild(controls);

      // Legend / relation-type toggle chips
      const legend = document.createElement("div");
      legend.className = "graph-legend";
      for (const rel of RELATION_TYPES) {
        const active = gState.activeTypes.has(rel.key);
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "graph-legend-btn" + (active ? " is-active" : "");
        btn.setAttribute("aria-pressed", String(active));
        const swatch = document.createElement("span");
        swatch.className = "graph-legend-line";
        swatch.style.borderTopColor = rel.color;
        swatch.style.borderTopStyle = rel.dash ? "dashed" : "solid";
        const text = document.createElement("span");
        text.textContent = rel.label;
        btn.append(swatch, text);
        btn.addEventListener("click", () => {
          if (gState.activeTypes.has(rel.key)) gState.activeTypes.delete(rel.key);
          else gState.activeTypes.add(rel.key);
          gState.selectedEdgeId = null;
          renderInto(container, filteredCharacters, renderLegacyListFn);
        });
        legend.appendChild(btn);
      }
      container.appendChild(legend);

      // Split shell: interactive SVG stage + Inspector panel
      const shell = document.createElement("div");
      shell.className = "graph-shell";

      const stageWrap = document.createElement("div");
      stageWrap.className = "graph-stage-wrap";

      const svgNS = "http://www.w3.org/2000/svg";
      const svg = document.createElementNS(svgNS, "svg");
      svg.setAttribute("class", "graph-svg");
      svg.setAttribute("viewBox", `0 0 ${gState.graph.width} ${gState.graph.height}`);
      svg.setAttribute("role", "img");
      svg.setAttribute("aria-label", "AI 娘交互式角色关系图谱");

      const rootG = document.createElementNS(svgNS, "g");
      const updateViewport = () => {
        const cx = gState.graph.width / 2;
        const cy = gState.graph.height / 2;
        rootG.setAttribute(
          "transform",
          `translate(${(cx + gState.panX).toFixed(1)}, ${(cy + gState.panY).toFixed(1)}) scale(${gState.scale.toFixed(3)}) translate(${-cx}, ${-cy})`
        );
      };
      updateViewport();

      // Render subtle cluster background halos
      const defs = document.createElementNS(svgNS, "defs");
      svg.appendChild(defs);

      const clusterLayer = document.createElementNS(svgNS, "g");
      clusterLayer.setAttribute("class", "graph-cluster-layer");
      for (const cl of gState.graph.clusters || []) {
        const ell = document.createElementNS(svgNS, "ellipse");
        ell.setAttribute("cx", String(cl.cx));
        ell.setAttribute("cy", String(cl.cy));
        ell.setAttribute("rx", String(cl.rx + 36));
        ell.setAttribute("ry", String(cl.ry + 32));
        ell.setAttribute("fill", cl.color);
        ell.setAttribute("fill-opacity", "0.045");
        ell.setAttribute("stroke", cl.color);
        ell.setAttribute("stroke-opacity", "0.18");
        ell.setAttribute("stroke-dasharray", "5 5");
        ell.setAttribute("stroke-width", "1.2");

        const clLabel = document.createElementNS(svgNS, "text");
        clLabel.setAttribute("x", String(cl.cx));
        clLabel.setAttribute("y", String(cl.cy - cl.ry - 16));
        clLabel.setAttribute("text-anchor", "middle");
        clLabel.setAttribute("class", "graph-cluster-title");
        clLabel.setAttribute("fill", cl.color);
        clLabel.textContent = `${cl.title} (${cl.count})`;
        clusterLayer.append(ell, clLabel);
      }

      // Render edges first
      const edgeLayer = document.createElementNS(svgNS, "g");
      const edgeElements = [];
      for (const e of visibleEdges) {
        const nA = gState.graph.nodes.get(e.source);
        const nB = gState.graph.nodes.get(e.target);
        if (!nA || !nB) continue;
        const meta = REL_MAP.get(e.type);
        const isEdgeSelected = gState.selectedEdgeId === e.id;
        const isConnectedFocus = !focusNeighbors || (focusNeighbors.has(e.source) && focusNeighbors.has(e.target));

        const g = document.createElementNS(svgNS, "g");
        g.setAttribute("class", "graph-edge-group" + (isEdgeSelected ? " is-selected" : "") + (!isConnectedFocus ? " is-dimmed" : ""));
        g.dataset.source = e.source;
        g.dataset.target = e.target;

        // Invisible thicker hit-target line for effortless clicking
        const hitLine = document.createElementNS(svgNS, "line");
        hitLine.setAttribute("x1", String(nA.x));
        hitLine.setAttribute("y1", String(nA.y));
        hitLine.setAttribute("x2", String(nB.x));
        hitLine.setAttribute("y2", String(nB.y));
        hitLine.setAttribute("stroke", "transparent");
        hitLine.setAttribute("stroke-width", "12");
        hitLine.style.cursor = "pointer";

        const line = document.createElementNS(svgNS, "line");
        line.setAttribute("x1", String(nA.x));
        line.setAttribute("y1", String(nA.y));
        line.setAttribute("x2", String(nB.x));
        line.setAttribute("y2", String(nB.y));
        line.setAttribute("stroke", meta.color);
        line.setAttribute("stroke-width", String(isEdgeSelected ? meta.width + 1.8 : meta.width));
        if (meta.dash) line.setAttribute("stroke-dasharray", meta.dash);
        line.setAttribute("stroke-opacity", isEdgeSelected ? "1" : isConnectedFocus ? "0.75" : "0.1");

        const onSelectEdge = (ev) => {
          ev.stopPropagation();
          gState.selectedEdgeId = e.id;
          renderInto(container, filteredCharacters, renderLegacyListFn);
        };
        hitLine.addEventListener("click", onSelectEdge);
        line.addEventListener("click", onSelectEdge);
        g.append(line, hitLine);
        edgeLayer.appendChild(g);
        edgeElements.push({ g, e });
      }

      // Render nodes with circular portrait avatars + hover spotlight
      const nodeLayer = document.createElementNS(svgNS, "g");
      const nodeElements = new Map();
      const applyHoverHighlight = (hoverId) => {
        if (gState.selectedNodeId) return; // locked click focus takes precedence
        if (!hoverId) {
          for (const { g } of edgeElements) g.classList.remove("is-hover-dim", "is-hover-lit");
          for (const g of nodeElements.values()) g.classList.remove("is-hover-dim", "is-hover-lit");
          return;
        }
        const direct = new Set([hoverId]);
        for (const { g, e } of edgeElements) {
          const hit = e.source === hoverId || e.target === hoverId;
          g.classList.toggle("is-hover-lit", hit);
          g.classList.toggle("is-hover-dim", !hit);
          if (hit) {
            direct.add(e.source);
            direct.add(e.target);
          }
        }
        for (const [id, g] of nodeElements.entries()) {
          g.classList.toggle("is-hover-lit", direct.has(id));
          g.classList.toggle("is-hover-dim", !direct.has(id));
        }
      };

      for (const ch of filteredCharacters) {
        const n = gState.graph.nodes.get(ch.id);
        if (!n) continue;
        const isSelected = gState.selectedNodeId === ch.id;
        const isDim = Boolean(focusNeighbors && !focusNeighbors.has(ch.id));
        const r = isSelected ? n.r + 4 : n.r;

        const g = document.createElementNS(svgNS, "g");
        g.setAttribute("class", "graph-node" + (isSelected ? " is-selected" : "") + (isDim ? " is-dimmed" : ""));
        g.setAttribute("transform", `translate(${n.x.toFixed(1)}, ${n.y.toFixed(1)})`);
        g.setAttribute("tabindex", "0");
        g.setAttribute("role", "button");
        g.setAttribute("aria-label", `${ch.name} 关系节点`);

        const bgCircle = document.createElementNS(svgNS, "circle");
        bgCircle.setAttribute("r", String(r));
        bgCircle.setAttribute("fill", "var(--surface, #ffffff)");
        bgCircle.setAttribute("stroke", ch.accent || "#2563eb");
        bgCircle.setAttribute("stroke-width", isSelected ? "3.2" : "2.2");

        g.appendChild(bgCircle);

        const thumbSrc = ch.lead?.thumbFile || ch.lead?.cutoutFile || ch.lead?.file || "";
        if (thumbSrc) {
          const clipId = `gclip-${ch.id.replace(/[^a-zA-Z0-9_-]/g, "")}`;
          const cp = document.createElementNS(svgNS, "clipPath");
          cp.setAttribute("id", clipId);
          const cc = document.createElementNS(svgNS, "circle");
          cc.setAttribute("r", String(Math.max(8, r - 2)));
          cp.appendChild(cc);
          defs.appendChild(cp);

          const avImg = document.createElementNS(svgNS, "image");
          avImg.setAttribute("href", encodeURI(thumbSrc));
          avImg.setAttribute("x", String(-(r - 2)));
          avImg.setAttribute("y", String(-(r - 2)));
          avImg.setAttribute("width", String((r - 2) * 2));
          avImg.setAttribute("height", String((r - 2) * 2));
          avImg.setAttribute("preserveAspectRatio", "xMidYMin slice");
          avImg.setAttribute("clip-path", `url(#${clipId})`);
          g.appendChild(avImg);
        } else {
          const coreDot = document.createElementNS(svgNS, "circle");
          coreDot.setAttribute("r", String(Math.max(6, Math.round(r * 0.36))));
          coreDot.setAttribute("fill", ch.accent || "#2563eb");
          g.appendChild(coreDot);
        }

        const label = document.createElementNS(svgNS, "text");
        label.setAttribute("y", String(r + 14));
        label.setAttribute("text-anchor", "middle");
        label.setAttribute("class", "graph-node-label");
        label.textContent = ch.name.replace(/娘家族$|娘$/, "");

        const selectNode = (ev) => {
          ev.stopPropagation();
          gState.selectedNodeId = isSelected ? null : ch.id;
          gState.selectedEdgeId = null;
          renderInto(container, filteredCharacters, renderLegacyListFn);
        };
        g.addEventListener("click", selectNode);
        g.addEventListener("dblclick", (ev) => {
          ev.stopPropagation();
          deps.openCharacterPage(ch);
        });
        g.addEventListener("pointerenter", () => applyHoverHighlight(ch.id));
        g.addEventListener("pointerleave", () => applyHoverHighlight(null));
        g.addEventListener("keydown", (ev) => {
          if (ev.key === "Enter" || ev.key === " ") {
            ev.preventDefault();
            selectNode(ev);
          }
        });
        g.appendChild(label);
        nodeLayer.appendChild(g);
        nodeElements.set(ch.id, g);
      }

      rootG.append(clusterLayer, edgeLayer, nodeLayer);
      svg.appendChild(rootG);

      // Click empty canvas background to exit focus cleanly (distinguish click vs drag)
      let panning = false;
      let didDrag = false;
      let sx = 0, sy = 0, basePanX = 0, basePanY = 0;
      svg.addEventListener("wheel", (e) => {
        e.preventDefault();
        const factor = e.deltaY < 0 ? 1.14 : 1 / 1.14;
        gState.scale = Math.min(2.6, Math.max(0.4, gState.scale * factor));
        updateViewport();
      }, { passive: false });
      svg.addEventListener("pointerdown", (e) => {
        if (e.target.closest(".graph-node, .graph-edge-group")) return;
        panning = true;
        didDrag = false;
        sx = e.clientX;
        sy = e.clientY;
        basePanX = gState.panX;
        basePanY = gState.panY;
        svg.setPointerCapture?.(e.pointerId);
        stageWrap.classList.add("is-panning");
      });
      svg.addEventListener("pointermove", (e) => {
        if (!panning) return;
        if (Math.hypot(e.clientX - sx, e.clientY - sy) > 5) didDrag = true;
        const rect = svg.getBoundingClientRect();
        const scaleRatio = rect.width ? gState.graph.width / rect.width : 1;
        gState.panX = basePanX + (e.clientX - sx) * scaleRatio;
        gState.panY = basePanY + (e.clientY - sy) * scaleRatio;
        updateViewport();
      });
      const stopPan = () => {
        if (!panning) return;
        panning = false;
        stageWrap.classList.remove("is-panning");
        if (!didDrag && (gState.selectedNodeId || gState.selectedEdgeId)) {
          gState.selectedNodeId = null;
          gState.selectedEdgeId = null;
          renderInto(container, filteredCharacters, renderLegacyListFn);
        }
      };
      svg.addEventListener("pointerup", stopPan);
      svg.addEventListener("pointercancel", stopPan);

      zIn.addEventListener("click", () => {
        gState.scale = Math.min(2.6, gState.scale * 1.22);
        updateViewport();
      });
      zOut.addEventListener("click", () => {
        gState.scale = Math.max(0.4, gState.scale / 1.22);
        updateViewport();
      });
      zReset.addEventListener("click", () => {
        gState.scale = 0.92;
        gState.panX = 0;
        gState.panY = 0;
        gState.selectedNodeId = null;
        gState.selectedEdgeId = null;
        gState.searchQuery = "";
        renderInto(container, filteredCharacters, renderLegacyListFn);
      });

      stageWrap.appendChild(svg);

      // Right-hand inspector panel (for selected edge or selected node or summary guide)
      const inspector = document.createElement("aside");
      inspector.className = "graph-inspector";
      renderInspector(inspector, visibleEdges, filteredCharacters, container, renderLegacyListFn);

      shell.append(stageWrap, inspector);
      container.appendChild(shell);
    }

    function renderInspector(panel, visibleEdges, filteredCharacters, rootContainer, renderLegacyListFn) {
      panel.replaceChildren();
      const selectedEdge = gState.selectedEdgeId
        ? visibleEdges.find(e => e.id === gState.selectedEdgeId)
        : null;

      if (selectedEdge) {
        const meta = REL_MAP.get(selectedEdge.type);
        const charA = gState.graph.nodes.get(selectedEdge.source)?.char;
        const charB = gState.graph.nodes.get(selectedEdge.target)?.char;

        const h3 = document.createElement("h3");
        h3.textContent = `${charA?.name || ""} × ${charB?.name || ""}`;

        const badgeRow = document.createElement("div");
        badgeRow.className = "graph-inspector-badges";
        const typeTag = document.createElement("span");
        typeTag.className = "graph-rel-pill";
        typeTag.style.borderColor = meta.color;
        typeTag.style.color = meta.color;
        typeTag.textContent = meta.label;
        const srcTag = document.createElement("span");
        srcTag.className = "graph-src-pill is-" + selectedEdge.sourceKind;
        srcTag.textContent = SOURCE_KINDS[selectedEdge.sourceKind] || "关系记录";
        badgeRow.append(typeTag, srcTag);

        const summaryList = document.createElement("p");
        summaryList.className = "graph-inspector-desc";
        summaryList.textContent = [...selectedEdge.summaries].slice(0, 4).join("；") || "关联角色关系记录";

        const charLinks = document.createElement("div");
        charLinks.className = "graph-inspector-actions";
        for (const ch of [charA, charB].filter(Boolean)) {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "artworks-toggle-btn";
          btn.textContent = `打开 ${ch.name} 详情页`;
          btn.addEventListener("click", () => deps.openCharacterPage(ch));
          charLinks.appendChild(btn);
        }

        panel.append(h3, badgeRow, summaryList, charLinks);

        if (selectedEdge.works.length) {
          const wh = document.createElement("h4");
          wh.textContent = `关联作品（${selectedEdge.works.length}）`;
          panel.appendChild(wh);

          const wList = document.createElement("div");
          wList.className = "graph-edge-works";
          for (const w of selectedEdge.works) {
            const card = document.createElement("button");
            card.type = "button";
            card.className = "graph-work-row";
            const img = document.createElement("img");
            img.alt = w.title;
            img.loading = "lazy";
            deps.applyImageFallback(img, { file: w.file, thumbFile: w.thumbFile }, false, true);
            const info = document.createElement("div");
            const t = document.createElement("strong");
            t.textContent = w.title;
            const s = document.createElement("span");
            s.textContent = w.creator || w.subtitle || "";
            info.append(t, s);
            card.append(img, info);
            card.addEventListener("click", () => deps.openEdgeWork(w));
            wList.appendChild(card);
          }
          panel.appendChild(wList);
        }
        return;
      }

      if (gState.selectedNodeId && gState.graph.nodes.has(gState.selectedNodeId)) {
        const ch = gState.graph.nodes.get(gState.selectedNodeId).char;
        const rels = visibleEdges.filter(e => e.source === ch.id || e.target === ch.id);

        const head = document.createElement("div");
        head.className = "graph-node-inspector-head";
        if (ch.lead) {
          const img = document.createElement("img");
          img.className = ch.lead.cutoutFile ? "is-cutout" : "";
          img.alt = ch.name;
          deps.applyImageFallback(img, ch.lead, true, true);
          head.appendChild(img);
        }
        const meta = document.createElement("div");
        const h3 = document.createElement("h3");
        h3.textContent = ch.name;
        const sub = document.createElement("p");
        sub.className = "graph-inspector-desc";
        sub.textContent = `${ch.developer} · ${ch.lineage} · ${rels.length} 条当前可见关系`;
        meta.append(h3, sub);
        head.appendChild(meta);

        const acts = document.createElement("div");
        acts.className = "graph-inspector-actions";
        const detailBtn = document.createElement("button");
        detailBtn.type = "button";
        detailBtn.className = "primary-action-btn";
        detailBtn.textContent = "进入完整角色页";
        detailBtn.addEventListener("click", () => deps.openCharacterPage(ch));

        const depthBtn = document.createElement("button");
        depthBtn.type = "button";
        depthBtn.className = "artworks-toggle-btn";
        depthBtn.textContent = gState.expandDepth === 1 ? "展开二级关系" : "收回到一级关系";
        depthBtn.addEventListener("click", () => {
          gState.expandDepth = gState.expandDepth === 1 ? 2 : 1;
          renderInto(rootContainer, filteredCharacters, renderLegacyListFn);
        });
        acts.append(detailBtn, depthBtn);

        panel.append(head, acts);

        const list = document.createElement("div");
        list.className = "graph-rel-list";
        for (const e of rels.slice(0, 18)) {
          const peerId = e.source === ch.id ? e.target : e.source;
          const peer = gState.graph.nodes.get(peerId)?.char;
          if (!peer) continue;
          const rMeta = REL_MAP.get(e.type);
          const row = document.createElement("button");
          row.type = "button";
          row.className = "graph-rel-item";
          const nameSpan = document.createElement("strong");
          nameSpan.textContent = peer.name;
          const tagSpan = document.createElement("span");
          tagSpan.style.color = rMeta.color;
          tagSpan.textContent = `${rMeta.label} · ${SOURCE_KINDS[e.sourceKind]}`;
          row.append(nameSpan, tagSpan);
          row.addEventListener("click", () => {
            gState.selectedEdgeId = e.id;
            renderInto(rootContainer, filteredCharacters, renderLegacyListFn);
          });
          list.appendChild(row);
        }
        panel.appendChild(list);
        return;
      }

      // Default overview instructions & counts
      const h3 = document.createElement("h3");
      h3.textContent = "关系图谱导览";
      const p1 = document.createElement("p");
      p1.className = "graph-inspector-desc";
      p1.textContent = `当前画布显示 ${filteredCharacters.length} 位角色节点与 ${visibleEdges.length} 条关系连线。滚轮缩放、拖动画布，点击节点聚焦关系网，点击任意连线可查看对应共同出镜作品与来源性质。`;
      const counts = document.createElement("ul");
      counts.className = "graph-source-stats";
      for (const [k, label] of Object.entries(SOURCE_KINDS)) {
        const n = visibleEdges.filter(e => e.sourceKind === k).length;
        const li = document.createElement("li");
        li.textContent = `${label}：${n} 条连线`;
        counts.appendChild(li);
      }
      panel.append(h3, p1, counts);
    }

    return {
      state: gState,
      refresh,
      renderInto
    };
  }

  window.AtlasRelationGraph = {
    createRelationGraphController,
    RELATION_TYPES
  };
})();
