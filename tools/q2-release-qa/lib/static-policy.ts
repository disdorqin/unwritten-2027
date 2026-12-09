/**
 * Static cache / compression policy analysis for a built client tree.
 * Analysis and recommendations only: this module never edits a deployment
 * config, a Caddyfile, or server code.
 */

export type AssetKind = "entry-html" | "hashed-bundle" | "unhashed-static" | "sourcemap" | "precompressed" | "other";

export type Classification = { kind: AssetKind; hashed: boolean; reason: string };

const ENTRY_HTML = /\.(?:html|htm)$/i;
const BUNDLE_EXT = /\.(?:js|mjs|css)$/i;
const SOURCEMAP_EXT = /\.map$/i;
const PRECOMPRESSED_EXT = /\.(?:gz|br|zst)$/i;
/** Vite/rollup content hash: `-` or `.` followed by 8+ base64url-ish chars before the extension. */
const CONTENT_HASH = /[.-][A-Za-z0-9_-]{8,}\.(?:js|mjs|css)$/;

export function classifyAsset(relPath: string): Classification {
  const path = relPath.replace(/\\/g, "/");
  if (PRECOMPRESSED_EXT.test(path)) {
    return { kind: "precompressed", hashed: CONTENT_HASH.test(path.replace(PRECOMPRESSED_EXT, "")), reason: "pre-compressed sidecar file" };
  }
  if (SOURCEMAP_EXT.test(path)) {
    return { kind: "sourcemap", hashed: CONTENT_HASH.test(path.replace(/\.map$/i, "")), reason: "source map" };
  }
  if (ENTRY_HTML.test(path)) {
    return { kind: "entry-html", hashed: false, reason: "HTML entry document; filename is stable, so it must revalidate" };
  }
  if (BUNDLE_EXT.test(path)) {
    const hashed = CONTENT_HASH.test(path);
    return hashed
      ? { kind: "hashed-bundle", hashed: true, reason: "content-hashed bundle; safe to cache forever" }
      : { kind: "unhashed-static", hashed: false, reason: "script/style without a content hash in its filename" };
  }
  return { kind: "unhashed-static", hashed: false, reason: "copied static file; filename is not content-hashed" };
}

export type CacheRecommendation = {
  path: string;
  kind: AssetKind;
  hashed: boolean;
  cacheControl: string;
  rationale: string;
};

export const LONG_CACHE = "public, max-age=31536000, immutable";
export const REVALIDATE_CACHE = "no-cache, must-revalidate";
export const NO_STORE = "no-store";
export const SHORT_CACHE = "public, max-age=3600, stale-while-revalidate=86400";

export function recommendCacheControl(classification: Classification): { cacheControl: string; rationale: string } {
  switch (classification.kind) {
    case "entry-html":
      return { cacheControl: REVALIDATE_CACHE, rationale: "entry HTML points at hashed bundles; a stale entry pins users to old bundles" };
    case "hashed-bundle":
      return { cacheControl: LONG_CACHE, rationale: "filename changes when content changes" };
    case "precompressed":
      return { cacheControl: LONG_CACHE, rationale: "sidecar of a hashed asset; keep it in lock-step with its source file" };
    case "sourcemap":
      return { cacheControl: NO_STORE, rationale: "source maps expose sources; do not serve publicly, or serve no-store" };
    case "unhashed-static":
    default:
      return { cacheControl: SHORT_CACHE, rationale: "filename is stable, so a long immutable cache risks serving stale bytes after a redeploy" };
  }
}

const INCOMPRESSIBLE_EXT = new Set([
  ".png", ".jpg", ".jpeg", ".webp", ".avif", ".gif", ".ico", ".woff2", ".woff", ".ttf", ".otf",
  ".mp3", ".ogg", ".opus", ".m4a", ".wav", ".mp4", ".webm", ".mov", ".ktx2", ".basis", ".zip", ".gz", ".br", ".zst",
]);
const COMPRESSIBLE_EXT = new Set([
  ".html", ".htm", ".js", ".mjs", ".cjs", ".css", ".json", ".map", ".svg", ".txt", ".md", ".xml",
  ".webmanifest", ".wasm", ".glb", ".gltf", ".bin", ".csv", ".ndjson",
]);

export type Compressibility = { gzip: boolean; brotli: boolean; reason: string };

