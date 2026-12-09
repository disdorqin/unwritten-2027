/**
 * Q2 release-QA shared helpers.
 *
 * Scope: read-only inspection + isolated scratch output. Nothing in this package
 * may write into the repository (except the gitignored `artifacts/` tree when the
 * caller explicitly asks for it), and nothing may talk to a non-loopback host.
 */
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, readdir, readFile, stat, writeFile } from "node:fs/promises";
import { isAbsolute, join, resolve, sep } from "node:path";

export type ManifestEntry = { path: string; bytes: number; sha256: string };
export type Manifest = {
  root: string;
  fileCount: number;
  totalBytes: number;
  files: ManifestEntry[];
};

/** Normalise a path to forward slashes so manifests compare across platforms. */
export function toPosix(p: string): string {
  return p.split(sep).join("/").replace(/\\/g, "/");
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes)) return String(bytes);
  const units = ["B", "KiB", "MiB", "GiB", "TiB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${unit === 0 ? value : value.toFixed(2)} ${units[unit]}`;
}

export function sha256Buffer(data: Buffer | string): string {
  return createHash("sha256").update(data).digest("hex");
}

export async function sha256File(file: string): Promise<string> {
  const hash = createHash("sha256");
  await new Promise<void>((done, fail) => {
    const stream = createReadStream(file);
    stream.on("data", chunk => hash.update(chunk));
    stream.on("error", fail);
    stream.on("end", () => done());
  });
  return hash.digest("hex");
}

export type WalkOptions = {
  /** Return true to skip a directory (given its POSIX relative path). */
  skipDir?: (relPosix: string) => boolean;
  /** Return true to skip a file (given its POSIX relative path). */
  skipFile?: (relPosix: string) => boolean;
};

/** Depth-first, lexicographically stable list of POSIX relative file paths. */
export async function walkFiles(root: string, options: WalkOptions = {}): Promise<string[]> {
  const out: string[] = [];
  const stack: string[] = [""];
  while (stack.length > 0) {
    const relDir = stack.pop() as string;
    const absDir = relDir === "" ? root : join(root, relDir);
    let entries;
    try {
      entries = await readdir(absDir, { withFileTypes: true });
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code === "ENOENT" || code === "ENOTDIR") continue;
      throw error;
    }
    for (const entry of entries) {
      const rel = relDir === "" ? entry.name : `${relDir}/${entry.name}`;
      if (entry.isDirectory()) {
        if (options.skipDir?.(rel)) continue;
        stack.push(rel);
      } else if (entry.isFile() || entry.isSymbolicLink()) {
        if (options.skipFile?.(rel)) continue;
        out.push(rel);
      }
    }
  }
  return out.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

export async function buildManifest(root: string, options: WalkOptions = {}): Promise<Manifest> {
  const absRoot = resolve(root);
  const relPaths = await walkFiles(absRoot, options);
  const files: ManifestEntry[] = [];
  let totalBytes = 0;
  for (const rel of relPaths) {
    const abs = join(absRoot, rel);
    const info = await stat(abs);
    if (!info.isFile()) continue;
    const sha256 = await sha256File(abs);
    files.push({ path: toPosix(rel), bytes: info.size, sha256 });
    totalBytes += info.size;
  }
  files.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  return { root: absRoot, fileCount: files.length, totalBytes, files };
}

/** Cheap fingerprint used to prove an isolated build did not touch a tree. */
export async function fingerprintTree(root: string): Promise<{ exists: boolean; fileCount: number; totalBytes: number; newestMtimeMs: number }> {
  const absRoot = resolve(root);
  let exists = true;
  try {
    await stat(absRoot);
  } catch {
    exists = false;
  }
  if (!exists) return { exists: false, fileCount: 0, totalBytes: 0, newestMtimeMs: 0 };
  const relPaths = await walkFiles(absRoot);
  let totalBytes = 0;
  let newestMtimeMs = 0;
  let fileCount = 0;
  for (const rel of relPaths) {
    const info = await stat(join(absRoot, rel));
    if (!info.isFile()) continue;
    fileCount += 1;
    totalBytes += info.size;
    if (info.mtimeMs > newestMtimeMs) newestMtimeMs = info.mtimeMs;
  }
  return { exists: true, fileCount, totalBytes, newestMtimeMs };
}

