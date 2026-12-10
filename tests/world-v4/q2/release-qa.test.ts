/**
 * Q2 release-QA unit tests.
 *
 * These cover the pure decision logic of tools/q2-release-qa (manifest
 * comparison, leak/oversize detection, cache-policy judgement, rollback
 * verdicts, health-probe evaluation). No build, no server, no browser, no
 * network: the heavy work stays in the CLI scripts.
 */
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import {
  compareManifests,
  defaultOversizeRules,
  evaluatePackageIntegrity,
  findAbsolutePathEntries,
  findOversizedFiles,
  findSuspiciousFiles,
  parseExpectedManifest,
  readViteHtmlEntries,
  scanTextForAbsolutePaths,
  shouldScanContent,
} from "../../../tools/q2-release-qa/lib/manifest.ts";
import {
  classifyAsset,
  compressibility,
  evaluateStaticPolicy,
  readEdgePolicy,
  readServerStaticPolicy,
  recommendCacheControl,
  LONG_CACHE,
  NO_STORE,
  REVALIDATE_CACHE,
} from "../../../tools/q2-release-qa/lib/static-policy.ts";
import {
  areaOf,
  assessRollback,
  detectSignals,
  parseNameStatus,
  pickKeyChanges,
  summariseAreas,
  DEFAULT_REQUIRED_BUILD_INPUTS,
} from "../../../tools/q2-release-qa/lib/rollback.ts";
import {
  assertLoopbackHost,
  buildProbePlan,
  computeRetrySchedule,
  evaluateHealthBody,
  evaluateProbe,
  extractAssetRefs,
  isLoopbackUrl,
  summariseProbes,
  type Probe,
  type ProbeResult,
} from "../../../tools/q2-release-qa/lib/health.ts";
import { formatBytes, parseArgs, tailLines, toPosix } from "../../../tools/q2-release-qa/lib/common.ts";
import { assertIsolatedTarget } from "../../../tools/q2-release-qa/build-isolated.ts";
import { gitReadOnly } from "../../../tools/q2-release-qa/rollback-precheck.ts";
import { parseApiRoutes } from "../../../tools/q2-release-qa/healthcheck.ts";
import { verifyPackage } from "../../../tools/q2-release-qa/verify-package.ts";
import { analyseStaticPolicy } from "../../../tools/q2-release-qa/static-policy-check.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(HERE, "..", "..", "..");

function manifestOf(files: { path: string; bytes: number; sha256: string }[]) {
  return {
    root: "",
    fileCount: files.length,
    totalBytes: files.reduce((sum, file) => sum + file.bytes, 0),
    files,
  };
}

function probeResult(overrides: Partial<ProbeResult> = {}): ProbeResult {
  return {
    id: "x",
    path: "/x",
    method: "GET",
    status: 200,
    contentType: "text/html",
    cacheControl: null,
    bytes: 10,
    durationMs: 1,
    error: null,
    ...overrides,
  };
}

