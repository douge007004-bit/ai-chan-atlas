import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { applyTaxonomy, stableWorkId } from "./taxonomy_engine.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

function loadBrowserModule(relPath, sandboxWindow = {}) {
  const code = fs.readFileSync(path.join(ROOT, relPath), "utf8");
  const ctx = {
    window: sandboxWindow,
    document: sandboxWindow.document || {},
    localStorage: sandboxWindow.localStorage,
    sessionStorage: sandboxWindow.sessionStorage,
    confirm: sandboxWindow.confirm,
    CSS: { escape: (s) => String(s) },
    Option: function Option(text, value) { return { text, value }; },
    URLSearchParams,
    Set,
    Map,
    Array,
    Object,
    String,
    Number,
    Boolean,
    Math,
    Date,
    JSON,
    RegExp,
    console
  };
  ctx.window = sandboxWindow;
  ctx.globalThis = ctx;
  vm.runInNewContext(code, ctx, { filename: relPath });
  return sandboxWindow;
}

async function writeSyntheticPng(absPath, width, height, rgba) {
  fs.mkdirSync(path.dirname(absPath), { recursive: true });
  await sharp({
    create: { width, height, channels: 4, background: rgba }
  }).png().toFile(absPath);
}

test("Shared artist normalization unifies aliases while preserving joint credits", () => {
  const win = loadBrowserModule("modules/shared-utils.js", {});
  const S = win.AtlasShared;
  assert.ok(S, "window.AtlasShared should be exported");

  assert.equal(S.resolveArtistAlias("字节跳动豆包官方"), "豆包官方");
  assert.equal(S.resolveArtistAlias("豆包官方"), "豆包官方");
  assert.equal(S.artistIdOf("字节跳动豆包官方"), S.artistIdOf("豆包官方"));
  assert.equal(S.resolveArtistAlias("JAdpp (dsh-whale-galgame)"), "JAdpp");
  assert.equal(S.resolveArtistAlias("Galgame 原作 JAdpp"), "JAdpp");
  assert.equal(S.resolveArtistAlias("开源社区 ai-girls（对照生成）"), "开源社区 ai-girls");

  // Joint credits must NEVER merge two distinct creators into one
  const jointDoubao = S.parseCreditContributors("豆包官方 / ZipZipPipe");
  assert.deepEqual([...jointDoubao.map(x => x.name)], ["豆包官方", "ZipZipPipe"]);

  const jointFuzhu = S.parseCreditContributors("原设 ZipZipPipe / 衍生绘制 @甶丶");
  assert.equal(jointFuzhu[0].name, "甶丶");
  assert.equal(jointFuzhu[0].role, "illustrator");
  assert.equal(jointFuzhu[1].name, "ZipZipPipe");
  assert.equal(jointFuzhu[1].role, "original_designer");
  assert.equal(S.primaryIllustrator("原设 ZipZipPipe / 衍生绘制 @甶丶"), "甶丶");

  const jointLmy = S.parseCreditContributors("甶丶 / lmy414");
  assert.deepEqual([...jointLmy.map(x => x.name)], ["甶丶", "lmy414"]);

  const repost = S.parseCreditContributors("呼呼呼哐哐哐（ZipZipPipe 代发）");
  assert.deepEqual([...repost.map(x => x.name)], ["呼呼呼哐哐哐"]);

  // Reddit subreddit paths inside or outside parentheses must NEVER be split on "/"
  const redditMeme = S.parseCreditContributors("jsbot-02 (r/DeepSeek)");
  assert.deepEqual([...redditMeme.map(x => x.name)], ["jsbot-02 (r/DeepSeek)"]);
  const redditComic = S.parseCreditContributors("r/singularity 社区投稿");
  assert.deepEqual([...redditComic.map(x => x.name)], ["r/singularity 社区投稿"]);
});

