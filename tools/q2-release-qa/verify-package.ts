/**
 * Candidate package integrity check.
 *
 *   node --import tsx tools/q2-release-qa/verify-package.ts --root <dir> [--expected <manifest.json>]
 *        [--write-manifest <file>] [--require a,b] [--entry-prefix client] [--max-file-mb 64]
 *        [--json <report.json>] [--allow-content-leaks]
 *
 * `--root` is a directory that is already built (for example the `dist/` of an
 * isolated build). Nothing is written inside `--root`.
 */
import { readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  buildManifest,
  formatBytes,
  optionalBoolean,
  optionalNumber,
  optionalString,
  parseArgs,
  readJsonFile,
  requireString,
  writeJson,
} from "./lib/common.ts";
import {
  DEFAULT_CONTENT_SCAN_MAX_BYTES,
  defaultOversizeRules,
  evaluatePackageIntegrity,
  parseExpectedManifest,
  readViteHtmlEntries,
  scanTextForAbsolutePaths,
  shouldScanContent,
  type ContentLeak,
  type PackageIntegrityReport,
} from "./lib/manifest.ts";
import { resolveRepoRoot } from "./build-isolated.ts";

const HERE = dirname(fileURLToPath(import.meta.url));

export type VerifyOptions = {
  root: string;
  expectedFile?: string;
  writeManifest?: string;
  requirePaths?: string[];
  /** Prepended to the required entry paths, e.g. `client` when `--root` is the whole `dist`. */
  entryPrefix?: string;
  maxFileBytes: number;
  json?: string;
  allowContentLeaks: boolean;
  contentScanMaxBytes?: number;
  viteConfig?: string;
};

export async function verifyPackage(options: VerifyOptions): Promise<{ report: PackageIntegrityReport; manifestFileCount: number; requiredPaths: string[] }> {
  const root = resolve(options.root);
  const manifest = await buildManifest(root);
  const repoRoot = resolveRepoRoot(HERE);
  const viteConfigPath = resolve(options.viteConfig ?? join(repoRoot, "vite.config.ts"));
  let entries: string[] = [];
  try {
    entries = readViteHtmlEntries(await readFile(viteConfigPath, "utf8"));
  } catch {
    entries = [];
  }
  const prefix = options.entryPrefix === undefined || options.entryPrefix.length === 0 ? "" : `${options.entryPrefix.replace(/[\\/]+$/, "")}/`;
  const requiredPaths = [...new Set([...entries.map(entry => `${prefix}${entry}`), ...(options.requirePaths ?? [])])].sort();

  const contentLeaks: { path: string; leaks: ContentLeak[] }[] = [];
  for (const file of manifest.files) {
    if (!shouldScanContent(file.path, file.bytes, options.contentScanMaxBytes ?? DEFAULT_CONTENT_SCAN_MAX_BYTES)) continue;
    const text = await readFile(join(root, file.path), "utf8");
    const leaks = scanTextForAbsolutePaths(text);
    if (leaks.length > 0) contentLeaks.push({ path: file.path, leaks });
  }

  let expected = null;
  if (options.expectedFile !== undefined) {
    expected = parseExpectedManifest(await readJsonFile<unknown>(options.expectedFile));
  }

  const report = evaluatePackageIntegrity({
    files: manifest.files,
    totalBytes: manifest.totalBytes,
    requiredPaths,
    expected,
    oversizeRules: defaultOversizeRules(options.maxFileBytes),
    contentLeaks: options.allowContentLeaks ? [] : contentLeaks,
  });

  if (options.writeManifest !== undefined) {
    await writeJson(resolve(options.writeManifest), {
      root,
      fileCount: manifest.fileCount,
      totalBytes: manifest.totalBytes,
      files: manifest.files,
    });
  }
  return { report, manifestFileCount: manifest.fileCount, requiredPaths };
}

export async function main(argv: string[] = process.argv.slice(2)): Promise<number> {
  const parsed = parseArgs(argv, {
    root: "string",
    expected: "string",
    "write-manifest": "string",
    require: "string",
    "entry-prefix": "string",
    "max-file-mb": "number",
    json: "string",
    "allow-content-leaks": "boolean",
    "vite-config": "string",
  });
  if (parsed.unknown.length > 0) throw new Error(`unknown flag(s): ${parsed.unknown.join(" ")}`);
  const root = requireString(parsed.values, "root");
  const maxFileMb = optionalNumber(parsed.values, "max-file-mb") ?? 64;
  const requireList = optionalString(parsed.values, "require");

  const { report, manifestFileCount, requiredPaths } = await verifyPackage({
    root,
    expectedFile: optionalString(parsed.values, "expected"),
    writeManifest: optionalString(parsed.values, "write-manifest"),
    requirePaths: requireList === undefined ? [] : requireList.split(",").map(s => s.trim()).filter(Boolean),
    entryPrefix: optionalString(parsed.values, "entry-prefix"),
    maxFileBytes: Math.round(maxFileMb * 1024 * 1024),
    json: optionalString(parsed.values, "json"),
    allowContentLeaks: optionalBoolean(parsed.values, "allow-content-leaks") === true,
    viteConfig: optionalString(parsed.values, "vite-config"),
  });

  const jsonFile = optionalString(parsed.values, "json");
  if (jsonFile !== undefined) await writeJson(resolve(jsonFile), { root: resolve(root), requiredPaths, ...report });

  console.log(`[q2-verify] root: ${resolve(root)}`);
  console.log(`[q2-verify] files: ${manifestFileCount}  total: ${formatBytes(report.totalBytes)}`);
  console.log(`[q2-verify] required entries checked: ${requiredPaths.join(", ") || "(none found)"}`);
  if (report.comparison !== null) {
    const c = report.comparison;
    console.log(`[q2-verify] expected manifest: ${c.missing.length} missing, ${c.extra.length} extra, ${c.changed.length} changed, ${c.unchanged} matching`);
    for (const path of c.missing.slice(0, 20)) console.log(`    missing: ${path}`);
    for (const path of c.extra.slice(0, 20)) console.log(`    extra:   ${path}`);
    for (const change of c.changed.slice(0, 20)) console.log(`    changed: ${change.path} (${change.actualBytes} B, sha ${change.actualSha256.slice(0, 12)})`);
  }
  for (const hit of report.oversized) console.log(`    oversized: ${hit.path} ${formatBytes(hit.bytes)} > ${formatBytes(hit.limit)} (${hit.label})`);
  for (const hit of report.suspicious) console.log(`    suspicious: ${hit.path} (${hit.reason})`);
  for (const entry of report.absolutePathEntries) console.log(`    absolute path entry: ${entry}`);
  for (const entry of report.contentLeaks) {
    for (const leak of entry.leaks.slice(0, 5)) console.log(`    content leak: ${entry.path} [${leak.label}] ${leak.match}`);
  }
  if (report.ok) {
    console.log("[q2-verify] OK");
    return 0;
  }
  console.error(`[q2-verify] FAILED: ${report.problems.join("; ")}`);
  return 1;
}

const invokedDirectly = process.argv[1] !== undefined && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;
if (invokedDirectly) {
  main().then(
    code => process.exit(code),
    error => {
      console.error(`[q2-verify] error: ${error instanceof Error ? error.message : String(error)}`);
      process.exit(2);
    },
  );
}