async function withTempDir(run: (dir: string) => Promise<void>): Promise<void> {
  const dir = await mkdtemp(join(tmpdir(), "q2-release-qa-test-"));
  try {
    await run(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/* ------------------------------------------------------------------ manifest */

test("compareManifests reports an exact match", () => {
  const actual = manifestOf([
    { path: "a.js", bytes: 10, sha256: "aaa" },
    { path: "b.css", bytes: 20, sha256: "bbb" },
  ]);
  const result = compareManifests(actual, { files: [{ path: "a.js", bytes: 10, sha256: "aaa" }, { path: "b.css", bytes: 20, sha256: "bbb" }] });
  assert.equal(result.ok, true);
  assert.deepEqual(result.missing, []);
  assert.deepEqual(result.extra, []);
  assert.deepEqual(result.changed, []);
  assert.equal(result.unchanged, 2);
  assert.equal(result.comparedSha, 2);
  assert.equal(result.comparedBytes, 2);
});

test("compareManifests separates missing, extra and changed files", () => {
  const actual = manifestOf([
    { path: "a.js", bytes: 10, sha256: "aaa" },
    { path: "c.js", bytes: 30, sha256: "ccc" },
  ]);
  const result = compareManifests(actual, {
    files: [
      { path: "a.js", bytes: 10, sha256: "aaa" },
      { path: "b.css", bytes: 20, sha256: "bbb" },
      { path: "c.js", bytes: 30, sha256: "different" },
    ],
  });
  assert.equal(result.ok, false);
  assert.deepEqual(result.missing, ["b.css"]);
  assert.deepEqual(result.extra, []);
  assert.equal(result.changed.length, 1);
  assert.equal(result.changed[0]?.path, "c.js");
  assert.equal(result.changed[0]?.expectedSha256, "different");
  assert.equal(result.changed[0]?.actualSha256, "ccc");
  assert.equal(result.unchanged, 1);
});

test("compareManifests reports extra files and skips fields the expectation omits", () => {
  const actual = manifestOf([
    { path: "a.js", bytes: 10, sha256: "aaa" },
    { path: "z.js", bytes: 1, sha256: "zzz" },
  ]);
  const result = compareManifests(actual, { files: [{ path: "a.js" }] });
  assert.equal(result.ok, false);
  assert.deepEqual(result.extra, ["z.js"]);
  assert.equal(result.comparedSha, 0);
  assert.equal(result.comparedBytes, 0);
  assert.equal(result.changed.length, 0);
});

test("parseExpectedManifest normalises paths and hashes and rejects bad shapes", () => {
  const parsed = parseExpectedManifest({ files: [{ path: "assets\\main.js", sha256: "ABCDEF" }, { path: "index.html", bytes: 12 }] });
  assert.deepEqual(parsed.files[0], { path: "assets/main.js", sha256: "abcdef" });
  assert.deepEqual(parsed.files[1], { path: "index.html", bytes: 12 });
  assert.throws(() => parseExpectedManifest(null), /JSON object/);
  assert.throws(() => parseExpectedManifest({}), /files/);
  assert.throws(() => parseExpectedManifest({ files: [{ bytes: 1 }] }), /path/);
});

test("findAbsolutePathEntries flags drive letters, UNC and leading slashes", () => {
  const leaks = findAbsolutePathEntries(["C:\\build\\a.js", "/app/dist/a.js", "\\\\host\\share\\a.js", "assets/a.js", "./b.js"]);
  assert.deepEqual(leaks, ["/app/dist/a.js", "C:\\build\\a.js", "\\\\host\\share\\a.js"]);
});

test("scanTextForAbsolutePaths finds machine paths but not relative ones", () => {
  const clean = scanTextForAbsolutePaths('const url = "/assets/main-abc12345.js"; fetch("/town.html");');
  assert.deepEqual(clean, []);
  const dirty = scanTextForAbsolutePaths('source = "C:\\Users\\dev\\project\\src\\main.ts"; other = "file:///tmp/x";');
  const labels = dirty.map(leak => leak.label).sort();
  assert.ok(labels.includes("windows-drive"));
  assert.ok(labels.includes("file-url"));
});

test("scanTextForAbsolutePaths does not fire on minified escapes or source regexes", () => {
  assert.deepEqual(scanTextForAbsolutePaths("const re = /R:\\s(\\d+):(\\d+):\\s/;"), []);
  assert.deepEqual(scanTextForAbsolutePaths("blob = \"j:\\0\\0A\\0\\vA\";"), []);
  assert.deepEqual(scanTextForAbsolutePaths("const p = 'D:\\\\build\\\\out\\\\main.js';").map(leak => leak.label), ["windows-drive"]);
});

test("shouldScanContent only accepts small text-like files", () => {
  assert.equal(shouldScanContent("assets/main.js", 1024), true);
  assert.equal(shouldScanContent("assets/main.js", 64 * 1024 * 1024), false);
  assert.equal(shouldScanContent("models/town.glb", 1024), false);
  assert.equal(shouldScanContent("LICENSE", 10), false);
});

test("findOversizedFiles applies per-rule path and extension filters", () => {
  const files = [
    { path: "assets/main.js", bytes: 5 * 1024 * 1024 },
    { path: "assets/main.css", bytes: 5 * 1024 * 1024 },
    { path: "models/town.glb", bytes: 5 * 1024 * 1024 },
    { path: "models/huge.glb", bytes: 200 * 1024 * 1024 },
  ];
  const hits = findOversizedFiles(files, defaultOversizeRules(64 * 1024 * 1024));
  const byPath = new Map(hits.map(hit => [hit.path, hit.label]));
  assert.equal(byPath.get("assets/main.js"), "js-bundle-soft-limit");
  assert.equal(byPath.get("assets/main.css"), "css-bundle-soft-limit");
  assert.equal(byPath.get("models/huge.glb"), "single-file-hard-limit");
  assert.equal(byPath.has("models/town.glb"), false);
});

test("findSuspiciousFiles catches credentials, key material and vendored trees", () => {
  const hits = findSuspiciousFiles([
    "assets/main.js",
    ".env",
    ".env.production",
    ".env.example",
    "certs/server.pem",
    "node_modules/ws/index.js",
    "nested/.git/config",
  ]);
  const paths = hits.map(hit => hit.path).sort();
  assert.deepEqual(paths, [".env", ".env.production", "certs/server.pem", "nested/.git/config", "node_modules/ws/index.js"]);
});

test("readViteHtmlEntries reads the real build entries", async () => {
  const entries = readViteHtmlEntries(await readFile(join(REPO_ROOT, "vite.config.ts"), "utf8"));
  assert.deepEqual(entries, ["index.html", "town.html", "v4-candidate.html", "v4-slice.html"]);
  assert.deepEqual(readViteHtmlEntries("export default {}"), []);
});

test("evaluatePackageIntegrity is ok only when nothing is wrong", () => {
  const files = [
    { path: "index.html", bytes: 100, sha256: "a" },
    { path: "assets/main-abc12345.js", bytes: 200, sha256: "b" },
  ];
  const clean = evaluatePackageIntegrity({
    files,
    totalBytes: 300,
    requiredPaths: ["index.html"],
    expected: null,
    oversizeRules: defaultOversizeRules(64 * 1024 * 1024),
    contentLeaks: [],
  });
  assert.equal(clean.ok, true);
  assert.deepEqual(clean.problems, []);

  const dirty = evaluatePackageIntegrity({
    files,
    totalBytes: 300,
    requiredPaths: ["index.html", "town.html"],
    expected: { files: [{ path: "index.html", sha256: "wrong" }] },
    oversizeRules: defaultOversizeRules(64 * 1024 * 1024),
    contentLeaks: [{ path: "assets/main-abc12345.js", leaks: [{ label: "windows-drive", match: "C:\\x" }] }],
  });
  assert.equal(dirty.ok, false);
  assert.deepEqual(dirty.missingRequired, ["town.html"]);
  assert.equal(dirty.comparison?.changed.length, 1);
  assert.equal(dirty.contentLeaks.length, 1);
  assert.ok(dirty.problems.some(problem => problem.includes("missing required files")));
});

test("verifyPackage builds a manifest, compares it and writes it back", async () => {
  await withTempDir(async dir => {
    await mkdir(join(dir, "assets"), { recursive: true });
    await writeFile(join(dir, "index.html"), "<!doctype html><html><head></head><body></body></html>", "utf8");
    await writeFile(join(dir, "assets", "main-abc12345.js"), "export const a = 1;\n", "utf8");
    const manifestFile = join(dir, "..", `q2-manifest-${Date.now()}.json`);
    try {
      const first = await verifyPackage({ root: dir, maxFileBytes: 64 * 1024 * 1024, allowContentLeaks: false, writeManifest: manifestFile, viteConfig: join(REPO_ROOT, "vite.config.ts") });
      assert.equal(first.report.ok, false, "town.html and the v4 entries are absent from the fixture");
      assert.ok(first.report.missingRequired.includes("town.html"));
      assert.equal(first.manifestFileCount, 2);

      const second = await verifyPackage({ root: dir, maxFileBytes: 64 * 1024 * 1024, allowContentLeaks: false, expectedFile: manifestFile, viteConfig: join(REPO_ROOT, "vite.config.ts") });
      assert.equal(second.report.comparison?.ok, true);
      assert.equal(second.report.comparison?.unchanged, 2);

      await writeFile(join(dir, "assets", "main-abc12345.js"), "export const a = 2;\n", "utf8");
      const third = await verifyPackage({ root: dir, maxFileBytes: 64 * 1024 * 1024, allowContentLeaks: false, expectedFile: manifestFile, viteConfig: join(REPO_ROOT, "vite.config.ts") });
      assert.equal(third.report.comparison?.ok, false);
      assert.deepEqual(third.report.comparison?.changed.map(change => change.path), ["assets/main-abc12345.js"]);
    } finally {
      await rm(manifestFile, { force: true });
    }
  });
});

/* ------------------------------------------------------------- static policy */

test("classifyAsset distinguishes hashed bundles, entries, maps and sidecars", () => {
  assert.equal(classifyAsset("assets/main-kqgtGZNK.js").kind, "hashed-bundle");
  assert.equal(classifyAsset("assets/main-Bo6wAjTx.css").kind, "hashed-bundle");
  assert.equal(classifyAsset("index.html").kind, "entry-html");
  assert.equal(classifyAsset("assets/main-kqgtGZNK.js.map").kind, "sourcemap");
  assert.equal(classifyAsset("assets/main-kqgtGZNK.js.gz").kind, "precompressed");
  assert.equal(classifyAsset("config.json").kind, "unhashed-static");
  assert.equal(classifyAsset("assets/legacy.js").kind, "unhashed-static");
});

test("recommendCacheControl never gives entry HTML a long immutable cache", () => {
  assert.equal(recommendCacheControl(classifyAsset("index.html")).cacheControl, REVALIDATE_CACHE);
  assert.equal(recommendCacheControl(classifyAsset("assets/main-kqgtGZNK.js")).cacheControl, LONG_CACHE);
  assert.equal(recommendCacheControl(classifyAsset("assets/main-kqgtGZNK.js.map")).cacheControl, NO_STORE);
});

test("compressibility separates text payloads from already-compressed media", () => {
  assert.deepEqual(compressibility("assets/main.js"), { gzip: true, brotli: true, reason: ".js is text or compressible binary" });
  assert.equal(compressibility("images/a.webp").gzip, false);
  assert.equal(compressibility("models/town.glb").brotli, true);
  assert.equal(compressibility("fonts/x.woff2").gzip, false);
  assert.equal(compressibility("weird.zzz").gzip, false);
});

test("evaluateStaticPolicy raises a blocker when entry HTML is served immutable", () => {
  const report = evaluateStaticPolicy({
    files: [
      { path: "index.html", bytes: 100 },
      { path: "assets/main-kqgtGZNK.js", bytes: 1000 },
      { path: "config.json", bytes: 10 },
    ],
    serverPolicy: {
      staticRoot: "dist/client",
      single: true,
      maxAgeSeconds: 31536000,
      immutable: true,
      precompressed: false,
      compressionMiddleware: false,
      detectedFrom: "src/server/index.ts",
    },
    edgePolicy: null,
  });
  const ids = report.findings.map(finding => finding.id);
  assert.ok(ids.includes("entry-html-immutable"));
  assert.ok(ids.includes("unhashed-under-immutable"));
  assert.ok(ids.includes("no-compression"));
  assert.equal(report.findings.find(finding => finding.id === "entry-html-immutable")?.severity, "blocker");
  assert.equal(report.counts["entry-html"], 1);
  assert.equal(report.counts["hashed-bundle"], 1);
  assert.equal(report.compressibleBytes, 1110);
});

test("evaluateStaticPolicy is quiet when policy and edge already agree", () => {
  const report = evaluateStaticPolicy({
    files: [{ path: "assets/main-kqgtGZNK.js", bytes: 1000 }],
    serverPolicy: {
      staticRoot: "dist/client",
      single: true,
      maxAgeSeconds: 3600,
      immutable: false,
      precompressed: true,
      compressionMiddleware: false,
      detectedFrom: "src/server/index.ts",
    },
    edgePolicy: { encode: ["zstd", "gzip", "br"], reverseProxy: "town:3000", detectedFrom: "tools/Caddyfile" },
  });
  assert.deepEqual(report.findings.map(finding => finding.id), ["edge-terminates-cache"]);
  assert.equal(report.recommendations[0]?.cacheControl, LONG_CACHE);
});

test("evaluateStaticPolicy flags source maps and unused pre-compressed sidecars", () => {
  const report = evaluateStaticPolicy({
    files: [
      { path: "assets/main-kqgtGZNK.js", bytes: 10 },
      { path: "assets/main-kqgtGZNK.js.map", bytes: 10 },
      { path: "assets/main-kqgtGZNK.js.gz", bytes: 5 },
    ],
    serverPolicy: {
      staticRoot: "dist/client",
      single: true,
      maxAgeSeconds: 60,
      immutable: false,
      precompressed: false,
      compressionMiddleware: true,
      detectedFrom: "src/server/index.ts",
    },
    edgePolicy: null,
  });
  const ids = report.findings.map(finding => finding.id);
  assert.ok(ids.includes("sourcemaps-in-package"));
  assert.ok(ids.includes("precompressed-sidecars-unused"));
  assert.deepEqual(report.precompressedSidecars, ["assets/main-kqgtGZNK.js.gz"]);
});

test("readServerStaticPolicy and readEdgePolicy parse real-shaped sources", () => {
  const server = readServerStaticPolicy(
    'const serve = sirv("dist/client", {\n  single: true,\n  maxAge: 31536000,\n  immutable: true,\n});\n',
    "src/server/index.ts",
  );
  assert.deepEqual(server, {
    staticRoot: "dist/client",
    single: true,
    maxAgeSeconds: 31536000,
    immutable: true,
    precompressed: false,
    compressionMiddleware: false,
    detectedFrom: "src/server/index.ts",
  });
  assert.equal(readServerStaticPolicy("const x = 1;", "x"), null);

  const edge = readEdgePolicy("town.example {\n    encode zstd gzip\n    reverse_proxy town:3000\n}\n", "tools/Caddyfile");
  assert.deepEqual(edge, { encode: ["zstd", "gzip"], reverseProxy: "town:3000", detectedFrom: "tools/Caddyfile" });
  assert.equal(readEdgePolicy("# nothing here\n", "tools/Caddyfile"), null);
});

test("analyseStaticPolicy reads a fixture tree plus synthetic deployment sources", async () => {
  await withTempDir(async dir => {
    await mkdir(join(dir, "assets"), { recursive: true });
    await writeFile(join(dir, "index.html"), "<!doctype html><html></html>", "utf8");
    await writeFile(join(dir, "assets", "main-kqgtGZNK.js"), "export default 1;\n", "utf8");
    const serverFile = join(dir, "server-source.ts");
    await writeFile(serverFile, 'const serve = sirv("dist/client", { single: true, maxAge: 31536000, immutable: true });\n', "utf8");
    const caddyFile = join(dir, "Caddyfile");
    await writeFile(caddyFile, "town.example {\n encode zstd gzip\n reverse_proxy town:3000\n}\n", "utf8");
    const { report, serverFile: usedServer, caddyFile: usedCaddy } = await analyseStaticPolicy({ root: dir, serverFile, caddyFile });
    assert.equal(usedServer, serverFile);
    assert.equal(usedCaddy, caddyFile);
    const ids = report.findings.map(finding => finding.id);
    assert.ok(ids.includes("entry-html-immutable"));
    assert.ok(ids.includes("edge-no-brotli"));
  });
});

/* ------------------------------------------------------------------ rollback */

test("rollback keeps both sides of a move, raw UTF-8, tabs and newlines", () => {
  const oldPath = "数据/migrations/版本\t变更\n.sql", newPath = "文档/完成.txt";
  const paths = parseNameStatus(["D", oldPath, "A", newPath, ""].join("\0"));
  assert.deepEqual(paths, [{status:"D",path:oldPath},{status:"A",path:newPath}]);
  assert(detectSignals(paths).some(s => s.path === oldPath && s.irreversible));
  assert.throws(() => parseNameStatus("M\0truncated"));
  assert.throws(() => parseNameStatus("R100\0unexpected\0"));
  assert.deepEqual(parseNameStatus(""), []);
});

test("areaOf and summariseAreas bucket changed paths", () => {
  assert.equal(areaOf("src/client/main.ts"), "client");
  assert.equal(areaOf("src/server/index.ts"), "server");
  assert.equal(areaOf("src/shared/protocol.ts"), "shared");
  assert.equal(areaOf("package-lock.json"), "deps");
  assert.equal(areaOf("tools/Caddyfile"), "deploy");
  assert.equal(areaOf("README.md"), "root-other");
  assert.deepEqual(summariseAreas([{ status: "M", path: "src/client/a.ts" }, { status: "M", path: "src/client/b.ts" }, { status: "M", path: "docs/x.md" }]), {
    client: 2,
    docs: 1,
  });
});

test("detectSignals marks data and migration changes as irreversible", () => {
  const signals = detectSignals([
    { status: "M", path: "data/letters.jsonl" },
    { status: "A", path: "migrations/001_init.sql" },
    { status: "M", path: "src/shared/protocol.ts" },
    { status: "M", path: "tools/Caddyfile" },
    { status: "M", path: "src/client/main.ts" },
  ]);
  const byPath = new Map(signals.map(signal => [signal.path, signal]));
  assert.equal(byPath.get("data/letters.jsonl")?.irreversible, true);
  assert.equal(byPath.get("migrations/001_init.sql")?.irreversible, true);
  assert.equal(byPath.get("src/shared/protocol.ts")?.irreversible, false);
  assert.equal(byPath.get("src/shared/protocol.ts")?.kind, "wire-protocol");
  assert.equal(byPath.get("tools/Caddyfile")?.kind, "deploy-config");
  assert.equal(byPath.has("src/client/main.ts"), false);
});

test("pickKeyChanges prefers build and deploy inputs", () => {
  const picked = pickKeyChanges([
    { status: "M", path: "src/client/a.ts" },
    { status: "M", path: "package-lock.json" },
    { status: "M", path: "src/server/index.ts" },
    { status: "M", path: "docs/x.md" },
  ]);
  assert.deepEqual(picked.slice(0, 3), ["package-lock.json", "src/server/index.ts", "src/client/a.ts"]);
});

function rollbackInput(overrides: Partial<Parameters<typeof assessRollback>[0]> = {}) {
  return {
    candidate: { ref: "HEAD", resolved: "a".repeat(40), objectType: "commit" },
    target: { ref: "HEAD~3", resolved: "b".repeat(40), objectType: "commit" },
    requiredFiles: DEFAULT_REQUIRED_BUILD_INPUTS.map(path => ({ path, candidatePresent: true, targetPresent: true })),
    changedPaths: [{ status: "M", path: "src/client/main.ts" }],
    targetIsAncestor: true,
    candidatePackage: null,
    targetPackage: null,
    lockfileChanged: false,
    ...overrides,
  };
}

test("assessRollback says feasible for a clean rewind", () => {
  const report = assessRollback(rollbackInput());
  assert.equal(report.verdict, "feasible");
  assert.deepEqual(report.blockers, []);
  assert.deepEqual(report.cautions, []);
  assert.equal(report.changedCount, 1);
});

test("assessRollback blocks on unresolvable refs and missing build inputs", () => {
  const unresolved = assessRollback(rollbackInput({ target: { ref: "nope", resolved: null, objectType: null } }));
  assert.equal(unresolved.verdict, "blocked");
  assert.ok(unresolved.blockers.some(blocker => blocker.includes("does not resolve")));

  const missingInput = assessRollback(
    rollbackInput({
      requiredFiles: [{ path: "vite.config.ts", candidatePresent: true, targetPresent: false }],
    }),
  );
  assert.equal(missingInput.verdict, "blocked");
  assert.ok(missingInput.blockers.some(blocker => blocker.includes("vite.config.ts")));

  const notACommit = assessRollback(rollbackInput({ candidate: { ref: "v1", resolved: "c".repeat(40), objectType: "tag" } }));
  assert.equal(notACommit.verdict, "blocked");
});

test("assessRollback blocks on data migrations and on an incomplete target package", () => {
  const migration = assessRollback(rollbackInput({ changedPaths: [{ status: "M", path: "data/letters.jsonl" }] }));
  assert.equal(migration.verdict, "blocked");
  assert.equal(migration.irreversible.length, 1);

  const brokenTarget = assessRollback(rollbackInput({ targetPackage: { ok: false, problems: ["missing required files: index.html"] } }));
  assert.equal(brokenTarget.verdict, "blocked");
  assert.ok(brokenTarget.blockers.some(blocker => blocker.includes("index.html")));
});

test("assessRollback downgrades to caution for protocol and lockfile changes", () => {
  const report = assessRollback(
    rollbackInput({
      changedPaths: [
        { status: "M", path: "src/shared/protocol.ts" },
        { status: "M", path: "package-lock.json" },
      ],
      lockfileChanged: true,
      targetIsAncestor: false,
    }),
  );
  assert.equal(report.verdict, "feasible-with-caution");
  assert.ok(report.cautions.some(caution => caution.includes("wire protocol")));
  assert.ok(report.cautions.some(caution => caution.includes("dependency install")));
  assert.ok(report.cautions.some(caution => caution.includes("not an ancestor")));
});

test("assessRollback notes a no-op rollback", () => {
  const report = assessRollback(
    rollbackInput({
      candidate: { ref: "HEAD", resolved: "a".repeat(40), objectType: "commit" },
      target: { ref: "HEAD", resolved: "a".repeat(40), objectType: "commit" },
      changedPaths: [],
    }),
  );
  assert.equal(report.verdict, "feasible");
  assert.ok(report.notes.some(note => note.includes("no-op")));
  assert.ok(report.notes.some(note => note.includes("no file differences")));
});

test("gitReadOnly refuses anything outside the read-only allowlist", () => {
  assert.throws(() => gitReadOnly(REPO_ROOT, ["checkout", "main"]), /non-allowlisted/);
  assert.throws(() => gitReadOnly(REPO_ROOT, ["push"]), /non-allowlisted/);
  assert.throws(() => gitReadOnly(REPO_ROOT, []), /non-allowlisted/);
  const status = gitReadOnly(REPO_ROOT, ["rev-parse", "--show-toplevel"]);
  assert.equal(status.status, 0);
  assert.ok(status.stdout.trim().length > 0);
});

/* -------------------------------------------------------------------- health */

test("assertLoopbackHost accepts loopback and rejects everything else", () => {
  assert.doesNotThrow(() => assertLoopbackHost("127.0.0.1"));
  assert.doesNotThrow(() => assertLoopbackHost("localhost"));
  assert.doesNotThrow(() => assertLoopbackHost("::1"));
  assert.throws(() => assertLoopbackHost("example.com"), /non-loopback/);
  assert.throws(() => assertLoopbackHost("10.0.0.5"), /non-loopback/);
});

test("isLoopbackUrl only accepts loopback http(s)", () => {
  assert.equal(isLoopbackUrl("http://127.0.0.1:3000/healthz"), true);
  assert.equal(isLoopbackUrl("http://localhost:3000/"), true);
  assert.equal(isLoopbackUrl("https://town.example.com/"), false);
  assert.equal(isLoopbackUrl("ftp://127.0.0.1/"), false);
  assert.equal(isLoopbackUrl("not a url"), false);
});

test("extractAssetRefs keeps root-relative references only", () => {
  const html = '<link rel="icon" href="/favicon.svg"/><script type="module" src="/assets/main-kqgtGZNK.js"></script><a href="https://example.com/x">x</a><img src="rel.png"><img src="//cdn/x.png">';
  assert.deepEqual(extractAssetRefs(html), ["/assets/main-kqgtGZNK.js", "/favicon.svg"]);
});

test("buildProbePlan covers healthz, entries, assets, api routes and the SPA fallback", () => {
  const probes = buildProbePlan({
    entries: ["town.html"],
    assets: ["/assets/main.js"],
    apiRoutes: [{ path: "/api/x", expectStatus: [200] }],
    unknownPath: "/nope",
  });
  const ids = probes.map(probe => probe.id);
  assert.deepEqual(ids, ["healthz", "root", "entry:town.html", "asset:/assets/main.js", "api:/api/x", "spa-fallback"]);
  const fallback = probes[probes.length - 1] as Probe;
  assert.equal(fallback.critical, false);
  assert.equal(fallback.informational, true);
});

test("evaluateProbe reports status, content-type and transport problems", () => {
  const probe: Probe = { id: "healthz", path: "/healthz", method: "GET", expectStatus: [200], expectContentType: "application/json", critical: true };
  const good = evaluateProbe(probe, probeResult({ contentType: "application/json; charset=utf-8", cacheControl: "no-store" }));
  assert.equal(good.ok, true);
  assert.deepEqual(good.observations, ["cache-control: no-store"]);

  const wrongStatus = evaluateProbe(probe, probeResult({ status: 503, contentType: "application/json" }));
  assert.equal(wrongStatus.ok, false);
  assert.ok(wrongStatus.problems.some(problem => problem.includes("status 503")));
  assert.ok(wrongStatus.problems.some(problem => problem.includes("server-side error")));

  const wrongType = evaluateProbe(probe, probeResult({ contentType: "text/html" }));
  assert.equal(wrongType.ok, false);
  assert.ok(wrongType.problems.some(problem => problem.includes("content-type")));

  const transport = evaluateProbe(probe, probeResult({ status: null, error: "ECONNREFUSED" }));
  assert.equal(transport.ok, false);
  assert.ok(transport.problems[0]?.includes("ECONNREFUSED"));
});

test("evaluateProbe treats informational probes as passing", () => {
  const probe: Probe = { id: "spa-fallback", path: "/nope", method: "GET", expectStatus: [200, 404], critical: false, informational: true };
  const evaluation = evaluateProbe(probe, probeResult({ status: 500 }));
  assert.equal(evaluation.ok, true);
  assert.equal(evaluation.critical, false);
});

test("summariseProbes fails only on critical failures", () => {
  const summary = summariseProbes([
    { id: "a", ok: true, critical: true, problems: [], observations: [] },
    { id: "b", ok: false, critical: false, problems: ["x"], observations: [] },
  ]);
  assert.equal(summary.ok, true);
  assert.deepEqual(summary.failed, ["b"]);
  assert.deepEqual(summary.criticalFailed, []);

  const blocked = summariseProbes([
    { id: "a", ok: true, critical: true, problems: [], observations: [] },
    { id: "c", ok: false, critical: true, problems: ["x"], observations: [] },
  ]);
  assert.equal(blocked.ok, false);
  assert.deepEqual(blocked.criticalFailed, ["c"]);
});

test("computeRetrySchedule grows and is capped", () => {
  assert.deepEqual(computeRetrySchedule(0, 100), []);
  assert.deepEqual(computeRetrySchedule(3, 100), [100, 150, 225]);
  assert.deepEqual(computeRetrySchedule(6, 1000, 2000), [1000, 1500, 2000, 2000, 2000, 2000]);
});

test("evaluateHealthBody requires ok:true and a JSON object", () => {
  assert.deepEqual(evaluateHealthBody('{"ok":true}'), { ok: true, problems: [] });
  assert.deepEqual(evaluateHealthBody('{"ok":true,"iceServers":[]}'), { ok: true, problems: [] });
  assert.equal(evaluateHealthBody('{"ok":false}').ok, false);
  assert.equal(evaluateHealthBody("not json").ok, false);
  assert.equal(evaluateHealthBody('{"ok":true,"iceServers":{}}').ok, false);
});

test("parseApiRoutes parses path:status lists", () => {
  assert.deepEqual(parseApiRoutes(undefined), []);
  assert.deepEqual(parseApiRoutes("/api/a:200,/api/b:404|200"), [
    { path: "/api/a", expectStatus: [200] },
    { path: "/api/b", expectStatus: [404, 200] },
  ]);
  assert.throws(() => parseApiRoutes(":200"), /bad --api entry/);
});

/* -------------------------------------------------------------------- common */

test("parseArgs handles values, inline values, booleans and unknown flags", () => {
  const parsed = parseArgs(["--root", "dist", "--max-file-mb=8", "--ws", "--no-spawn", "extra", "--bogus"], {
    root: "string",
    "max-file-mb": "number",
    ws: "boolean",
    spawn: "boolean",
  });
  assert.equal(parsed.values.root, "dist");
  assert.equal(parsed.values["max-file-mb"], 8);
  assert.equal(parsed.values.ws, true);
  assert.equal(parsed.values.spawn, false);
  assert.deepEqual(parsed.positional, ["extra"]);
  assert.deepEqual(parsed.unknown, ["--bogus"]);
  assert.throws(() => parseArgs(["--root"], { root: "string" }), /Missing value/);
  assert.throws(() => parseArgs(["--n", "x"], { n: "number" }), /expects a number/);
});

test("formatBytes, toPosix and tailLines behave", () => {
  assert.equal(formatBytes(512), "512 B");
  assert.equal(formatBytes(2048), "2.00 KiB");
  assert.equal(formatBytes(5 * 1024 * 1024), "5.00 MiB");
  assert.equal(toPosix("a\\b\\c"), "a/b/c");
  assert.equal(tailLines("1\n2\n3", 5), "1\n2\n3");
  assert.ok(tailLines("1\n2\n3\n4", 2).startsWith("... (2 earlier lines omitted)"));
});

test("assertIsolatedTarget keeps builds out of the repository", () => {
  const repo = resolve(REPO_ROOT);
  assert.throws(() => assertIsolatedTarget(repo, join(repo, "dist")), /refusing to build into/);
  assert.throws(() => assertIsolatedTarget(repo, join(repo, "src", "tmp")), /refusing to build into/);
  assert.doesNotThrow(() => assertIsolatedTarget(repo, join(repo, "artifacts", "q2-build")));
  assert.doesNotThrow(() => assertIsolatedTarget(repo, join(tmpdir(), "q2-release-qa", "x")));
});
