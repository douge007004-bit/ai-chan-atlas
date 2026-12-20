// The full local library is never a Git worktree. Prepare a disposable clone of the reviewed main branch.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createInterface } from "node:readline/promises";
import { projectCatalogue, publicQA } from "./public_catalog.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const state = path.join(root, ".atlas-publish");
const repo = path.join(state, "repo");
const target = "https://github.com/douge007004-bit/ai-chan-atlas.git";
const mapping = path.join(state, "ids.json");
const json = obj => JSON.stringify(obj, null, 2) + "\n";
const read = (dir, name) => {
  const file = path.resolve(dir, name);
  assert.equal(fs.realpathSync.native(file), file, "拒绝链接 " + name);
  return fs.readFileSync(file, "utf8").replaceAll("\r\n", "\n");
};
const fromLocal = name => read(root, name);
const copyList = [
  "MANUAL-IMAGES.md", "data/manual-images.json", "data/media-files.txt", "manual-images.js",
  "app.js", "styles.css", "cutout-check.css", "cutout-check.js", "package-lock.json",
  "启动AI娘图谱.bat", "停止AI娘图谱.bat", "同步到GitHub.bat",
  "scripts/local_server.mjs", "scripts/local_server.test.mjs", "scripts/watch_manual_cutouts.mjs",
  "scripts/ingest_inbox.mjs", "scripts/ingest_inbox.py", "scripts/cutout_anime.py",
  "scripts/cutout-check.template.html", "scripts/requirements-cutout.txt", "scripts/crop_memes.py",
  "scripts/cleanup_orphans.mjs", "scripts/sync_atlas.mjs", "scripts/sync_atlas.ps1",
  "scripts/check_atlas.mjs", "scripts/sync_public.mjs", "scripts/public_catalog.mjs",
  "scripts/public_catalog.test.mjs", "scripts/publish_github.mjs"
];

function run(cwd, program, args, capture = false) {
  const res = spawnSync(program, args, { cwd, windowsHide: true, encoding: "utf8",
    stdio: capture ? ["ignore", "pipe", "inherit"] : "inherit", maxBuffer: 16 * 1024 * 1024 });
  if (res.error) throw res.error;
  if (res.status !== 0) throw Error(program + " " + args[0] + " 执行失败，请检查上方提示。");
  return res.stdout;
}
const git = (dir, ...args) => run(dir, "git", ["-c", "core.quotePath=false", ...args], true).trimEnd();
const node = (dir, ...args) => run(dir, process.execPath, args);
const head = dir => git(dir, "rev-parse", "HEAD");

