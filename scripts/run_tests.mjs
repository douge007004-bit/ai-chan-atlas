import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

export const REQUIRED_TEST_FILES = [
  "scripts/local_server.test.mjs",
  "scripts/build_webp_assets.test.mjs",
  "scripts/atlas_regression.test.mjs"
];

export function runTestSuite(rootDir = ROOT, testFiles = REQUIRED_TEST_FILES) {
  const missing = [];
  const resolved = [];
  for (const rel of testFiles) {
    const abs = path.resolve(rootDir, rel);
    if (!fs.existsSync(abs)) {
      missing.push(rel);
    } else {
      resolved.push(abs);
    }
  }
  if (missing.length > 0) {
    console.error(`TEST RUNNER FAILED: missing required test file(s): ${missing.join(", ")}`);
    return 1;
  }
  const res = spawnSync(process.execPath, ["--test", ...resolved], {
    cwd: rootDir,
    stdio: "inherit"
  });
  return typeof res.status === "number" ? res.status : 1;
}

const isCli = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isCli) {
  const code = runTestSuite(ROOT, REQUIRED_TEST_FILES);
  process.exit(code);
}
