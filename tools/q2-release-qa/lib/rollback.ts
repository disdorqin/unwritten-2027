/**
 * Rollback feasibility pre-check. Pure judgement over data the CLI collected
 * with read-only git plumbing. This module never moves a ref, never checks out,
 * and never touches a data directory.
 */

export type RefState = {
  ref: string;
  resolved: string | null;
  objectType: string | null;
};

export type RequiredFileState = {
  path: string;
  candidatePresent: boolean;
  targetPresent: boolean;
};

export type ChangedPath = { status: string; path: string };

export type RollbackInput = {
  candidate: RefState;
  target: RefState;
  requiredFiles: RequiredFileState[];
  changedPaths: ChangedPath[];
  /** true when the rollback target is an ancestor of the candidate (a plain rewind). */
  targetIsAncestor: boolean | null;
  /** Package completeness verdicts, when a built package was supplied for a ref. */
  candidatePackage: { ok: boolean; problems: string[] } | null;
  targetPackage: { ok: boolean; problems: string[] } | null;
  lockfileChanged: boolean;
};

export type RollbackVerdict = "feasible" | "feasible-with-caution" | "blocked";

export type Signal = { path: string; kind: string; reason: string; irreversible: boolean };

export type RollbackReport = {
  verdict: RollbackVerdict;
  blockers: string[];
  cautions: string[];
  notes: string[];
  irreversible: Signal[];
  signals: Signal[];
  areas: Record<string, number>;
  keyChanges: string[];
  changedCount: number;
};

