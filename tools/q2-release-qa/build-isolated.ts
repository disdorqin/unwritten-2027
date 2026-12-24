/**
 * Isolated build pre-check.
 *
 * Runs the same three commands as `npm run build` (client typecheck, vite build,
 * server build) but writes every artifact into an isolated scratch directory, so
 * the repository's own `dist/` is never touched.
 *
 *   node --import tsx tools/q2-release-qa/build-isolated.ts [--out <dir>] [--isolate-source | --from-git <ref>]
 *        [--no-extra] [--skip a,b] [--keep-going] [--json <file>]
 *
 * `--from-git <ref>` stages the committed build inputs of a ref (read-only
 * `git archive` + system `tar`), so a dirty working tree from another lane
 * cannot influence the candidate build. Staging modes also copy `docs/` and
 * `assets-source/` because tests and tools import JSON from them; `--no-extra`
 * skips those large trees (the typecheck step then fails with TS2307).
 *
 * Nothing here deploys, and nothing here talks to the network.
 */
import { spawn, spawnSync } from "node:child_process";
import { existsSync, symlinkSync } from "node:fs";
import { cp, mkdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  buildManifest,
  fingerprintTree,
  formatBytes,
  isInside,
  nowStamp,
  optionalBoolean,
  optionalString,
  parseArgs,
  tailLines,
  writeJson,
} from "./lib/common.ts";

const HERE = dirname(fileURLToPath(import.meta.url));

export type BuildStep = {
  name: string;
  command: string[];
  cwd: string;
  exitCode: number | null;
  signal: string | null;
  durationMs: number;
  ok: boolean;
  outputTail: string;
};

export type BuildReport = {
  tool: string;
  startedAt: string;
  finishedAt: string;
  durationMs: number;
  mode: "redirect-output" | "staged-source" | "git-snapshot";
  repoRoot: string;
  buildRoot: string;
  isolatedRoot: string;
  git: { head: string | null; branch: string | null; sourceRef: string | null; sourceSha: string | null };
  steps: BuildStep[];
  artifacts: { path: string; fileCount: number; totalBytes: number; files: { path: string; bytes: number; sha256: string }[] } | null;
  repoPollution: { tree: string; unchanged: boolean; before: unknown; after: unknown }[];
  ok: boolean;
  failureReason: string | null;
};

function gitReadOnly(repoRoot: string, args: string[]): { ok: boolean; stdout: string } {
  const result = spawnSync("git", args, { cwd: repoRoot, encoding: "utf8", shell: false });
  return { ok: result.status === 0, stdout: (result.stdout ?? "").trim() };
}

export function resolveRepoRoot(startDir: string): string {
  const result = spawnSync("git", ["rev-parse", "--show-toplevel"], { cwd: startDir, encoding: "utf8", shell: false });
  if (result.status === 0 && typeof result.stdout === "string" && result.stdout.trim().length > 0) {
    return resolve(result.stdout.trim());
  }
  return resolve(HERE, "..", "..");
}

/** An isolated root may live in the system temp dir, or under the gitignored `artifacts/` tree. Never elsewhere in the repo. */
export function assertIsolatedTarget(repoRoot: string, isolatedRoot: string): void {
  const target = resolve(isolatedRoot);
  if (!isInside(repoRoot, target)) return;
  const artifacts = resolve(repoRoot, "artifacts");
  if (target === artifacts || !isInside(artifacts, target)) {
    throw new Error(
      `refusing to build into ${target}: it is inside the repository but not under the gitignored ${artifacts}. ` +
        "Pick a system temp directory or an artifacts/ subdirectory.",
    );
  }
}

export function defaultIsolatedRoot(shortSha: string): string {
  return join(tmpdir(), "q2-release-qa", `${nowStamp()}-${shortSha}`);
}

