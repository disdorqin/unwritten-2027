/**
 * Candidate package integrity: manifest comparison, oversized-file detection,
 * absolute-path leak detection and "should never ship" file detection.
 * Everything here is a pure function over already-collected data.
 */
import type { Manifest, ManifestEntry } from "./common.ts";

export type ExpectedEntry = { path: string; bytes?: number; sha256?: string };
export type ExpectedManifest = { files: ExpectedEntry[] };

export type ChangedEntry = {
  path: string;
  expectedSha256: string | null;
  actualSha256: string;
  expectedBytes: number | null;
  actualBytes: number;
};

export type ManifestComparison = {
  ok: boolean;
  missing: string[];
  extra: string[];
  changed: ChangedEntry[];
  unchanged: number;
  comparedSha: number;
  comparedBytes: number;
};

/**
 * Compare an actual manifest against an expected one.
 * Expected entries may omit `sha256` and/or `bytes`; omitted fields are not compared.
 */
export function compareManifests(actual: Manifest, expected: ExpectedManifest): ManifestComparison {
  const actualByPath = new Map<string, ManifestEntry>();
  for (const entry of actual.files) actualByPath.set(entry.path, entry);
  const expectedByPath = new Map<string, ExpectedEntry>();
  for (const entry of expected.files) expectedByPath.set(entry.path, entry);

  const missing: string[] = [];
  const extra: string[] = [];
  const changed: ChangedEntry[] = [];
  let unchanged = 0;
  let comparedSha = 0;
  let comparedBytes = 0;

  for (const [path, want] of expectedByPath) {
    const got = actualByPath.get(path);
    if (got === undefined) {
      missing.push(path);
      continue;
    }
    const shaCompared = typeof want.sha256 === "string" && want.sha256.length > 0;
    const bytesCompared = typeof want.bytes === "number";
    if (shaCompared) comparedSha += 1;
    if (bytesCompared) comparedBytes += 1;
    const shaMismatch = shaCompared && want.sha256 !== got.sha256;
    const bytesMismatch = bytesCompared && want.bytes !== got.bytes;
    if (shaMismatch || bytesMismatch) {
      changed.push({
        path,
        expectedSha256: shaCompared ? (want.sha256 as string) : null,
        actualSha256: got.sha256,
        expectedBytes: bytesCompared ? (want.bytes as number) : null,
        actualBytes: got.bytes,
      });
    } else {
      unchanged += 1;
    }
  }
  for (const path of actualByPath.keys()) if (!expectedByPath.has(path)) extra.push(path);

  missing.sort();
  extra.sort();
  changed.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  return {
    ok: missing.length === 0 && extra.length === 0 && changed.length === 0,
    missing,
    extra,
    changed,
    unchanged,
    comparedSha,
    comparedBytes,
  };
}

/** Parse a manifest JSON blob written by `verify-package --write-manifest`. */
export function parseExpectedManifest(value: unknown): ExpectedManifest {
  if (value === null || typeof value !== "object") throw new Error("expected manifest must be a JSON object");
  const files = (value as { files?: unknown }).files;
  if (!Array.isArray(files)) throw new Error("expected manifest must contain a `files` array");
  const out: ExpectedEntry[] = [];
  for (const raw of files) {
    if (raw === null || typeof raw !== "object") throw new Error("expected manifest entry must be an object");
    const entry = raw as Record<string, unknown>;
    const path = entry.path;
    if (typeof path !== "string" || path.length === 0) throw new Error("expected manifest entry needs a string `path`");
    const parsed: ExpectedEntry = { path: path.replace(/\\/g, "/") };
    if (typeof entry.bytes === "number") parsed.bytes = entry.bytes;
    if (typeof entry.sha256 === "string") parsed.sha256 = entry.sha256.toLowerCase();
    out.push(parsed);
  }
  return { files: out };
}

/** Manifest entries that are not repository-relative POSIX paths. */
export function findAbsolutePathEntries(paths: string[]): string[] {
  return paths
    .filter(p => /^[A-Za-z]:[\\/]/.test(p) || p.startsWith("/") || p.startsWith("\\\\"))
    .sort();
}