export function compressibility(relPath: string): Compressibility {
  const path = relPath.replace(/\\/g, "/");
  const dot = path.lastIndexOf(".");
  const ext = dot === -1 ? "" : path.slice(dot).toLowerCase();
  if (INCOMPRESSIBLE_EXT.has(ext)) return { gzip: false, brotli: false, reason: `${ext} is already compressed` };
  if (COMPRESSIBLE_EXT.has(ext)) return { gzip: true, brotli: true, reason: `${ext} is text or compressible binary` };
  return { gzip: false, brotli: false, reason: `unknown extension ${ext || "(none)"}; decide per payload` };
}

export type ServerStaticPolicy = {
  /** `sirv(...)` root argument as written in the server source. */
  staticRoot: string;
  single: boolean;
  maxAgeSeconds: number | null;
  immutable: boolean;
  precompressed: boolean;
  compressionMiddleware: boolean;
  detectedFrom: string;
};

export type EdgePolicy = {
  encode: string[];
  reverseProxy: string | null;
  detectedFrom: string;
};

export type Finding = {
  id: string;
  severity: "blocker" | "warning" | "info";
  title: string;
  detail: string;
  evidence: string[];
};

export type StaticPolicyReport = {
  recommendations: CacheRecommendation[];
  findings: Finding[];
  counts: Record<AssetKind, number>;
  compressibleBytes: number;
  incompressibleBytes: number;
  precompressedSidecars: string[];
};

export type StaticPolicyInput = {
  files: { path: string; bytes: number }[];
  serverPolicy: ServerStaticPolicy | null;
  edgePolicy: EdgePolicy | null;
};

export function evaluateStaticPolicy(input: StaticPolicyInput): StaticPolicyReport {
  const recommendations: CacheRecommendation[] = [];
  const counts: Record<AssetKind, number> = {
    "entry-html": 0,
    "hashed-bundle": 0,
    "unhashed-static": 0,
    sourcemap: 0,
    precompressed: 0,
    other: 0,
  };
  let compressibleBytes = 0;
  let incompressibleBytes = 0;
  const precompressedSidecars: string[] = [];

  for (const file of input.files) {
    const classification = classifyAsset(file.path);
    counts[classification.kind] += 1;
    const { cacheControl, rationale } = recommendCacheControl(classification);
    recommendations.push({ path: file.path, kind: classification.kind, hashed: classification.hashed, cacheControl, rationale });
    const compression = compressibility(file.path);
    if (compression.gzip) compressibleBytes += file.bytes;
    else incompressibleBytes += file.bytes;
    if (classification.kind === "precompressed") precompressedSidecars.push(file.path);
  }

  const findings: Finding[] = [];
  const entryHtml = input.files.filter(file => classifyAsset(file.path).kind === "entry-html").map(file => file.path);
  const sourcemaps = input.files.filter(file => classifyAsset(file.path).kind === "sourcemap").map(file => file.path);
  const unhashed = input.files.filter(file => classifyAsset(file.path).kind === "unhashed-static").map(file => file.path);

  const server = input.serverPolicy;
  if (server !== null && server.immutable && (server.maxAgeSeconds ?? 0) >= 31536000 && entryHtml.length > 0) {
    findings.push({
      id: "entry-html-immutable",
      severity: "blocker",
      title: "Entry HTML is served with a one-year immutable cache",
      detail:
        "The static handler applies one cache policy to every file it serves, including HTML entry documents. " +
        "A browser that caches index.html for a year keeps loading the previous bundle set after a redeploy. " +
        "Recommendation (not applied here): give HTML `no-cache, must-revalidate` and keep the long immutable policy for hashed assets only.",
      evidence: [`${server.detectedFrom}: maxAge=${server.maxAgeSeconds} immutable=${server.immutable} single=${server.single}`, ...entryHtml],
    });
  }
  if (server !== null && server.immutable && unhashed.length > 0) {
    findings.push({
      id: "unhashed-under-immutable",
      severity: "warning",
      title: "Non-hashed static files sit under an immutable long cache",
      detail:
        "Files whose names do not change with their content can be pinned in browser caches for a year. " +
        "Recommendation (not applied here): use a short max-age with revalidation for these, or add content hashes to their names.",
      evidence: unhashed.slice(0, 20),
    });
  }
  if (sourcemaps.length > 0) {
    findings.push({
      id: "sourcemaps-in-package",
      severity: "warning",
      title: "Source maps are present in the build output",
      detail: "Serving them publishes original sources. Recommendation: keep them out of the released package, or serve them no-store to internal users only.",
      evidence: sourcemaps.slice(0, 20),
    });
  }

  const edgeEncodes = input.edgePolicy?.encode ?? [];
  const anyCompression = (server?.precompressed ?? false) || (server?.compressionMiddleware ?? false) || edgeEncodes.length > 0;
  if (!anyCompression && compressibleBytes > 0) {
    findings.push({
      id: "no-compression",
      severity: "warning",
      title: "No compression layer detected for compressible assets",
      detail:
        "Neither pre-compressed sidecars, a compression middleware, nor an edge `encode` directive was found. " +
        "Recommendation (not applied here): enable gzip/brotli (or zstd) for HTML/JS/CSS/JSON/WASM/GLB, which is where the bytes are.",
      evidence: [`compressible bytes: ${compressibleBytes}`, `incompressible bytes: ${incompressibleBytes}`],
    });
  }
  if (precompressedSidecars.length > 0 && server !== null && !server.precompressed) {
    findings.push({
      id: "precompressed-sidecars-unused",
      severity: "warning",
      title: "Pre-compressed sidecars exist but the static handler does not serve them",
      detail: "Either enable pre-compressed serving or drop the sidecars from the package so they do not ship as dead weight.",
      evidence: precompressedSidecars.slice(0, 20),
    });
  }
  if (input.edgePolicy !== null && edgeEncodes.length > 0 && !edgeEncodes.includes("br") && !edgeEncodes.includes("brotli")) {
    findings.push({
      id: "edge-no-brotli",
      severity: "info",
      title: "Edge encode list has no brotli",
      detail: "Brotli usually beats gzip on JS/CSS by a wide margin. Recommendation: add `br` to the edge `encode` directive if the edge supports it.",
      evidence: [`${input.edgePolicy.detectedFrom}: encode ${edgeEncodes.join(" ")}`],
    });
  }
  if (input.edgePolicy !== null && input.edgePolicy.reverseProxy !== null) {
    findings.push({
      id: "edge-terminates-cache",
      severity: "info",
      title: "An edge reverse proxy sits in front of the app",
      detail:
        "The edge, not the Node handler, decides the response headers a browser sees for most requests. " +
        "Any cache policy change must be reviewed in both places; this tool only reads them.",
      evidence: [`${input.edgePolicy.detectedFrom}: reverse_proxy ${input.edgePolicy.reverseProxy}`],
    });
  }

  recommendations.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  return { recommendations, findings, counts, compressibleBytes, incompressibleBytes, precompressedSidecars };
}