async function runStep(name: string, command: string[], cwd: string, env: NodeJS.ProcessEnv): Promise<BuildStep> {
  const started = Date.now();
  const chunks: string[] = [];
  const exit = await new Promise<{ code: number | null; signal: string | null; error: Error | null }>(done => {
    const child = spawn(process.execPath, command, { cwd, env, shell: false });
    child.stdout?.on("data", data => chunks.push(String(data)));
    child.stderr?.on("data", data => chunks.push(String(data)));
    child.on("error", error => done({ code: null, signal: null, error }));
    child.on("close", (code, signal) => done({ code, signal, error: null }));
  });
  const output = chunks.join("");
  const durationMs = Date.now() - started;
  const ok = exit.error === null && exit.code === 0;
  const failure = exit.error !== null ? `\nspawn error: ${exit.error.message}` : "";
  return {
    name,
    command: [process.execPath, ...command],
    cwd,
    exitCode: exit.code,
    signal: exit.signal,
    durationMs,
    ok,
    outputTail: tailLines(`${output}${failure}`, 40),
  };
}

const STAGE_FILES = [
  "package.json",
  "package-lock.json",
  "tsconfig.json",
  "tsconfig.server.json",
  "vite.config.ts",
  "playwright.config.ts",
  "index.html",
  "town.html",
  "v4-candidate.html",
  "v4-slice.html",
];
const STAGE_DIRS = ["src", "public", "tests", "tools"];
/**
 * `tests/` and `tools/voxel-tavern/**` import JSON from these trees, so the
 * typecheck step fails without them. They are large (hundreds of MB), which is
 * why `--no-extra` exists for runs that only need the bundle build.
 */
const STAGE_EXTRA_DIRS = ["docs", "assets-source"];

export async function stageSource(repoRoot: string, stageRoot: string, includeExtra = true): Promise<string[]> {
  const copied: string[] = [];
  await mkdir(stageRoot, { recursive: true });
  for (const file of STAGE_FILES) {
    const from = join(repoRoot, file);
    if (!existsSync(from)) continue;
    await cp(from, join(stageRoot, file), { recursive: false });
    copied.push(file);
  }
  for (const dir of [...STAGE_DIRS, ...(includeExtra ? STAGE_EXTRA_DIRS : [])]) {
    const from = join(repoRoot, dir);
    if (!existsSync(from)) continue;
    await cp(from, join(stageRoot, dir), { recursive: true });
    copied.push(`${dir}/`);
  }
  const modules = join(repoRoot, "node_modules");
  if (!existsSync(modules)) throw new Error(`cannot stage: ${modules} is missing`);
  const link = join(stageRoot, "node_modules");
  if (!existsSync(link)) symlinkSync(modules, link, "junction");
  return copied;
}

/**
 * Stage the build inputs of a committed ref with read-only git plumbing
 * (`git rev-parse`, `git cat-file`, `git archive`) plus the system `tar`.
 * Untracked in-flight files from other lanes never enter the snapshot.
 */
export async function stageFromGit(repoRoot: string, ref: string, stageRoot: string, includeExtra = true): Promise<{ sha: string; copied: string[] }> {
  const verify = gitReadOnly(repoRoot, ["rev-parse", "--verify", "--quiet", `${ref}^{commit}`]);
  if (!verify.ok || verify.stdout.length === 0) throw new Error(`ref ${ref} does not resolve to a local commit`);
  const sha = verify.stdout;
  const wanted = [...STAGE_FILES, ...STAGE_DIRS, ...(includeExtra ? STAGE_EXTRA_DIRS : [])];
  const present = wanted.filter(path => gitReadOnly(repoRoot, ["cat-file", "-e", `${sha}:${path}`]).ok);
  if (present.length === 0) throw new Error(`ref ${sha} has none of the expected build inputs`);

  await mkdir(stageRoot, { recursive: true });
  // The archive is written inside the stage root and extracted with a relative
  // path: GNU tar treats `C:\...` as a remote host specification.
  const tarName = `.q2-stage-${sha.slice(0, 9)}.tar`;
  const tarFile = join(stageRoot, tarName);
  const archive = spawnSync("git", ["-c", "core.autocrlf=false", "-c", "core.eol=lf", "archive", "--format=tar", "-o", tarFile, sha, "--", ...present], { cwd: repoRoot, encoding: "utf8", shell: false });
  if (archive.status !== 0) {
    await rm(tarFile, { force: true });
    throw new Error(`git archive failed for ${sha}: ${(archive.stderr ?? "").trim() || "unknown error"}`);
  }
  const extract = spawnSync("tar", ["-xf", tarName], { cwd: stageRoot, encoding: "utf8", shell: false });
  await rm(tarFile, { force: true });
  if (extract.error !== undefined) throw new Error(`tar is required for --from-git staging: ${extract.error.message}`);
  if (extract.status !== 0) throw new Error(`tar extraction failed: ${(extract.stderr ?? "").trim() || "unknown error"}`);

  const modules = join(repoRoot, "node_modules");
  if (!existsSync(modules)) throw new Error(`cannot stage: ${modules} is missing`);
  const link = join(stageRoot, "node_modules");
  if (!existsSync(link)) symlinkSync(modules, link, "junction");
  return { sha, copied: present };
}

