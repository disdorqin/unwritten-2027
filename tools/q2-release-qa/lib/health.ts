/**
 * Health-check planning and evaluation. Pure logic only; the HTTP calls live in
 * `healthcheck.ts`. Every probe target must be loopback.
 */

const LOOPBACK_HOSTS = new Set(["127.0.0.1", "::1", "localhost", "[::1]"]);

export function assertLoopbackHost(host: string): void {
  const normalised = host.trim().toLowerCase().replace(/^\[|\]$/g, "");
  if (!LOOPBACK_HOSTS.has(normalised)) {
    throw new Error(`refusing to probe non-loopback host ${JSON.stringify(host)}; this tool only talks to 127.0.0.1`);
  }
}

export function isLoopbackUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;
    return LOOPBACK_HOSTS.has(parsed.hostname.toLowerCase().replace(/^\[|\]$/g, ""));
  } catch {
    return false;
  }
}

export type Probe = {
  id: string;
  path: string;
  method: "GET" | "HEAD";
  expectStatus: number[];
  expectContentType?: string;
  critical: boolean;
  /** When true a non-2xx answer is recorded as information, not as a failure. */
  informational?: boolean;
  note?: string;
};

export type ProbeResult = {
  id: string;
  path: string;
  method: "GET" | "HEAD";
  status: number | null;
  contentType: string | null;
  cacheControl: string | null;
  bytes: number;
  durationMs: number;
  error: string | null;
};

export type ProbeEvaluation = { id: string; ok: boolean; critical: boolean; problems: string[]; observations: string[] };

export function evaluateProbe(probe: Probe, result: ProbeResult): ProbeEvaluation {
  const problems: string[] = [];
  const observations: string[] = [];
  if (result.error !== null) {
    problems.push(`request failed: ${result.error}`);
    return { id: probe.id, ok: false, critical: probe.critical, problems, observations };
  }
  if (result.status === null) {
    problems.push("no status code");
    return { id: probe.id, ok: false, critical: probe.critical, problems, observations };
  }
  if (!probe.expectStatus.includes(result.status)) {
    problems.push(`status ${result.status}, expected one of ${probe.expectStatus.join("/")}`);
  }
  if (probe.expectContentType !== undefined) {
    const actual = (result.contentType ?? "").toLowerCase();
    if (!actual.includes(probe.expectContentType.toLowerCase())) {
      problems.push(`content-type ${JSON.stringify(result.contentType)}, expected to include ${probe.expectContentType}`);
    }
  }
  if (result.status >= 500) problems.push("server-side error status");
  if (result.cacheControl !== null) observations.push(`cache-control: ${result.cacheControl}`);
  if (probe.note !== undefined) observations.push(probe.note);
  const ok = problems.length === 0;
  return { id: probe.id, ok: ok || probe.informational === true, critical: probe.critical, problems, observations };
}

export type ProbeSummary = {
  ok: boolean;
  total: number;
  passed: number;
  failed: string[];
  criticalFailed: string[];
};

export function summariseProbes(evaluations: ProbeEvaluation[]): ProbeSummary {
  const failed = evaluations.filter(evaluation => !evaluation.ok).map(evaluation => evaluation.id);
  const criticalFailed = evaluations.filter(evaluation => !evaluation.ok && evaluation.critical).map(evaluation => evaluation.id);
  return { ok: criticalFailed.length === 0, total: evaluations.length, passed: evaluations.length - failed.length, failed, criticalFailed };
}

/** Collect `src` / `href` references to built assets out of an HTML document. */
export function extractAssetRefs(html: string): string[] {
  const refs: string[] = [];
  const pattern = /(?:src|href)\s*=\s*["']([^"']+)["']/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(html)) !== null) {
    const value = match[1] as string;
    if (value.startsWith("/") && !value.startsWith("//")) refs.push(value);
  }
  return [...new Set(refs)].sort();
}

export type ProbePlanOptions = {
  /** Extra entry documents that must be reachable, e.g. town.html. */
  entries?: string[];
  /** Asset paths extracted from the fetched entry document. */
  assets?: string[];
  /** Extra API-ish routes to probe; expected status is supplied by the caller. */
  apiRoutes?: { path: string; expectStatus: number[] }[];
  /** Probe the SPA fallback with a path that cannot exist. */
  unknownPath?: string;
};

export function buildProbePlan(options: ProbePlanOptions = {}): Probe[] {
  const probes: Probe[] = [
    {
      id: "healthz",
      path: "/healthz",
      method: "GET",
      expectStatus: [200],
      expectContentType: "application/json",
      critical: true,
      note: "health endpoint must answer JSON and must not be cached",
    },
    {
      id: "root",
      path: "/",
      method: "GET",
      expectStatus: [200],
      expectContentType: "text/html",
      critical: true,
    },
  ];
  for (const entry of options.entries ?? []) {
    probes.push({ id: `entry:${entry}`, path: `/${entry.replace(/^\//, "")}`, method: "GET", expectStatus: [200], expectContentType: "text/html", critical: true });
  }
  for (const asset of options.assets ?? []) {
    probes.push({ id: `asset:${asset}`, path: asset, method: "GET", expectStatus: [200], critical: true });
  }
  for (const route of options.apiRoutes ?? []) {
    probes.push({ id: `api:${route.path}`, path: route.path, method: "GET", expectStatus: route.expectStatus, critical: true });
  }
  if (options.unknownPath !== undefined) {
    probes.push({
      id: "spa-fallback",
      path: options.unknownPath,
      method: "GET",
      expectStatus: [200, 404],
      critical: false,
      informational: true,
      note: "records whether unknown paths fall through to the SPA entry",
    });
  }
  return probes;
}

/** Exponential-ish backoff, capped, so a cold server gets time to bind. */
export function computeRetrySchedule(retries: number, intervalMs: number, maxIntervalMs = 5000): number[] {
  const schedule: number[] = [];
  let delay = Math.max(0, intervalMs);
  for (let i = 0; i < Math.max(0, retries); i += 1) {
    schedule.push(Math.min(delay, maxIntervalMs));
    delay = Math.round(delay * 1.5);
  }
  return schedule;
}

export type HealthConfigBody = { ok: boolean; iceServers?: unknown };

export function evaluateHealthBody(body: string): { ok: boolean; problems: string[] } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    return { ok: false, problems: ["health body is not valid JSON"] };
  }
  if (parsed === null || typeof parsed !== "object") return { ok: false, problems: ["health body is not a JSON object"] };
  const config = parsed as HealthConfigBody;
  const problems: string[] = [];
  if (config.ok !== true) problems.push("health body does not report ok:true");
  if (config.iceServers !== undefined && !Array.isArray(config.iceServers)) problems.push("iceServers is present but not an array");
  return { ok: problems.length === 0, problems };
}