test("Taxonomy engine isolated temp-dir run: shared-work unity, Q版 rule, addedAt ledger, and manual persistence", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "atlas-tax-iso-"));
  try {
    fs.mkdirSync(path.join(tmpDir, "data"), { recursive: true });
    await writeSyntheticPng(path.join(tmpDir, "assets/images/shared-tribute.png"), 64, 48, { r: 25, g: 45, b: 90, alpha: 1 });
    await writeSyntheticPng(path.join(tmpDir, "assets/images/claude-code-atlas-chibi.png"), 48, 64, { r: 255, g: 255, b: 255, alpha: 0 });
    await writeSyntheticPng(path.join(tmpDir, "assets/images/gpt-rico-2025.png"), 64, 36, { r: 10, g: 80, b: 60, alpha: 1 });

    const sharedWorkId = stableWorkId("assets/images/shared-tribute.png");
    const ccWorkId = stableWorkId("assets/images/claude-code-atlas-chibi.png");
    const parallelWorkId = stableWorkId("assets/images/gpt-rico-2025.png");

    const fixtureData = {
      characters: [
        {
          id: "gpt",
          name: "ChatGPT 娘",
          creator: "ZipZipPipe",
          variants: [
            { label: "4000 粉贺图", creator: "ZipZipPipe", file: "assets/images/shared-tribute.png" },
            { label: "ChatGPT-Chan 2025 全息绿发版", creator: "ricometzen123", file: "assets/images/gpt-rico-2025.png" }
          ]
        },
        {
          id: "codex",
          name: "Codex 娘",
          creator: "社区补全",
          variants: [
            { label: "4000 粉贺图", creator: "ZipZipPipe", file: "assets/images/shared-tribute.png" }
          ]
        },
        {
          id: "claude",
          name: "Claude 娘",
          creator: "ZipZipPipe",
          variants: [
            { label: "Claude Code · 像素发卡与终端 · 单人立绘", creator: "站长自制企划", file: "assets/images/claude-code-atlas-chibi.png" }
          ]
        }
      ],
      couples: [],
      memes: [],
      derivatives: [],
      realistic3d: [],
      comics: [],
      videos: []
    };

    const fixtureOverrides = {
      schemaVersion: 1,
      works: {
        [parallelWorkId]: {
          reviewStatus: "verified",
          tags: { framing: ["半身"], background: ["场景"], form: ["特殊形态"], style: ["正比"] }
        }
      },
      formTrees: {},
      characters: {},
      artists: {}
    };

    const fixtureWatchlist = {
      schemaVersion: 1,
      processedLedger: {
        bilibiliOpus: {
          "9990001": {
            url: "https://t.bilibili.com/9990001",
            status: "processed",
            processedAt: "2026-12-23",
            linkedAssets: ["gpt:shared-tribute.png"]
          }
        }
      }
    };

    fs.writeFileSync(path.join(tmpDir, "data/taxonomy_overrides.json"), JSON.stringify(fixtureOverrides, null, 2));
    fs.writeFileSync(path.join(tmpDir, "data/sources_watchlist.json"), JSON.stringify(fixtureWatchlist, null, 2));

    const expectedUnique = new Set(fixtureData.characters.flatMap(c => c.variants.map(v => v.file))).size;
    // Strictly pass { root: tmpDir } so all ledgers and images come from tmpDir, NEVER ROOT
    const summary1 = await applyTaxonomy(fixtureData, { root: tmpDir, writeCache: false });
    assert.equal(summary1.uniqueWorks, expectedUnique);
    assert.equal(summary1.uniqueManualCount, 1);

    // Shared work must have identical work-level tags.source across gpt & codex
    const gptShared = fixtureData.characters[0].variants.find(v => v.workId === sharedWorkId);
    const codexShared = fixtureData.characters[1].variants.find(v => v.workId === sharedWorkId);
    assert.deepEqual(gptShared.tags.source, ["原作者"]);
    assert.deepEqual(codexShared.tags.source, ["原作者"]);
    assert.equal(gptShared.addedAt, "2026-12-23");
    assert.equal(gptShared.publishedAt, undefined, "addedAt must never fabricate publishedAt");

    // Claude Code pixel-hairpin work must be inferred as Q版 (never 像素风)
    const ccVar = fixtureData.characters[2].variants.find(v => v.workId === ccWorkId);
    assert.deepEqual(ccVar.tags.style, ["Q版"]);

    // GPT parallel community design must sit in gpt-parallel branch, NOT under gpt-white-dragon
    const gptTree = fixtureData.characters[0].formTree;
    const parallelBranch = gptTree?.children?.find(ch => ch.id === "gpt-parallel");
    assert.ok(parallelBranch && parallelBranch.workIds.includes(parallelWorkId), "Parallel design must be placed in gpt-parallel branch");

    // Re-running applyTaxonomy on tmpDir must preserve manual override
    const summary2 = await applyTaxonomy(fixtureData, { root: tmpDir, writeCache: false });
    assert.equal(summary2.uniqueManualCount, summary1.uniqueManualCount);
    const parAfter = fixtureData.characters[0].variants.find(v => v.workId === parallelWorkId);
    assert.equal(parAfter.classificationSource, "manual");
    assert.equal(parAfter.reviewStatus, "verified");
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("Repo data/characters.json audit: dynamic unique workId integrity, zero shared-source conflicts, and workspace overrides intact", () => {
  const data = JSON.parse(fs.readFileSync(path.join(ROOT, "data/characters.json"), "utf8"));
  const byWork = new Map();
  const uniqueFiles = new Set();

  for (const c of data.characters || []) {
    for (const v of c.variants || []) {
      assert.match(v.workId, /^art-[0-9a-f]{10}$/);
      // In public publish repo, file paths are converted to assets_webp/*.webp while workId stays bound to original source workId
      if (!String(v.file || "").startsWith("assets_webp/")) {
        assert.equal(v.workId, stableWorkId(v.file));
      }
      uniqueFiles.add(v.file);
      if (!byWork.has(v.workId)) byWork.set(v.workId, []);
      byWork.get(v.workId).push({ char: c.id, v });
    }
  }

  assert.equal(byWork.size, uniqueFiles.size, "Deduplicated workId count must match unique file count dynamically");
  assert.ok(byWork.size > 0, "Atlas must contain artworks");

  for (const [wid, entries] of byWork) {
    if (entries.length < 2) continue;
    const srcs = new Set(entries.map(x => JSON.stringify(x.v.tags?.source || [])));
    assert.equal(srcs.size, 1, `Shared work ${wid} had inconsistent source tags across characters`);
  }

  const claude = data.characters.find(c => c.id === "claude");
  const cc = claude?.variants?.find(v => v.workId === "art-b797a16b6a");
  assert.ok(cc, "Claude Code art-b797a16b6a must exist");
  assert.deepEqual(cc.tags.style, ["Q版"]);
  assert.equal(cc.reviewStatus, "verified");

  // Poster 1/2 is anime 正比, Poster 2/2 is realistic 写实
  const p1 = claude?.variants?.find(v => v.workId === "art-a47ecdeb7a");
  const p2 = claude?.variants?.find(v => v.workId === "art-4cbe6d074a");
  assert.deepEqual(p1?.tags?.style, ["正比"]);
  assert.deepEqual(p2?.tags?.style, ["写实"]);

  // In root workspace where local taxonomy_overrides.json exists, verify every manual override is preserved
  const overridesPath = path.join(ROOT, "data/taxonomy_overrides.json");
  if (fs.existsSync(overridesPath)) {
    const overrides = JSON.parse(fs.readFileSync(overridesPath, "utf8"));
    for (const [wid, patch] of Object.entries(overrides.works || {})) {
      const entries = byWork.get(wid);
      assert.ok(entries && entries.length > 0, `Override workId ${wid} must exist in characters.json`);
      for (const { v } of entries) {
        if (patch.reviewStatus === "inferred") {
          assert.equal(v.reviewStatus, "inferred");
        } else if (patch.reviewStatus === "needs_review") {
          assert.equal(v.reviewStatus, "needs_review", `Work ${wid} should keep needs_review status`);
        } else {
          assert.equal(v.classificationSource, "manual", `Work ${wid} manual classification must not be overwritten`);
          assert.equal(v.reviewStatus, "verified", `Work ${wid} should be verified`);
        }
      }
    }
  }
});

test("Independent defaultWorkId changes default portrait WITHOUT reordering variants or breaking legacy variant=N links (temp copy)", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "atlas-default-test-"));
  try {
    fs.mkdirSync(path.join(tmpDir, "data"), { recursive: true });
    const dataCopy = JSON.parse(fs.readFileSync(path.join(ROOT, "data/characters.json"), "utf8"));

    const gemini = dataCopy.characters.find(c => c.id === "gemini");
    assert.ok(gemini && gemini.variants.length >= 42);
    const originalOrderIds = gemini.variants.map(v => v.workId);
    const legacy42Label = gemini.variants[41].label;
    const chosenNewDefault = gemini.variants[2].workId;

    const overridesCopy = {
      schemaVersion: 1,
      works: {},
      formTrees: {},
      characters: { gemini: { defaultWorkId: chosenNewDefault } },
      artists: {}
    };
    gemini.defaultWorkId = chosenNewDefault;
    fs.writeFileSync(path.join(tmpDir, "data/taxonomy_overrides.json"), JSON.stringify(overridesCopy, null, 2));

    await applyTaxonomy(dataCopy, { root: tmpDir, writeCache: false });

    const geminiAfter = dataCopy.characters.find(c => c.id === "gemini");
    assert.equal(geminiAfter.defaultWorkId, chosenNewDefault, "defaultWorkId must survive sync");
    assert.deepEqual(
      geminiAfter.variants.map(v => v.workId),
      originalOrderIds,
      "variants array order must NEVER be reordered when changing default portrait"
    );
    assert.equal(geminiAfter.variants[41].label, legacy42Label, "legacy #char=gemini&variant=42 must still point to the exact same artwork");

    const resolvedLeadIdx = geminiAfter.variants.findIndex(v => v.workId === geminiAfter.defaultWorkId);
    assert.equal(resolvedLeadIdx, 2);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("Character Detail Page state unifies main image, lightbox, compare, and share workId across form/filter switches", () => {
  function makeEl(tag = "div") {
    return {
      tagName: tag.toUpperCase(),
      className: "",
      textContent: "",
      dataset: {},
      style: { setProperty(k, v) { this[k] = v; } },
      children: [],
      attributes: {},
      listeners: {},
      disabled: false,
      hidden: false,
      tabIndex: 0,
      value: "",
      options: [],
      append(...nodes) { this.children.push(...nodes); },
      appendChild(node) { this.children.push(node); return node; },
      replaceChildren(...nodes) { this.children = [...nodes]; },
      setAttribute(k, v) { this.attributes[k] = String(v); },
      getAttribute(k) { return this.attributes[k]; },
      addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); },
      add(opt) { this.options.push(opt); },
      classList: {
        _set: new Set(),
        add(c) { this._set.add(c); },
        toggle(c) { if (this._set.has(c)) { this._set.delete(c); return false; } this._set.add(c); return true; }
      },
      get childElementCount() { return this.children.length; }
    };
  }
  const win = {
    document: { createElement: makeEl },
    scrollTo() {}
  };
  loadBrowserModule("modules/taxonomy.js", win);
  loadBrowserModule("modules/character-page.js", win);

  const data = JSON.parse(fs.readFileSync(path.join(ROOT, "data/characters.json"), "utf8"));
  const deepseek = data.characters.find(c => c.id === "deepseek");
  deepseek.leadIndex = 0;
  deepseek.lead = deepseek.variants[0];
  deepseek.variants.forEach(v => { v.artist = v.creator || "ZipZipPipe"; });

  let lastLbCall = null;
  const viewEl = makeEl("section");
  const ctrl = win.AtlasCharacterPage.createCharacterPageController({
    viewEl,
    artNames: new Map([["base", "基础立绘"], ["turnaround", "三视图"], ["outfit", "换装"]]),
    illustrator: (s) => s,
    icon: () => makeEl("svg"),
    applyImageFallback: () => {},
    syncFavoriteButton: () => {},
    toggleFavorite: () => {},
    copyTextToClipboard: async () => true,
    showToast: () => {},
    syncUrlState: () => {},
    onBack: () => {},
    openArtist: () => {},
    openArtworkTag: () => {},
    findVideoByUrl: () => null,
    openVideo: () => {},
    openVariantsLightbox: (c, list, idx) => { lastLbCall = { c, list, idx }; },
    renderRelatedBundle: () => {}
  });

  ctrl.openCharacterPage(deepseek, { variantIndex: 0 });
  assert.equal(ctrl.getActiveWorkId(), deepseek.variants[0].workId);

  ctrl.state.galleryFilter = "turnaround";
  ctrl.render();
  const turnaroundWorks = deepseek.variants.filter(v => v.artType === "turnaround");
  assert.ok(turnaroundWorks.length >= 2);
  assert.ok(
    turnaroundWorks.some(v => v.workId === ctrl.getActiveWorkId()),
    "Main image activeWorkId MUST update into the turnaround subset"
  );

  function walk(node, fn) {
    fn(node);
    for (const ch of node.children || []) walk(ch, fn);
  }
  let mainImg = null;
  walk(viewEl, (n) => { if (n.tagName === "IMG" && n.attributes.role === "button") mainImg = n; });
  assert.ok(mainImg, "Main stage image should exist");
  mainImg.listeners.click[0]();
  assert.ok(lastLbCall, "Lightbox should be invoked");
  assert.equal(lastLbCall.list.length, turnaroundWorks.length);
  assert.equal(lastLbCall.list[lastLbCall.idx].workId, ctrl.getActiveWorkId(), "Lightbox image MUST match main stage workId");

  ctrl.state.artistFilter = "__NO_SUCH_ARTIST__";
  ctrl.render();
  assert.equal(ctrl.getActiveWorkId(), null, "Empty filter must clear activeWorkId");
  let emptyStage = null;
  walk(viewEl, (n) => { if (String(n.className).includes("char-page-empty-stage")) emptyStage = n; });
  assert.ok(emptyStage, "Empty filter state must render explicit empty stage message");
});