function generate(dir) {
  const baseline = JSON.parse(read(dir, "data/characters.json"));
  const ids = JSON.parse(read(state, "ids.json"));
  const atlas = projectCatalogue(JSON.parse(fromLocal("data/characters.json")), baseline, ids);
  const report = publicQA(JSON.parse(fromLocal("data/cutout_qa.json")), atlas);
  const planned = new Set();
  function write(name, text) {
    assert(!name.startsWith("assets/"), "素材必须单独核验");
    fs.writeFileSync(path.join(dir, name), name.endsWith(".bat") ? text.replaceAll("\n", "\r\n") : text);
    planned.add(name);
  }
  for (const file of copyList) write(file, fromLocal(file));
  write("scripts/check.mjs", fromLocal("scripts/check_public.mjs"));
  write("README.md", fromLocal("README.public.md"));
  const pkg = JSON.parse(fromLocal("package.json"));
  pkg.license = "SEE LICENSE IN LICENSE";
  pkg.scripts["sync:catalog"] = "node scripts/sync_public.mjs";
  pkg.scripts["check:release"] = "node scripts/check.mjs";
  write("package.json", json(pkg));
  const addMedia = html => html.replace('<script defer src="data/characters.js"></script>',
    '$&\n  <script defer src="data/local-media.js"></script>\n  <script defer src="manual-images.js"></script>');
  const html = addMedia(fromLocal("index.html"));
  assert.equal(html.split("<!-- atlas-edition -->").length, 2, "index.html 缺少版本标记");
  write("index.html", html.replace("<!-- atlas-edition -->",
    '<meta name="atlas-edition" content="public">\n  ' +
    '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'self\'; style-src \'self\' \'unsafe-inline\'; img-src \'self\' data:; connect-src \'self\'; base-uri \'none\'; form-action \'none\'">'));
  write("data/characters.json", json(atlas));
  write("data/cutout_qa.json", json(report));
  write("data/cutouts.json", json(Object.fromEntries(report.records.map(r => [r.file, r.cutout]))));
  const template = addMedia(fromLocal("scripts/cutout-check.template.html")).replace('href="favicon.ico"', 'href="assets/icon.svg"');
  write("scripts/cutout-check.template.html", template);
  const marker = "/*__QA_PAYLOAD__*/{}";
  assert.equal(template.split(marker).length, 2);
  write("cutout-check.html", template.replace(marker, () => JSON.stringify(report).replaceAll("<", "\\u003c")));
  node(dir, "scripts/sync_public.mjs");
  planned.add("data/characters.js");
  planned.add("data/local-media.js");
  planned.add("MISSING.md");
  const attrs = read(dir, ".gitattributes");
  const attributes = new Set(attrs.trimEnd().split("\n"));
  attributes.add("*.bat text eol=crlf");
  attributes.add("*.jpg binary");
  write(".gitattributes", [...attributes].join("\n") + "\n");
  const rules = new Set(read(dir, ".gitignore").trimEnd().split("\n"));
  for (const name of [...planned].sort()) rules.add("!/" + name);
  // Allow the maintainer to add verified images by hand. Never stage them here.
  for (const name of Object.keys(JSON.parse(read(dir, "data/manual-images.json")).files)) rules.add("!/" + name);
  write(".gitignore", [...rules].join("\n") + "\n");
  for (const name of planned) {
    if (/\.(m?js)$/.test(name)) node(dir, "--check", name);
  }
  node(dir, "scripts/check.mjs");
  node(dir, "scripts/check_atlas.mjs");
  node(dir, "--test", "scripts/local_server.test.mjs", "scripts/public_catalog.test.mjs");
  git(dir, "add", "--", ...planned);
  const files = git(dir, "diff", "--cached", "--name-only", "-z").split("\0").filter(Boolean);
  for (const name of files) assert(planned.has(name) && !name.startsWith("assets/"), "发现未列入发布范围的文件 " + name);
  assert(!git(dir, "diff", "--name-only"), "校验后存在额外改动");
  // Reserve IDs even for cancelled previews. A later edit cannot reassign a previously shared ID.
  const temp = mapping + "." + process.pid;
  fs.writeFileSync(temp, json(ids), { flag: "wx" });
  fs.renameSync(temp, mapping);
  const diff = git(dir, "diff", "--cached", "--no-color", "--no-ext-diff");
  const preview = path.join(state, "本次变更.txt");
  fs.writeFileSync(preview, "\uFEFF" + (diff || "没有需要发布的变更。") + "\n");
  console.log("\n公开目标 " + target + "  ·  main  ·  " + head(dir).slice(0, 8));
  console.log("仅发布代码和公开索引。图片沿用已核验版本。");
  console.log(git(dir, "diff", "--cached", "--stat", "--stat-width=105") || "已是最新版本。");
  console.log("完整差异 " + preview);
  if (files.includes("data/characters.json")) {
    const changed = git(dir, "diff", "--cached", "-U0", "--", "data/characters.json").split("\n");
    console.log(changed.slice(0, 60).join("\n"));
    if (changed.length > 60) console.log("更多条目请查看完整差异。");
  }
  return { files, tree: git(dir, "write-tree"), base: head(dir) };
}