const CONTENT_LEAK_PATTERNS: { label: string; pattern: RegExp }[] = [
  // Drive letter + at least one directory segment that starts with a letter and is
  // 3+ chars long, then one or more further segments. Separators may be doubled so
  // JSON-escaped paths still match. Deliberately strict so minified code such as
  // `R:\s(\d+):(\d+)` or embedded binary escapes like `j:\0\0A` do not false-positive.
  { label: "windows-drive", pattern: /\b[A-Za-z]:[\\/]{1,2}[A-Za-z][A-Za-z0-9._-]{2,}(?:[\\/]{1,2}[A-Za-z0-9._-]+)+/g },
  { label: "file-url", pattern: /file:\/\/\/?[^\s"'`<>)\r\n]{2,}/g },
  { label: "posix-home", pattern: /\/(?:home|Users)\/[A-Za-z0-9._-]+\/[^\s"'`<>)\r\n]{0,80}/g },
  { label: "posix-root-app", pattern: /\/app\/[A-Za-z0-9._-]+\/[^\s"'`<>)\r\n]{0,80}/g },
];

export type ContentLeak = { label: string; match: string };

/** Scan a text blob for build-machine absolute paths that should not ship. */
export function scanTextForAbsolutePaths(text: string): ContentLeak[] {
  const found: ContentLeak[] = [];
  const seen = new Set<string>();
  for (const { label, pattern } of CONTENT_LEAK_PATTERNS) {
    const regex = new RegExp(pattern.source, pattern.flags);
    let match: RegExpExecArray | null;
    while ((match = regex.exec(text)) !== null) {
      const value = match[0].slice(0, 160);
      const key = `${label}:${value}`;
      if (seen.has(key)) continue;
      seen.add(key);
      found.push({ label, match: value });
      if (found.length >= 50) return found;
    }
  }
  return found;
}

const TEXT_SCAN_EXTENSIONS = new Set([
  ".html", ".htm", ".js", ".mjs", ".cjs", ".css", ".json", ".map", ".svg", ".txt", ".md", ".xml", ".webmanifest", ".wasm",
]);

export const DEFAULT_CONTENT_SCAN_MAX_BYTES = 4 * 1024 * 1024;

export function shouldScanContent(relPath: string, bytes: number, maxBytes: number = DEFAULT_CONTENT_SCAN_MAX_BYTES): boolean {
  if (bytes > maxBytes) return false;
  const dot = relPath.lastIndexOf(".");
  if (dot === -1) return false;
  return TEXT_SCAN_EXTENSIONS.has(relPath.slice(dot).toLowerCase());
}

export type OversizeRule = {
  label: string;
  maxBytes: number;
  pathPrefix?: string;
  extensions?: string[];
};

export type OversizeHit = { path: string; bytes: number; limit: number; label: string };

export function defaultOversizeRules(maxFileBytes: number): OversizeRule[] {
  return [
    { label: "single-file-hard-limit", maxBytes: maxFileBytes },
    { label: "js-bundle-soft-limit", maxBytes: 4 * 1024 * 1024, extensions: [".js", ".mjs"] },
    { label: "css-bundle-soft-limit", maxBytes: 1 * 1024 * 1024, extensions: [".css"] },
    { label: "sourcemap-soft-limit", maxBytes: 8 * 1024 * 1024, extensions: [".map"] },
  ];
}

export function findOversizedFiles(files: { path: string; bytes: number }[], rules: OversizeRule[]): OversizeHit[] {
  const hits: OversizeHit[] = [];
  for (const file of files) {
    for (const rule of rules) {
      if (rule.pathPrefix !== undefined && !file.path.startsWith(rule.pathPrefix)) continue;
      if (rule.extensions !== undefined) {
        const dot = file.path.lastIndexOf(".");
        const ext = dot === -1 ? "" : file.path.slice(dot).toLowerCase();
        if (!rule.extensions.includes(ext)) continue;
      }
      if (file.bytes > rule.maxBytes) hits.push({ path: file.path, bytes: file.bytes, limit: rule.maxBytes, label: rule.label });
    }
  }
  return hits.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
}

export type SuspiciousFile = { path: string; reason: string };

const SUSPICIOUS_BASENAMES = new Set([".env", ".env.local", ".env.production", "id_rsa", ".npmrc", ".netrc"]);
const SUSPICIOUS_EXTENSIONS = new Set([".pem", ".key", ".p12", ".pfx", ".keystore"]);
const SUSPICIOUS_DIRS = ["node_modules/", ".git/", ".svn/", "coverage/", "test-results/", "playwright-report/"];

/** Files that must never appear in a release candidate package. */
export function findSuspiciousFiles(paths: string[]): SuspiciousFile[] {
  const out: SuspiciousFile[] = [];
  for (const path of paths) {
    const lower = path.toLowerCase();
    const base = lower.slice(lower.lastIndexOf("/") + 1);
    const dot = base.lastIndexOf(".");
    const ext = dot === -1 ? "" : base.slice(dot);
    if (SUSPICIOUS_DIRS.some(dir => lower.startsWith(dir) || lower.includes(`/${dir}`))) {
      out.push({ path, reason: "dependency/VCS/report directory inside the package" });
      continue;
    }
    if (SUSPICIOUS_BASENAMES.has(base) || (base.startsWith(".env") && !base.endsWith(".example"))) {
      out.push({ path, reason: "environment/credential file" });
      continue;
    }
    if (SUSPICIOUS_EXTENSIONS.has(ext)) {
      out.push({ path, reason: `private-key-like extension ${ext}` });
    }
  }
  return out.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
}

/** Read the `rollupOptions.input` HTML entries out of a vite config source text. */
export function readViteHtmlEntries(configText: string): string[] {
  const block = /input\s*:\s*\{([\s\S]*?)\}/.exec(configText);
  if (block === null) return [];
  const body = block[1] as string;
  const entries: string[] = [];
  const pattern = /["']([^"']+\.html)["']/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(body)) !== null) entries.push((match[1] as string).replace(/^\.\//, ""));
  return [...new Set(entries)].sort();
}

export type PackageIntegrityInput = {
  files: { path: string; bytes: number; sha256: string }[];
  totalBytes: number;
  requiredPaths: string[];
  expected: ExpectedManifest | null;
  oversizeRules: OversizeRule[];
  contentLeaks: { path: string; leaks: ContentLeak[] }[];
};

export type PackageIntegrityReport = {
  ok: boolean;
  fileCount: number;
  totalBytes: number;
  missingRequired: string[];
  suspicious: SuspiciousFile[];
  oversized: OversizeHit[];
  absolutePathEntries: string[];
  contentLeaks: { path: string; leaks: ContentLeak[] }[];
  comparison: ManifestComparison | null;
  problems: string[];
};

export function evaluatePackageIntegrity(input: PackageIntegrityInput): PackageIntegrityReport {
  const paths = input.files.map(file => file.path);
  const present = new Set(paths);
  const missingRequired = input.requiredPaths.filter(path => !present.has(path)).sort();
  const suspicious = findSuspiciousFiles(paths);
  const oversized = findOversizedFiles(input.files, input.oversizeRules);
  const absolutePathEntries = findAbsolutePathEntries(paths);
  const contentLeaks = input.contentLeaks.filter(entry => entry.leaks.length > 0);
  const comparison =
    input.expected === null
      ? null
      : compareManifests({ root: "", fileCount: input.files.length, totalBytes: input.totalBytes, files: input.files as ManifestEntry[] }, input.expected);

  const problems: string[] = [];
  if (missingRequired.length > 0) problems.push(`missing required files: ${missingRequired.join(", ")}`);
  if (suspicious.length > 0) problems.push(`${suspicious.length} suspicious file(s) in package`);
  if (oversized.length > 0) problems.push(`${oversized.length} file(s) above size limits`);
  if (absolutePathEntries.length > 0) problems.push(`${absolutePathEntries.length} absolute path entry/entries in manifest`);
  if (contentLeaks.length > 0) problems.push(`${contentLeaks.length} file(s) contain build-machine absolute paths`);
  if (comparison !== null && !comparison.ok) {
    problems.push(`manifest mismatch: ${comparison.missing.length} missing, ${comparison.extra.length} extra, ${comparison.changed.length} changed`);
  }

  return {
    ok: problems.length === 0,
    fileCount: input.files.length,
    totalBytes: input.totalBytes,
    missingRequired,
    suspicious,
    oversized,
    absolutePathEntries,
    contentLeaks,
    comparison,
    problems,
  };
}
