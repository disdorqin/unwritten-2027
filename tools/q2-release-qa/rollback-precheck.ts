/**
 * Rollback feasibility pre-check.
 *
 *   node --import tsx tools/q2-release-qa/rollback-precheck.ts --candidate <ref> --target <ref>
 *        [--candidate-package <dir>] [--target-package <dir>] [--entry-prefix client] [--json <report.json>]
 *
 * Pre-check only: it resolves refs, reads trees and diffs with read-only git
 * plumbing, and judges feasibility. It never checks out, resets, tags, pushes or
 * otherwise moves anything, and it never touches a data directory.
 */
import { spawnSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { buildManifest, optionalString, parseArgs, requireString, writeJson } from "./lib/common.ts";
import { defaultOversizeRules, evaluatePackageIntegrity, readViteHtmlEntries } from "./lib/manifest.ts";
import { assessRollback, DEFAULT_REQUIRED_BUILD_INPUTS, parseNameStatus, type ChangedPath, type RefState, type RollbackReport } from "./lib/rollback.ts";
import { resolveRepoRoot } from "./build-isolated.ts";

const HERE = dirname(fileURLToPath(import.meta.url));

/** Only these git subcommands may ever be invoked by this tool. */
const READ_ONLY_GIT = new Set(["rev-parse", "cat-file", "diff", "merge-base", "ls-tree", "show", "status"]);

export function gitReadOnly(repoRoot: string, args: string[]): { status: number | null; stdout: string; stderr: string } {
  const subcommand = args[0];
  if (subcommand === undefined || !READ_ONLY_GIT.has(subcommand)) {
    throw new Error(`refusing to run non-allowlisted git subcommand: ${String(subcommand)}`);
  }
  const result = spawnSync("git", args, { cwd: repoRoot, encoding: "utf8", shell: false, maxBuffer: 64 * 1024 * 1024 });
  return { status: result.status, stdout: result.stdout ?? "", stderr: result.stderr ?? "" };
}

export function resolveRef(repoRoot: string, ref: string): RefState {
  const verify = gitReadOnly(repoRoot, ["rev-parse", "--verify", "--quiet", `${ref}^{commit}`]);
  if (verify.status !== 0) return { ref, resolved: null, objectType: null };
  const resolved = verify.stdout.trim();
  const type = gitReadOnly(repoRoot, ["cat-file", "-t", resolved]);
  return { ref, resolved: resolved.length > 0 ? resolved : null, objectType: type.status === 0 ? type.stdout.trim() : null };
}

export function isAncestor(repoRoot: string, ancestor: string, descendant: string): boolean | null {
  const result = gitReadOnly(repoRoot, ["merge-base", "--is-ancestor", ancestor, descendant]);
  if (result.status === 0) return true;
  if (result.status === 1) return false;
  return null;
}

export function changedPathsBetween(repoRoot: string, from: string, to: string): ChangedPath[] {
  const diff = gitReadOnly(repoRoot, ["diff", "--name-status", "-z", "--no-renames", from, to, "--"]);
  if (diff.status !== 0) throw new Error(`git diff failed: ${diff.stderr.trim()}`);
  return parseNameStatus(diff.stdout);
}

export function fileExistsAt(repoRoot: string, sha: string, path: string): boolean {
  return gitReadOnly(repoRoot, ["cat-file", "-e", `${sha}:${path}`]).status === 0;
}

export function showFileAt(repoRoot: string, sha: string, path: string): string | null {
  const result = gitReadOnly(repoRoot, ["show", `${sha}:${path}`]);
  return result.status === 0 ? result.stdout : null;
}

async function packageVerdict(dir: string, repoRoot: string, sha: string | null, entryPrefix?: string): Promise<{ ok: boolean; problems: string[] }> {
  const manifest = await buildManifest(dir);
  const viteConfig = sha === null ? null : showFileAt(repoRoot, sha, "vite.config.ts");
  const entries = viteConfig === null ? ["index.html"] : readViteHtmlEntries(viteConfig);
  const prefix = entryPrefix === undefined || entryPrefix.length === 0 ? "" : `${entryPrefix.replace(/[\\/]+$/, "")}/`;
  const requiredPaths = entries.map(entry => `${prefix}${entry}`);
  const report = evaluatePackageIntegrity({
    files: manifest.files,
    totalBytes: manifest.totalBytes,
    requiredPaths,
    expected: null,
    oversizeRules: defaultOversizeRules(256 * 1024 * 1024),
    contentLeaks: [],
  });
  return { ok: report.ok, problems: report.problems };
}

export async function main(argv: string[] = process.argv.slice(2)): Promise<number> {
  const parsed = parseArgs(argv, {
    candidate: "string",
    target: "string",
    "candidate-package": "string",
    "target-package": "string",
    "entry-prefix": "string",
    json: "string",
  });
  if (parsed.unknown.length > 0) throw new Error(`unknown flag(s): ${parsed.unknown.join(" ")}`);
  const candidateRef = requireString(parsed.values, "candidate");
  const targetRef = requireString(parsed.values, "target");
  const repoRoot = resolveRepoRoot(HERE);

  const candidate = resolveRef(repoRoot, candidateRef);
  const target = resolveRef(repoRoot, targetRef);

  const requiredFiles = DEFAULT_REQUIRED_BUILD_INPUTS.map(path => ({
    path,
    candidatePresent: candidate.resolved === null ? false : fileExistsAt(repoRoot, candidate.resolved, path),
    targetPresent: target.resolved === null ? false : fileExistsAt(repoRoot, target.resolved, path),
  }));

  const changedPaths =
    candidate.resolved !== null && target.resolved !== null ? changedPathsBetween(repoRoot, target.resolved, candidate.resolved) : [];

  const targetIsAncestor =
    candidate.resolved !== null && target.resolved !== null ? isAncestor(repoRoot, target.resolved, candidate.resolved) : null;

  const candidatePackageDir = optionalString(parsed.values, "candidate-package");
  const targetPackageDir = optionalString(parsed.values, "target-package");
  const entryPrefix = optionalString(parsed.values, "entry-prefix");
  const candidatePackage =
    candidatePackageDir === undefined ? null : await packageVerdict(resolve(candidatePackageDir), repoRoot, candidate.resolved, entryPrefix);
  const targetPackage =
    targetPackageDir === undefined ? null : await packageVerdict(resolve(targetPackageDir), repoRoot, target.resolved, entryPrefix);

  const report: RollbackReport = assessRollback({
    candidate,
    target,
    requiredFiles,
    changedPaths,
    targetIsAncestor,
    candidatePackage,
    targetPackage,
    lockfileChanged: changedPaths.some(change => change.path === "package-lock.json"),
  });

  const jsonFile = optionalString(parsed.values, "json");
  if (jsonFile !== undefined) {
    await writeJson(resolve(jsonFile), {
      tool: "q2-release-qa/rollback-precheck",
      checkedAt: new Date().toISOString(),
      repoRoot,
      candidate,
      target,
      requiredFiles,
      targetIsAncestor,
      candidatePackage,
      targetPackage,
      ...report,
    });
  }

  console.log(`[q2-rollback] candidate ${candidate.ref} -> ${candidate.resolved ?? "UNRESOLVED"} (${candidate.objectType ?? "?"})`);
  console.log(`[q2-rollback] target    ${target.ref} -> ${target.resolved ?? "UNRESOLVED"} (${target.objectType ?? "?"})`);
  console.log(`[q2-rollback] target is ancestor of candidate: ${String(targetIsAncestor)}`);
  console.log(`[q2-rollback] changed paths: ${report.changedCount}`);
  console.log(`[q2-rollback] areas: ${JSON.stringify(report.areas)}`);
  for (const path of report.keyChanges) console.log(`    key change: ${path}`);
  for (const signal of report.irreversible) console.log(`    IRREVERSIBLE ${signal.kind}: ${signal.path} (${signal.reason})`);
  for (const blocker of report.blockers) console.error(`    blocker: ${blocker}`);
  for (const caution of report.cautions) console.log(`    caution: ${caution}`);
  for (const note of report.notes) console.log(`    note: ${note}`);
  console.log(`[q2-rollback] verdict: ${report.verdict}`);
  console.log("[q2-rollback] pre-check only: no ref was moved, no working tree was changed, no data directory was touched");
  return report.verdict === "blocked" ? 1 : 0;
}

const invokedDirectly = process.argv[1] !== undefined && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;
if (invokedDirectly) {
  main().then(
    code => process.exit(code),
    error => {
      console.error(`[q2-rollback] error: ${error instanceof Error ? error.message : String(error)}`);
      process.exit(2);
    },
  );
}