export async function main(argv: string[] = process.argv.slice(2)): Promise<number> {
  const parsed = parseArgs(argv, {
    out: "string",
    json: "string",
    skip: "string",
    "isolate-source": "boolean",
    "from-git": "string",
    "no-extra": "boolean",
    "keep-going": "boolean",
  });
  if (parsed.unknown.length > 0) throw new Error(`unknown flag(s): ${parsed.unknown.join(" ")}`);

  const repoRoot = resolveRepoRoot(HERE);
  const head = gitReadOnly(repoRoot, ["rev-parse", "HEAD"]);
  const branch = gitReadOnly(repoRoot, ["rev-parse", "--abbrev-ref", "HEAD"]);
  const shortSha = head.ok ? head.stdout.slice(0, 9) : "unknown";

  const isolatedRoot = resolve(optionalString(parsed.values, "out") ?? defaultIsolatedRoot(shortSha));
  assertIsolatedTarget(repoRoot, isolatedRoot);
  const isolateSource = optionalBoolean(parsed.values, "isolate-source") === true;
  const fromGit = optionalString(parsed.values, "from-git");
  const includeExtra = optionalBoolean(parsed.values, "no-extra") !== true;
  if (isolateSource && fromGit !== undefined) throw new Error("use either --isolate-source or --from-git, not both");
  const skip = new Set((optionalString(parsed.values, "skip") ?? "").split(",").map(s => s.trim()).filter(Boolean));
  const keepGoing = optionalBoolean(parsed.values, "keep-going") === true;

  const startedAt = new Date();
  const startedMs = Date.now();
  await rm(isolatedRoot, { recursive: true, force: true });
  await mkdir(join(isolatedRoot, "dist", "client"), { recursive: true });
  await mkdir(join(isolatedRoot, "dist", "server"), { recursive: true });

  let buildRoot = repoRoot;
  let stagedFiles: string[] = [];
  let sourceRef: string | null = null;
  let sourceSha: string | null = null;
  if (fromGit !== undefined) {
    const staged = await stageFromGit(repoRoot, fromGit, isolatedRoot, includeExtra);
    stagedFiles = staged.copied;
    sourceRef = fromGit;
    sourceSha = staged.sha;
    buildRoot = isolatedRoot;
  } else if (isolateSource) {
    stagedFiles = await stageSource(repoRoot, isolatedRoot, includeExtra);
    buildRoot = isolatedRoot;
  }

  const watchedTrees = [join(repoRoot, "dist"), join(repoRoot, "node_modules", ".vite-temp")];
  const before = await Promise.all(watchedTrees.map(tree => fingerprintTree(tree)));

  const clientOut = join(isolatedRoot, "dist", "client");
  const serverOut = join(isolatedRoot, "dist", "server");
  const plan: { name: string; command: string[] }[] = [
    { name: "tsc-client-typecheck", command: [join("node_modules", "typescript", "bin", "tsc"), "--noEmit"] },
    { name: "vite-build", command: [join("node_modules", "vite", "bin", "vite.js"), "build", "--outDir", clientOut] },
    { name: "tsc-server-build", command: [join("node_modules", "typescript", "bin", "tsc"), "-p", "tsconfig.server.json", "--outDir", serverOut] },
  ];

  const steps: BuildStep[] = [];
  let failureReason: string | null = null;
  for (const item of plan) {
    if (skip.has(item.name)) {
      steps.push({ name: item.name, command: item.command, cwd: buildRoot, exitCode: null, signal: null, durationMs: 0, ok: true, outputTail: "(skipped)" });
      continue;
    }
    process.stdout.write(`[q2-build] ${item.name} ...\n`);
    const step = await runStep(item.name, item.command, buildRoot, { ...process.env, CI: "1" });
    steps.push(step);
    process.stdout.write(`[q2-build] ${item.name} exit=${step.exitCode} ${(step.durationMs / 1000).toFixed(1)}s\n`);
    if (!step.ok) {
      failureReason = `step ${item.name} failed with exit code ${step.exitCode}${step.signal === null ? "" : ` (signal ${step.signal})`}`;
      if (!keepGoing) break;
    }
  }

  const after = await Promise.all(watchedTrees.map(tree => fingerprintTree(tree)));
  const repoPollution = watchedTrees.map((tree, index) => {
    const a = before[index];
    const b = after[index];
    const unchanged = a.exists === b.exists && a.fileCount === b.fileCount && a.totalBytes === b.totalBytes && a.newestMtimeMs === b.newestMtimeMs;
    return { tree: relative(repoRoot, tree) || ".", unchanged, before: a, after: b };
  });

  const artifacts = await buildManifest(join(isolatedRoot, "dist"));
  const finishedAt = new Date();
  const report: BuildReport = {
    tool: "q2-release-qa/build-isolated",
    startedAt: startedAt.toISOString(),
    finishedAt: finishedAt.toISOString(),
    durationMs: Date.now() - startedMs,
    mode: fromGit !== undefined ? "git-snapshot" : isolateSource ? "staged-source" : "redirect-output",
    repoRoot,
    buildRoot,
    isolatedRoot,
    git: { head: head.ok ? head.stdout : null, branch: branch.ok ? branch.stdout : null, sourceRef, sourceSha },
    steps,
    artifacts: {
      path: join(isolatedRoot, "dist"),
      fileCount: artifacts.fileCount,
      totalBytes: artifacts.totalBytes,
      files: artifacts.files,
    },
    repoPollution,
    ok: failureReason === null,
    failureReason,
  };
  const reportFile = resolve(optionalString(parsed.values, "json") ?? join(isolatedRoot, "build-report.json"));
  await writeJson(reportFile, report);

  console.log(`[q2-build] mode=${report.mode}`);
  if (sourceSha !== null) console.log(`[q2-build] snapshot ref ${sourceRef} -> ${sourceSha}`);
  if (stagedFiles.length > 0) console.log(`[q2-build] staged inputs: ${stagedFiles.join(", ")}`);
  console.log(`[q2-build] isolated root: ${isolatedRoot}`);
  console.log(`[q2-build] report: ${reportFile}`);
  for (const step of steps) {
    console.log(`  - ${step.name}: ${step.ok ? "ok" : "FAILED"} exit=${step.exitCode} ${(step.durationMs / 1000).toFixed(1)}s`);
  }
  console.log(`  artifacts: ${artifacts.fileCount} files, ${formatBytes(artifacts.totalBytes)}`);
  for (const tree of repoPollution) {
    console.log(`  repo tree ${tree.tree}: ${tree.unchanged ? "unchanged" : "CHANGED"}`);
  }
  if (failureReason !== null) {
    console.error(`[q2-build] FAILED: ${failureReason}`);
    for (const step of steps.filter(s => !s.ok)) {
      console.error(`--- ${step.name} output (tail) ---`);
      console.error(step.outputTail);
    }
    return 1;
  }
  return 0;
}

const invokedDirectly = process.argv[1] !== undefined && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;
if (invokedDirectly) {
  main().then(
    code => process.exit(code),
    error => {
      console.error(`[q2-build] error: ${error instanceof Error ? error.message : String(error)}`);
      process.exit(2);
    },
  );
}
