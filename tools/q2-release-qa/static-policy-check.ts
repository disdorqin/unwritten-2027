/**
 * Static cache / compression pre-check for a built client tree.
 *
 *   node --import tsx tools/q2-release-qa/static-policy-check.ts --root <dist/client> [--server src/server/index.ts]
 *        [--caddy tools/Caddyfile] [--json <report.json>]
 *
 * Reads only. It prints recommendations; it never edits a server file, a
 * Caddyfile, a compose file or any deployment configuration.
 */
import { readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { buildManifest, formatBytes, optionalString, parseArgs, requireString, writeJson } from "./lib/common.ts";
import { evaluateStaticPolicy, readEdgePolicy, readServerStaticPolicy, type StaticPolicyReport } from "./lib/static-policy.ts";
import { resolveRepoRoot } from "./build-isolated.ts";

const HERE = dirname(fileURLToPath(import.meta.url));

export async function analyseStaticPolicy(options: {
  root: string;
  serverFile?: string;
  caddyFile?: string;
}): Promise<{ report: StaticPolicyReport; serverFile: string | null; caddyFile: string | null }> {
  const repoRoot = resolveRepoRoot(HERE);
  const root = resolve(options.root);
  const manifest = await buildManifest(root);

  const serverFile = options.serverFile === undefined ? join(repoRoot, "src", "server", "index.ts") : resolve(options.serverFile);
  let serverPolicy = null;
  try {
    serverPolicy = readServerStaticPolicy(await readFile(serverFile, "utf8"), relativeToRepo(repoRoot, serverFile));
  } catch {
    serverPolicy = null;
  }

  const caddyFile = options.caddyFile === undefined ? join(repoRoot, "tools", "Caddyfile") : resolve(options.caddyFile);
  let edgePolicy = null;
  try {
    edgePolicy = readEdgePolicy(await readFile(caddyFile, "utf8"), relativeToRepo(repoRoot, caddyFile));
  } catch {
    edgePolicy = null;
  }

  const report = evaluateStaticPolicy({
    files: manifest.files.map(file => ({ path: file.path, bytes: file.bytes })),
    serverPolicy,
    edgePolicy,
  });
  return { report, serverFile: serverPolicy === null ? null : serverFile, caddyFile: edgePolicy === null ? null : caddyFile };
}

function relativeToRepo(repoRoot: string, file: string): string {
  const rel = resolve(file).slice(resolve(repoRoot).length).replace(/^[\\/]/, "");
  return rel.replace(/\\/g, "/");
}

export async function main(argv: string[] = process.argv.slice(2)): Promise<number> {
  const parsed = parseArgs(argv, { root: "string", server: "string", caddy: "string", json: "string" });
  if (parsed.unknown.length > 0) throw new Error(`unknown flag(s): ${parsed.unknown.join(" ")}`);
  const root = requireString(parsed.values, "root");
  const { report, serverFile, caddyFile } = await analyseStaticPolicy({
    root,
    serverFile: optionalString(parsed.values, "server"),
    caddyFile: optionalString(parsed.values, "caddy"),
  });

  const jsonFile = optionalString(parsed.values, "json");
  if (jsonFile !== undefined) await writeJson(resolve(jsonFile), { root: resolve(root), serverFile, caddyFile, ...report });

  console.log(`[q2-static] root: ${resolve(root)}`);
  console.log(`[q2-static] server policy source: ${serverFile ?? "(not found)"}`);
  console.log(`[q2-static] edge policy source:   ${caddyFile ?? "(not found)"}`);
  console.log(`[q2-static] counts: ${JSON.stringify(report.counts)}`);
  console.log(`[q2-static] compressible: ${formatBytes(report.compressibleBytes)}  already-compressed: ${formatBytes(report.incompressibleBytes)}`);
  console.log("[q2-static] findings:");
  for (const finding of report.findings) {
    console.log(`  [${finding.severity}] ${finding.id}: ${finding.title}`);
    console.log(`      ${finding.detail}`);
    for (const evidence of finding.evidence.slice(0, 8)) console.log(`      evidence: ${evidence}`);
  }
  if (report.findings.length === 0) console.log("  (none)");
  console.log("[q2-static] recommendations (path -> Cache-Control):");
  for (const item of report.recommendations) {
    console.log(`  ${item.kind.padEnd(16)} ${item.cacheControl.padEnd(48)} ${item.path}`);
  }
  const blockers = report.findings.filter(finding => finding.severity === "blocker");
  if (blockers.length > 0) {
    console.error(`[q2-static] ${blockers.length} blocker-level finding(s); no configuration was changed`);
    return 1;
  }
  console.log("[q2-static] no blocker-level findings; no configuration was changed");
  return 0;
}

const invokedDirectly = process.argv[1] !== undefined && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;
if (invokedDirectly) {
  main().then(
    code => process.exit(code),
    error => {
      console.error(`[q2-static] error: ${error instanceof Error ? error.message : String(error)}`);
      process.exit(2);
    },
  );
}