export function prepare(dir) {
  assert(fs.existsSync(mapping) && fs.existsSync(path.join(repo, ".git")),
    "需要维护者本机的 .atlas-publish 目录及编号表。公开版副本请使用自己的 Git 远端。");
  assert.equal(git(repo, "remote", "get-url", "origin"), target);
  assert.equal(git(repo, "branch", "--show-current"), "main");
  assert.equal(git(repo, "status", "--porcelain"), "", "发布基线有未提交改动，请先检查。");
  git(root, "clone", "--quiet", "--shared", "--single-branch", "--branch", "main", repo, dir);
  return generate(dir);
}

function onlyManualAdditions(base, remote) {
  const manifest = path.join(repo, "data", "manual-images.json");
  if (!fs.existsSync(manifest)) return false;
  const { files } = JSON.parse(read(repo, "data/manual-images.json"));
  const diff = git(repo, "diff", "--raw", "--no-abbrev", "--no-renames", "-z", base, remote, "--").split("\0");
  if (diff.length < 3 || diff.at(-1) !== "") return false;
  for (let i = 0; i < diff.length - 1; i += 2) {
    const added = /^:000000 100644 0{40} ([a-f0-9]{40}) A$/.exec(diff[i]);
    if (!added || files[diff[i + 1]]?.blob !== added[1]) return false;
  }
  return true;
}

async function main() {
  assert(process.argv.slice(2).every(arg => arg === "--preview"), "只支持 --preview");
  assert(fs.existsSync(mapping), "此入口仅用于已配置发布基线和编号表的维护者工作区。普通副本可使用 npm run sync。");
  const dir = fs.mkdtempSync(path.join(state, "review-"));
  try {
    const { files, tree, base } = prepare(dir);
    if (process.argv.includes("--preview")) return;
    const remote = git(repo, "ls-remote", target, "refs/heads/main").split(/\s/)[0];
    if (remote !== base) {
      if (remote) {
        git(repo, "fetch", "--quiet", "origin", "main");
        if (git(repo, "rev-parse", "FETCH_HEAD") === remote && onlyManualAdditions(base, remote)) {
          git(repo, "merge", "--ff-only", remote);
          console.log("已核对手动上传的图片，正在刷新文本预览。");
          return await main();
        }
        if (git(repo, "rev-parse", "FETCH_HEAD^{tree}") === tree && git(repo, "rev-parse", "FETCH_HEAD") === remote) {
          git(repo, "merge", "--ff-only", remote);
          console.log("远端内容与预览相同，已更新本地发布基线。");
          return;
        }
      }
      throw Error("GitHub 主分支有其他变更，已停止推送。请先核对并合并远端更新。");
    }
    if (!files.length) return;
    const question = createInterface({ input: process.stdin, output: process.stdout });
    let answer;
    try {
      answer = await question.question("\n确认公开到 GitHub？输入 PUSH 后按回车，直接回车取消 > ");
    } finally { question.close(); }
    if (answer.trim() !== "PUSH") return console.log("本次已取消，未推送。");
    assert.equal(head(dir), base);
    assert.equal(git(dir, "write-tree"), tree, "预览内容已改变，请重新运行。");
    const commit = git(dir, "-c", "user.name=douge007004-bit",
      "-c", "user.email=343838255+douge007004-bit@users.noreply.github.com",
      "commit-tree", tree, "-p", base, "-m", "同步 AI 娘图谱代码与公开索引");
    run(dir, "git", ["push", target, commit + ":refs/heads/main"]);
    git(repo, "fetch", "--quiet", "origin", "main");
    assert.equal(git(repo, "rev-parse", "FETCH_HEAD"), commit, "已推送，远端出现新提交，请核对。");
    git(repo, "merge", "--ff-only", commit);
    console.log("已同步并核对 https://github.com/douge007004-bit/ai-chan-atlas/commit/" + commit);
  } finally {
    const actual = fs.realpathSync.native(dir);
    if (path.dirname(actual) === fs.realpathSync.native(state) && /^review-[\w-]{6}$/.test(path.basename(actual))) {
      fs.rmSync(actual, { recursive: true, force: true, maxRetries: 3 });
    }
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(err => { console.error("\n同步中止", err.message); process.exitCode = 1; });
}
