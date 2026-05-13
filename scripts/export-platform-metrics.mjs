/**
 * Emit metrics/platform_dependency_report.json (schema platform_dependency_metrics/v1)
 * for bundle size (Vite dist), depcheck unused deps, ESLint unused imports, madge cycles, build time.
 */
import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const dist = join(root, "dist");

function dirSizeBytes(dir) {
  let total = 0;
  function walk(d) {
    for (const name of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, name.name);
      if (name.isDirectory()) walk(p);
      else total += statSync(p).size;
    }
  }
  walk(dir);
  return total;
}

function run(cmd, args) {
  const isWin = process.platform === "win32";
  const finalCmd = cmd === "npm" && isWin ? "npm.cmd" : cmd === "npx" && isWin ? "npx.cmd" : cmd;
  return spawnSync(finalCmd, args, {
    encoding: "utf8",
    cwd: root,
    shell: isWin,
    maxBuffer: 10 * 1024 * 1024,
  });
}

const categories = {
  performance_testing: {
    dependency_analysis: {
      bundle_size_analysis: true,
      unused_dependency_detection: true,
      unused_import_count: true,
      build_performance: true,
      dependency_graph_analysis: true,
    },
  },
};

if (existsSync(dist)) rmSync(dist, { recursive: true });

const t0 = performance.now();
const build = run("npm", ["run", "build"]);
const buildSeconds = Number(((performance.now() - t0) / 1000).toFixed(3));
if (build.status !== 0) {
  console.error((build.stdout || "") + (build.stderr || ""));
  process.exit(build.status ?? 1);
}

const bundleSize = existsSync(dist) ? dirSizeBytes(dist) : 0;

const dep = run("npx", ["depcheck", "--json"]);
let unusedDepCount = 0;
try {
  const j = JSON.parse((dep.stdout || "").trim() || "{}");
  unusedDepCount = Array.isArray(j.dependencies) ? j.dependencies.length : 0;
} catch {
  unusedDepCount = -1;
}

const es = run("npx", [
  "eslint",
  "src",
  "-f",
  "json",
  "--max-warnings",
  "9999",
]);
let unusedImportCount = 0;
if (es.stdout) {
  try {
    const rows = JSON.parse(es.stdout);
    for (const file of rows) {
      for (const m of file.messages || []) {
        if (m.ruleId !== "@typescript-eslint/no-unused-vars") continue;
        const msg = m.message || "";
        if (
          /is (?:defined|assigned a value) but never used|never used/i.test(msg) ||
          /unused.*var/i.test(msg)
        ) {
          unusedImportCount++;
        }
      }
    }
  } catch {
    unusedImportCount = -1;
  }
}

const mad = run("npx", [
  "madge",
  "--circular",
  "--extensions",
  "ts",
  "--ts-config",
  "./tsconfig.json",
  "./src",
]);
const madText = ((mad.stdout || "") + (mad.stderr || "")).replace(/\x1b\[[0-9;]*m/g, "");
let circularCount = 0;
const found = madText.match(/Found\s+(\d+)\s+circular/i);
if (found) circularCount = parseInt(found[1], 10);
else if (/circular dependenc/im.test(madText) && madText.includes("✖")) circularCount = 1;

const report = {
  schema: "platform_dependency_metrics/v1",
  language: "typescript",
  repo_root: root,
  metrics: {
    bundle_size_analysis: {
      bundle_size_bytes: bundleSize,
      bundle_output_dir: relative(root, dist),
    },
    unused_dependency_detection: {
      unused_dependency_count: unusedDepCount,
    },
    unused_import_count: {
      unused_import_count: unusedImportCount,
    },
    build_performance: {
      build_duration_seconds: buildSeconds,
      build_kind: "vite_build",
    },
    dependency_graph_analysis: {
      circular_dependency_count: circularCount,
      dependency_graph_tool: "madge_circular_ts",
    },
  },
  categories,
};

const outDir = join(root, "metrics");
mkdirSync(outDir, { recursive: true });
const outFile = join(outDir, "platform_dependency_report.json");
writeFileSync(outFile, JSON.stringify(report, null, 2) + "\n", "utf8");
console.log(JSON.stringify(report, null, 2));