test("Artwork gallery URL params isolate wsaved/saved and preserve shuffle seed", () => {
  const win = {
    localStorage: { getItem: () => null, setItem: () => {} },
    sessionStorage: { getItem: () => null, setItem: () => {} },
    window: null,
    innerWidth: 1280,
    scrollY: 0,
    addEventListener: () => {},
    requestAnimationFrame: (fn) => fn(),
    document: { querySelectorAll: () => [], getElementById: () => null }
  };
  win.window = win;
  loadBrowserModule("modules/taxonomy.js", win);
  loadBrowserModule("modules/artwork-gallery.js", win);

  const ctrl = win.AtlasArtworkGallery.createController({
    viewEl: null,
    toolbarEl: null,
    emptyState: { hidden: true },
    artNames: new Map([["base", "基础立绘"], ["turnaround", "三视图"]]),
    illustrator: (s) => s,
    isBundled: () => true,
    normalizeTerm: (s) => String(s || "").toLowerCase(),
    matchesArt: () => true,
    searchWords: () => [],
    applyImageFallback: () => {},
    renderArtFilters: () => {},
    syncUrlState: () => {},
    copyTextToClipboard: async () => true,
    showToast: () => {},
    icon: () => ({}),
    openLightboxWithItems: () => {},
    getChar: () => null,
    openCharacter: () => {},
    isActiveView: () => false,
    updateSummary: () => {}
  });

  ctrl.readUrlParams(new URLSearchParams("tab=artworks&gchar=gemini&saved=1&shuffle=123456"));
  assert.equal(ctrl.state.savedOnly, true);
  assert.equal(ctrl.state.charId, "gemini");
  assert.equal(ctrl.state.shuffled, true);
  assert.equal(ctrl.state.shuffleSeed, 123456);

  const out = new URLSearchParams();
  ctrl.writeUrlParams(out);
  assert.equal(out.get("wsaved"), "1");
  assert.equal(out.get("saved"), null);
  assert.equal(out.get("shuffle"), "123456");

  const appSrc = fs.readFileSync(path.join(ROOT, "app.js"), "utf8");
  assert.match(appSrc, /if\s*\(\s*isGalleryRoute\s*\)\s*\{\s*state\.favoritesOnly\s*=\s*params\.get\("saved"\)\s*===\s*"1"/);
});

test("Responsive CSS uses minmax(0, 1fr) in media queries and min-width: 0 on home recent boxes", () => {
  const css = fs.readFileSync(path.join(ROOT, "styles.css"), "utf8");
  const mediaMatches = css.match(/@media[^{]+\{[\s\S]*?\n\}/g) || [];
  for (const block of mediaMatches) {
    assert.doesNotMatch(
      block,
      /grid-template-columns:\s*1fr\s*;/,
      `Found bare grid-template-columns: 1fr inside media query: ${block.slice(0, 140)}`
    );
  }
  assert.match(css, /\.home-recent-box\s*\{[^}]*min-width:\s*0/s);
  assert.match(css, /\.home-recent-work-row\s*\{[^}]*min-width:\s*0/s);
});

test("Test runner fails explicitly when any declared test file is missing (simulated in temp copy)", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "atlas-runner-missing-"));
  try {
    fs.mkdirSync(path.join(tmpDir, "scripts"), { recursive: true });
    fs.copyFileSync(path.join(ROOT, "scripts/run_tests.mjs"), path.join(tmpDir, "scripts/run_tests.mjs"));
    // Intentionally omit declared test files inside tmpDir
    const res = spawnSync(process.execPath, [path.join(tmpDir, "scripts/run_tests.mjs")], {
      cwd: tmpDir,
      encoding: "utf8"
    });
    assert.notEqual(res.status, 0, "Test runner MUST exit non-zero when declared test files are missing");
    assert.match(res.stderr, /missing required test file/i);
    assert.match(res.stderr, /atlas_regression\.test\.mjs/);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("composition is independent of character links and combines with existing shareable filters", () => {
  const tax = loadBrowserModule("modules/taxonomy.js").AtlasTaxonomy;
  const f = tax.parseTagFilters("composition:双人|outfit:礼服,长裙");
  const data = JSON.parse(fs.readFileSync(path.join(ROOT, "data/characters.json"), "utf8"));
  const poster = data.characters.find(c => c.id === "claude").variants.find(v => v.workId === "art-a47ecdeb7a");
  assert.equal(tax.matchesTagFilters(poster, f), true);
  assert.equal(tax.matchesTagFilters(poster, tax.parseTagFilters("composition:单人")), false);
  assert.equal(tax.matchesTagFilters(poster, tax.parseTagFilters(tax.serializeTagFilters(f))), true);
});

test("publication timeline combines art and videos, preserves indices and isolates undated works", () => {
  const api = loadBrowserModule("modules/artist-timeline.js").AtlasArtists;
  const ch = { id: "c", variants: [
    { label: "未知", addedAt: "2025-01-01", artType: "base" },
    { label: "秋", publishedAt: "2026-09-02", artType: "early" },
    { label: "夏", publishedAt: "2026-08-02", artType: "model" }
  ] };
  const stages = api.buildCharacterTimelineGroups(ch, [
    { characters: ["c"], publishedAt: "2026-08-01", title: "片头" },
    { characters: ["other"], publishedAt: "2026-07-01", title: "其他" }
  ]);
  const groups = api.groupByPublication(stages);
  assert.deepEqual(Array.from(groups, g => g.key), ["2026-08", "2026-09", "undated"]);
  assert.equal(groups[0].items[0].kind, "video");
  assert.equal(groups[0].items[1].variantIndex, 2);
  assert.match(groups[2].items[0].dateText, /收录 2025-01-01/);
  assert.equal(ch.variants[0].label, "未知");
});

test("Search prioritizes exact names, then title matches, preserving order within a tier", () => {
  const { searchIndex, normalizeTerm } = loadBrowserModule("modules/shared-utils.js").AtlasShared;
  const items = ["角色提及", "Gemini 4", "另一则提及", "Gemini"].map(name => ({
    name, _searchIndex: [name, "Gemini", "初代"].map(normalizeTerm).join(" ")
  }));
  const fields = item => [item.name];
  const result = searchIndex(items, [normalizeTerm("Ｇｅｍｉｎｉ")], fields);
  assert.equal(result.rank, 2);
  assert.deepEqual(Array.from(result.items, x => x.name), ["Gemini", "Gemini 4", "角色提及", "另一则提及"]);
  assert.equal(searchIndex(items, ["gemini", "另"], fields).items[0], items[2]);
  assert.equal(searchIndex(items, ["不存在"], fields).items.length, 0);
  assert.equal(searchIndex(items, [], fields).items, items);
  assert.equal(items[0].name, "角色提及");
});

test("Artwork and artist search share aliases and retain distinct titles of a multi-character work", () => {
  const win = loadBrowserModule("modules/shared-utils.js", { addEventListener() {} });
  loadBrowserModule("modules/artist-timeline.js", win);
  loadBrowserModule("modules/artwork-gallery.js", win);
  const shared = { workId: "art-1", file: "test.png", creator: "@甶丶", cutoutFile: "alpha.png" };
  const characters = ["Gemini", "DeepSeek"].map((name, i) => ({
    id: name.toLowerCase(), name, creator: "ZipZipPipe",
    variants: [{ ...shared, label: i ? "星夜合照" : "午夜同框" }]
  }));
  const deps = { normalizeTerm: win.AtlasShared.normalizeTerm };
  const artists = win.AtlasArtists.createArtistTimelineController(deps);
  artists.refresh({ characters });
  let opened;
  const gallery = win.AtlasArtworkGallery.createController({
    ...deps, illustrator: win.AtlasShared.primaryIllustrator, isBundled: () => true, artNames: new Map(),
    isActiveView: () => false, openLightboxWithItems: (items, i) => { opened = items[i]; }
  });
  gallery.refreshCatalog(characters);
  gallery.state.savedOnly = true;
  for (const term of ["fuzhu", "甶丶", "@甶丶"]) {
    assert.equal(artists.searchDirectory([term]).items[0].name, "甶丶");
    assert.equal(gallery.searchCatalog([term]).items.length, 1);
  }
  const group = gallery.searchCatalog(["星夜", "gemini"]);
  assert.equal(group.items.length, 1);
  assert.equal(group.items[0].characters.length, 2);
  assert.equal(gallery.searchCatalog(["午夜同框"]).rank, 2);
  gallery.openItemInLightbox(group.items, 0, { restoring: true, original: true });
  assert.equal(opened.useCutout, false);
  assert.equal(opened.workId, "art-1");
  gallery.openItemInLightbox(group.items, 0);
  assert.equal(opened.useCutout, true);
});

test("Declining to unsave a work in multiple folders leaves both stores unchanged", () => {
  const works = "ai_girls_atlas_saved_works_v1", libraryKey = "ai_girls_atlas_library_v1";
  const data = new Map([
    [works, JSON.stringify(["a", "b"])],
    [libraryKey, JSON.stringify({ folders: [{ name: "初设", works: ["a", "b"] }, { name: "蓝色", works: ["a"] }] })]
  ]);
  let allowed = false, prompts = 0, writes = 0;
  const win = {
    document: { getElementById: () => ({ addEventListener() {} }), querySelectorAll: () => [] },
    addEventListener() {},
    localStorage: { getItem: k => data.get(k), setItem(k, v) { writes++; data.set(k, v); } },
    confirm() { prompts++; return allowed; }
  };
  loadBrowserModule("modules/artwork-gallery.js", win);
  loadBrowserModule("modules/artwork-library.js", win);
  const gallery = win.AtlasArtworkGallery.createController({
    confirmUnsave: id => library.confirmUnsave(id),
    onUnsave: id => library.removeFromFolders(id)
  });
  gallery.state.catalog = ["a", "b", "c"].map(workId => ({ workId }));
  const library = win.AtlasArtworkLibrary.createLibrary({ gallery });
  assert.equal(gallery.toggleSaveWork("a"), null);
  assert.equal(writes, 0);
  assert.equal(gallery.state.savedWorks.has("a"), true);
  allowed = true;
  assert.equal(gallery.toggleSaveWork("a"), false);
  assert.deepEqual(JSON.parse(data.get(works)), ["b"]);
  assert.deepEqual(JSON.parse(data.get(libraryKey)).folders.map(f => f.works), [["b"], []]);
  assert.equal(gallery.toggleSaveWork("c"), true);
  assert.equal(gallery.toggleSaveWork("c"), false);
  assert.equal(prompts, 2);
});

test("Artwork recommendations use shared characters, precise posts and themes, not generic source pages", () => {
  const { relatedWorks } = loadBrowserModule("modules/artwork-library.js").AtlasArtworkLibrary;
  const make = (workId, id, opts = {}) => ({
    workId, characters: [{ id, name: id }], characterIds: [id],
    sourceUrl: "https://github.com/example/collection", isBundled: true,
    variant: {}, tags: {}, ...opts
  });
  const work = make("original", "a", { artist: "画师甲", tags: { festival: ["圣诞节"] },
    variant: { formNodeId: "a-blue" }, characterIds: ["a", "b"] });
  const items = [work, make("unrelated", "c"), make("hidden", "b", { isBundled: false }),
    make("other", "b"), make("outfit", "a", { variant: { formNodeId: "a-blue" }, artist: "画师乙" }),
    make("theme", "d", { tags: { festival: ["圣诞节"] } }), make("artist", "e", { artist: "画师甲" })];
  const matches = relatedWorks(work, items);
  assert.deepEqual(Array.from(matches, m => m.other.workId), ["outfit", "theme", "other", "artist"]);
  assert.equal(matches[1].theme, "圣诞节");
  const sourceUrl = "https://www.pixiv.net/artworks/1234";
  assert.equal(relatedWorks({ ...work, sourceUrl }, [make("post", "c", { sourceUrl })])[0].series, true);
});

test("Library history keeps only the latest 60 distinct works without mutating the previous list", () => {
  const { remember } = loadBrowserModule("modules/artwork-library.js").AtlasArtworkLibrary;
  const list = Array.from({ length: 60 }, (_, i) => "id-" + i);
  const recent = remember(remember(list, "id-45"), "latest");
  assert.equal(recent.length, 60);
  assert.equal(new Set(recent).size, 60);
  assert.equal(recent[0], "latest");
  assert.equal(recent[1], "id-45");
  assert.equal(recent.includes("id-59"), false);
  assert.equal(list[0], "id-0");
});

test("Library imports merge folders, validate IDs and fail without partially changing existing favorites", () => {
  const { mergeBackup } = loadBrowserModule("modules/artwork-library.js").AtlasArtworkLibrary;
  const existing = new Map([["角色", ["a"]]]);
  const data = {
    format: "ai-girls-atlas-favorites", version: 1, works: ["b", "b", "missing"],
    characters: ["gpt", {}, "missing"], folders: [
      { name: " 角色 ", works: ["a", "c", "missing"] }, { name: "其他", works: ["c", "c"] }
    ]
  };
  const merge = obj => mergeBackup(obj, new Set(["a", "b", "c"]), new Set(["gpt"]), existing);
  const result = merge(data);
  assert.deepEqual([...result.saved].sort(), ["a", "b", "c"]);
  assert.deepEqual([...result.characters], ["gpt"]);
  assert.deepEqual([...result.folders.get("角色")], ["a", "c"]);
  assert.deepEqual([...result.folders.get("其他")], ["c"]);
  assert.throws(() => merge({ ...data, version: 2 }));
  assert.throws(() => merge({ ...data, folders: [...data.folders, { name: " ", works: [] }] }));
  assert.throws(() => merge({ ...data, folders: [...data.folders, { name: "无效", works: "a" }] }));
  assert.equal(existing.size, 1);
  assert.deepEqual(existing.get("角色"), ["a"]);
});

test("Figure alignment measures visible alpha instead of canvas height or faint transparent margins", () => {
  const { visibleBounds } = loadBrowserModule("modules/compare.js").AtlasCompare;
  const pixels = new Uint8ClampedArray(4 * 8 * 4);
  assert.equal(visibleBounds(pixels, 4, 8), null);
  pixels[3] = 1;
  pixels[4 * (4 * 2 + 1) + 3] = 255;
  pixels[4 * (4 * 5 + 2) + 3] = 255;
  assert.deepEqual({ ...visibleBounds(pixels, 4, 8) }, { x: 0.5, y: 0.25, w: 0.5, h: 0.5 });
});