/** Read the static-serving policy out of the server entry source (read-only). */
export function readServerStaticPolicy(sourceText: string, detectedFrom: string): ServerStaticPolicy | null {
  const rootMatch = /sirv\(\s*["'`]([^"'`]+)["'`]/.exec(sourceText);
  if (rootMatch === null) return null;
  const blockMatch = /sirv\([\s\S]*?\)\s*;/m.exec(sourceText);
  const block = blockMatch === null ? "" : blockMatch[0];
  const maxAgeMatch = /maxAge\s*:\s*(\d+)/.exec(block);
  return {
    staticRoot: rootMatch[1] as string,
    single: /single\s*:\s*true/.test(block),
    maxAgeSeconds: maxAgeMatch === null ? null : Number(maxAgeMatch[1]),
    immutable: /immutable\s*:\s*true/.test(block),
    precompressed: /gzip\s*:\s*true/.test(block) || /brotli\s*:\s*true/.test(block),
    compressionMiddleware: /compression\(|zlib\.createGzip|createBrotliCompress/.test(sourceText),
    detectedFrom,
  };
}

/** Read `encode` / `reverse_proxy` out of a Caddyfile (read-only). */
export function readEdgePolicy(caddyText: string, detectedFrom: string): EdgePolicy | null {
  if (!/reverse_proxy|encode/.test(caddyText)) return null;
  const encodeMatch = /^\s*encode\s+([^\r\n]+)$/m.exec(caddyText);
  const proxyMatch = /^\s*reverse_proxy\s+([^\s\r\n]+)/m.exec(caddyText);
  return {
    encode: encodeMatch === null ? [] : (encodeMatch[1] as string).trim().split(/\s+/).filter(Boolean),
    reverseProxy: proxyMatch === null ? null : (proxyMatch[1] as string),
    detectedFrom,
  };
}