export type ArgKind = "string" | "number" | "boolean";
export type ArgSpec = Record<string, ArgKind>;
export type ParsedArgs = {
  values: Record<string, string | number | boolean>;
  positional: string[];
  unknown: string[];
};

/**
 * Minimal `--key value` / `--key=value` / `--flag` / `--no-flag` parser.
 * Unknown flags are collected instead of silently ignored.
 */
export function parseArgs(argv: string[], spec: ArgSpec): ParsedArgs {
  const values: Record<string, string | number | boolean> = {};
  const positional: string[] = [];
  const unknown: string[] = [];
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i] as string;
    if (!token.startsWith("--")) {
      positional.push(token);
      continue;
    }
    const body = token.slice(2);
    const eq = body.indexOf("=");
    const rawKey = eq === -1 ? body : body.slice(0, eq);
    const inlineValue = eq === -1 ? undefined : body.slice(eq + 1);
    if (rawKey.startsWith("no-") && spec[rawKey.slice(3)] === "boolean") {
      values[rawKey.slice(3)] = false;
      continue;
    }
    const kind = spec[rawKey];
    if (kind === undefined) {
      unknown.push(token);
      continue;
    }
    if (kind === "boolean") {
      values[rawKey] = inlineValue === undefined ? true : inlineValue !== "false" && inlineValue !== "0";
      continue;
    }
    const raw = inlineValue ?? argv[++i];
    if (raw === undefined) throw new Error(`Missing value for --${rawKey}`);
    if (kind === "number") {
      const parsed = Number(raw);
      if (!Number.isFinite(parsed)) throw new Error(`--${rawKey} expects a number, got ${JSON.stringify(raw)}`);
      values[rawKey] = parsed;
    } else {
      values[rawKey] = raw;
    }
  }
  return { values, positional, unknown };
}

export function requireString(values: Record<string, string | number | boolean>, key: string): string {
  const value = values[key];
  if (typeof value !== "string" || value.length === 0) throw new Error(`--${key} is required`);
  return value;
}

export function optionalString(values: Record<string, string | number | boolean>, key: string): string | undefined {
  const value = values[key];
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

export function optionalNumber(values: Record<string, string | number | boolean>, key: string): number | undefined {
  const value = values[key];
  return typeof value === "number" ? value : undefined;
}

export function optionalBoolean(values: Record<string, string | number | boolean>, key: string): boolean | undefined {
  const value = values[key];
  return typeof value === "boolean" ? value : undefined;
}

export async function writeJson(file: string, data: unknown): Promise<void> {
  await mkdir(resolve(file, ".."), { recursive: true });
  await writeFile(file, `${JSON.stringify(data, null, 2)}\n`, "utf8");
}

export async function readJsonFile<T>(file: string): Promise<T> {
  const text = await readFile(file, "utf8");
  return JSON.parse(text) as T;
}

export function isInside(parent: string, child: string): boolean {
  const parentAbs = resolve(parent);
  const childAbs = resolve(child);
  if (parentAbs === childAbs) return true;
  const normalisedParent = parentAbs.endsWith(sep) ? parentAbs : parentAbs + sep;
  return childAbs.startsWith(normalisedParent);
}

export function isAbsolutePathLike(p: string): boolean {
  return isAbsolute(p) || /^[A-Za-z]:[\\/]/.test(p) || p.startsWith("\\\\") || p.startsWith("/");
}

/** Keep only the last `max` lines of a captured stream, for readable failure output. */
export function tailLines(text: string, max: number): string {
  const lines = text.split(/\r?\n/);
  if (lines.length <= max) return text.trimEnd();
  return [`... (${lines.length - max} earlier lines omitted)`, ...lines.slice(-max)].join("\n");
}

export function nowStamp(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
}