const AREA_RULES: { area: string; pattern: RegExp }[] = [
  // Deployment inputs are checked first: they also live under tools/ and .github/.
  { area: "deploy", pattern: /^(?:Dockerfile|docker-compose|tools\/compose|tools\/Caddyfile|\.github\/)/ },
  { area: "client", pattern: /^src\/client\// },
  { area: "server", pattern: /^src\/(?:server|host|presence)\// },
  { area: "shared", pattern: /^src\/shared\// },
  { area: "net", pattern: /^src\/net\// },
  { area: "assets", pattern: /^(?:public|assets-source)\// },
  { area: "tests", pattern: /^tests\// },
  { area: "tools", pattern: /^tools\// },
  { area: "docs", pattern: /^docs\// },
];

export function areaOf(path: string): string {
  for (const rule of AREA_RULES) if (rule.pattern.test(path)) return rule.area;
  if (path === "package.json" || path === "package-lock.json") return "deps";
  if (path.startsWith("src/")) return "src-other";
  return "root-other";
}

export function summariseAreas(changedPaths: ChangedPath[]): Record<string, number> {
  const areas: Record<string, number> = {};
  for (const change of changedPaths) {
    const area = areaOf(change.path);
    areas[area] = (areas[area] ?? 0) + 1;
  }
  return Object.fromEntries(Object.entries(areas).sort((a, b) => (a[0] < b[0] ? -1 : 1)));
}

const IRREVERSIBLE_RULES: { kind: string; test: RegExp; reason: string; irreversible: boolean }[] = [
  { kind: "data-file", test: /(^|\/)data\/|\.jsonl$|\.sqlite3?$|\.db$/i, reason: "persistent data file changed; rolling the code back does not roll the data back", irreversible: true },
  { kind: "migration", test: /(^|\/)migrations?\/|\.sql$/i, reason: "schema migration file changed; verify the target version can read data written by the candidate", irreversible: true },
  { kind: "wire-protocol", test: /^src\/shared\/protocol\.ts$|^src\/net\//, reason: "wire protocol / transport changed; old and new nodes may not interoperate", irreversible: false },
  { kind: "persistence-format", test: /^src\/(?:server\/letters|shared\/(?:level|simulation))/, reason: "simulation or persistence code changed; check saved-state compatibility", irreversible: false },
  { kind: "deps", test: /^(?:package\.json|package-lock\.json)$/, reason: "dependency set changed; the rollback target needs its own install", irreversible: false },
  { kind: "deploy-config", test: /^(?:Dockerfile|docker-compose|tools\/compose|tools\/Caddyfile|\.github\/)/, reason: "deployment configuration changed; owned by the deployment line, not by release QA", irreversible: false },
  { kind: "build-config", test: /^(?:vite\.config\.ts|tsconfig(?:\.server)?\.json)$/, reason: "build configuration changed; the rollback target builds with different settings", irreversible: false },
];

export function detectSignals(changedPaths: ChangedPath[]): Signal[] {
  const seen = new Set<string>();
  const out: Signal[] = [];
  for (const change of changedPaths) {
    for (const rule of IRREVERSIBLE_RULES) {
      if (!rule.test.test(change.path)) continue;
      const key = `${rule.kind}:${change.path}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ path: change.path, kind: rule.kind, reason: rule.reason, irreversible: rule.irreversible });
    }
  }
  return out.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
}

const KEY_PATH_PRIORITY = [
  /^package(-lock)?\.json$/,
  /^vite\.config\.ts$/,
  /^tsconfig/,
  /^Dockerfile/,
  /^tools\/compose/,
  /^tools\/Caddyfile/,
  /^src\/server\//,
  /^src\/shared\/protocol/,
  /^src\/net\//,
  /^index\.html$/,
];

export function pickKeyChanges(changedPaths: ChangedPath[], limit = 20): string[] {
  const paths = changedPaths.map(change => change.path);
  const picked: string[] = [];
  for (const rule of KEY_PATH_PRIORITY) {
    for (const path of paths) if (rule.test(path) && !picked.includes(path)) picked.push(path);
  }
  for (const path of paths) {
    if (picked.length >= limit) break;
    if (!picked.includes(path)) picked.push(path);
  }
  return picked.slice(0, limit);
}

export function assessRollback(input: RollbackInput): RollbackReport {
  const blockers: string[] = [];
  const cautions: string[] = [];
  const notes: string[] = [];

  if (input.candidate.resolved === null) blockers.push(`candidate ref ${input.candidate.ref} does not resolve to a local object`);
  if (input.target.resolved === null) blockers.push(`rollback target ref ${input.target.ref} does not resolve to a local object`);
  if (input.candidate.resolved !== null && input.candidate.objectType !== "commit") {
    blockers.push(`candidate ${input.candidate.ref} resolves to a ${input.candidate.objectType}, not a commit`);
  }
  if (input.target.resolved !== null && input.target.objectType !== "commit") {
    blockers.push(`rollback target ${input.target.ref} resolves to a ${input.target.objectType}, not a commit`);
  }
  if (input.candidate.resolved !== null && input.candidate.resolved === input.target.resolved) {
    notes.push("candidate and target resolve to the same commit; a rollback would be a no-op");
  }

  for (const file of input.requiredFiles) {
    if (!file.candidatePresent) blockers.push(`candidate is missing required build input ${file.path}`);
    if (!file.targetPresent) blockers.push(`rollback target is missing required build input ${file.path}`);
  }

  if (input.candidatePackage !== null && !input.candidatePackage.ok) {
    cautions.push(`candidate package is not complete: ${input.candidatePackage.problems.join("; ")}`);
  }
  if (input.targetPackage !== null && !input.targetPackage.ok) {
    blockers.push(`rollback target package is not complete: ${input.targetPackage.problems.join("; ")}`);
  }

  const signals = detectSignals(input.changedPaths);
  const irreversible = signals.filter(signal => signal.irreversible);
  if (irreversible.length > 0) {
    blockers.push(
      `${irreversible.length} changed path(s) look like data or schema migrations; a code rollback alone may not restore a working state`,
    );
  }
  for (const signal of signals) {
    if (signal.irreversible) continue;
    if (signal.kind === "wire-protocol") cautions.push(`${signal.path}: ${signal.reason}`);
    else if (signal.kind === "deploy-config") notes.push(`${signal.path}: ${signal.reason}`);
    else cautions.push(`${signal.path}: ${signal.reason}`);
  }

  if (input.lockfileChanged) cautions.push("package-lock.json differs between candidate and target; the rollback needs its own dependency install");
  if (input.targetIsAncestor === false) {
    cautions.push("the rollback target is not an ancestor of the candidate; rolling back discards commits that are not in the target");
  }
  if (input.targetIsAncestor === null) notes.push("ancestry could not be determined");

  if (input.changedPaths.length === 0) notes.push("no file differences between candidate and target");

  const verdict: RollbackVerdict = blockers.length > 0 ? "blocked" : cautions.length > 0 ? "feasible-with-caution" : "feasible";
  return {
    verdict,
    blockers,
    cautions,
    notes,
    irreversible,
    signals,
    areas: summariseAreas(input.changedPaths),
    keyChanges: pickKeyChanges(input.changedPaths),
    changedCount: input.changedPaths.length,
  };
}

/** Raw Git paths: renames are emitted as D + A so neither side can hide a migration. */
export function parseNameStatus(text: string): ChangedPath[] {
  if (!text) return [];
  const fields = text.split("\0");
  if (fields.pop() !== "" || fields.length % 2) throw Error("truncated git name-status");
  const out: ChangedPath[] = [];
  for (let i = 0; i < fields.length; i += 2) {
    const status = fields[i]!, path = fields[i+1]!;
    if (!/^[ADMTUXB]$/.test(status) || !path) throw Error("invalid git name-status");
    out.push({ status, path });
  }
  return out;
}

export const DEFAULT_REQUIRED_BUILD_INPUTS = [
  "package.json",
  "package-lock.json",
  "tsconfig.json",
  "tsconfig.server.json",
  "vite.config.ts",
  "index.html",
  "src/server/index.ts",
];
