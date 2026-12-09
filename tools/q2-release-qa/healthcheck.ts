/**
 * Local health check for an isolated server.
 *
 *   node --import tsx tools/q2-release-qa/healthcheck.ts --root <isolatedRoot> --spawn
 *   node --import tsx tools/q2-release-qa/healthcheck.ts --base-url http://127.0.0.1:34567
 *
 * Options: --port <n> --timeout-ms <n> --retries <n> --interval-ms <n> --entries a.html,b.html
 *          --api /path:200,/other:404 --ws --json <report.json> --no-spawn
 *
 * Only loopback hosts are accepted; any other host aborts before a socket is opened.
 * With `--spawn` the server's DATA_DIR points inside the isolated root, so no real
 * save data is read or written.
 */
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, symlinkSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { createServer } from "node:net";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { WebSocket } from "ws";
import {
  optionalBoolean,
  optionalNumber,
  optionalString,
  parseArgs,
  tailLines,
  writeJson,
} from "./lib/common.ts";
import {
  assertLoopbackHost,
  buildProbePlan,
  computeRetrySchedule,
  evaluateHealthBody,
  evaluateProbe,
  extractAssetRefs,
  summariseProbes,
  type Probe,
  type ProbeEvaluation,
  type ProbeResult,
} from "./lib/health.ts";
import { readViteHtmlEntries } from "./lib/manifest.ts";
import { resolveRepoRoot } from "./build-isolated.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const UNKNOWN_PATH = "/__q2_release_qa_unknown_path__";

export type HealthcheckOptions = {
  root?: string;
  baseUrl?: string;
  host: string;
  port?: number;
  timeoutMs: number;
  retries: number;
  intervalMs: number;
  entries?: string[];
  apiRoutes: { path: string; expectStatus: number[] }[];
  ws: boolean;
  spawn: boolean;
  json?: string;
};

export function parseApiRoutes(spec: string | undefined): { path: string; expectStatus: number[] }[] {
  if (spec === undefined || spec.trim().length === 0) return [];
  return spec.split(",").map(part => part.trim()).filter(Boolean).map(part => {
    const [path, statuses] = part.split(":");
    if (path === undefined || path.length === 0) throw new Error(`bad --api entry ${JSON.stringify(part)}`);
    const expectStatus = (statuses ?? "200").split("|").map(s => Number(s.trim())).filter(n => Number.isFinite(n));
    if (expectStatus.length === 0) throw new Error(`bad --api entry ${JSON.stringify(part)}`);
    return { path: path.startsWith("/") ? path : `/${path}`, expectStatus };
  });
}

async function freePort(host: string): Promise<number> {
  return new Promise<number>((done, fail) => {
    const server = createServer();
    server.on("error", fail);
    server.listen(0, host, () => {
      const address = server.address();
      const port = typeof address === "object" && address !== null ? address.port : 0;
      server.close(() => (port === 0 ? fail(new Error("could not obtain a free port")) : done(port)));
    });
  });
}

async function requestOnce(url: string, method: "GET" | "HEAD", timeoutMs: number): Promise<ProbeResult> {
  const started = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { method, signal: controller.signal, redirect: "manual" });
    const body = method === "HEAD" ? new Uint8Array(0) : new Uint8Array(await response.arrayBuffer());
    return {
      id: "",
      path: new URL(url).pathname,
      method,
      status: response.status,
      contentType: response.headers.get("content-type"),
      cacheControl: response.headers.get("cache-control"),
      bytes: body.byteLength,
      durationMs: Date.now() - started,
      error: null,
    };
  } catch (error) {
    return {
      id: "",
      path: new URL(url).pathname,
      method,
      status: null,
      contentType: null,
      cacheControl: null,
      bytes: 0,
      durationMs: Date.now() - started,
      error: error instanceof Error ? error.message : String(error),
    };
  } finally {
    clearTimeout(timer);
  }
}

async function waitForReady(url: string, timeoutMs: number, retries: number, intervalMs: number): Promise<boolean> {
  for (const delay of [0, ...computeRetrySchedule(retries, intervalMs)]) {
    if (delay > 0) await new Promise(done => setTimeout(done, delay));
    const result = await requestOnce(url, "GET", timeoutMs);
    if (result.status !== null && result.status < 500) return true;
  }
  return false;
}

async function probeWebSocket(url: string, timeoutMs: number): Promise<{ ok: boolean; detail: string }> {
  return new Promise(done => {
    const socket = new WebSocket(url, { handshakeTimeout: timeoutMs });
    let settled = false;
    const finish = (ok: boolean, detail: string) => {
      if (settled) return;
      settled = true;
      try {
        socket.close();
      } catch {
        /* already closed */
      }
      done({ ok, detail });
    };
    const timer = setTimeout(() => finish(false, `no open event within ${timeoutMs}ms`), timeoutMs);
    socket.on("open", () => {
      clearTimeout(timer);
      finish(true, "websocket upgrade accepted");
    });
    socket.on("error", error => {
      clearTimeout(timer);
      finish(false, `websocket error: ${error instanceof Error ? error.message : String(error)}`);
    });
  });
}

export async function runHealthcheck(options: HealthcheckOptions): Promise<{ ok: boolean; report: unknown }> {
  assertLoopbackHost(options.host);
  const repoRoot = resolveRepoRoot(HERE);
  let entries = options.entries;
  if (entries === undefined) {
    try {
      entries = readViteHtmlEntries(await readFile(join(repoRoot, "vite.config.ts"), "utf8"));
    } catch {
      entries = ["index.html"];
    }
  }

  let child: ChildProcess | null = null;
  const childLog: string[] = [];
  let baseUrl = options.baseUrl;
  let dataDir: string | null = null;
  let nodeModulesLinked = false;

  if (options.spawn) {
    if (options.root === undefined) throw new Error("--spawn needs --root <isolated build root>");
    const root = resolve(options.root);
    const entry = join(root, "dist", "server", "server", "index.js");
    const clientDir = join(root, "dist", "client");
    if (!existsSync(entry)) throw new Error(`isolated server entry not found: ${entry}`);
    if (!existsSync(clientDir)) throw new Error(`isolated client dir not found: ${clientDir}`);
    // An isolated build root has no node_modules of its own; ESM resolution cannot
    // see the repository's copy from a temp directory. Link it in (read-only link,
    // nothing is written into the repository).
    const modules = join(root, "node_modules");
    if (!existsSync(modules)) {
      const repoModules = join(repoRoot, "node_modules");
      if (!existsSync(repoModules)) throw new Error(`cannot spawn: neither ${modules} nor ${repoModules} exists`);
      symlinkSync(repoModules, modules, "junction");
      nodeModulesLinked = true;
    }
    const port = options.port ?? (await freePort(options.host));
    dataDir = join(root, "data-qa-healthcheck");
    const env: NodeJS.ProcessEnv = { ...process.env, PORT: String(port), DATA_DIR: dataDir, NODE_ENV: "production" };
    delete env.TLS_CERT;
    delete env.TLS_KEY;
    child = spawn(process.execPath, [entry], { cwd: root, env, shell: false });
    child.stdout?.on("data", data => childLog.push(String(data)));
    child.stderr?.on("data", data => childLog.push(String(data)));
    child.on("error", error => childLog.push(`spawn error: ${error.message}`));
    baseUrl = `http://${options.host}:${port}`;
    const ready = await waitForReady(`${baseUrl}/healthz`, options.timeoutMs, options.retries, options.intervalMs);
    if (!ready) {
      const output = tailLines(childLog.join(""), 30);
      child.kill("SIGKILL");
      throw new Error(`isolated server never became ready at ${baseUrl}/healthz\n${output}`);
    }
  }

  if (baseUrl === undefined) throw new Error("provide --base-url http://127.0.0.1:<port> or --root <dir> --spawn");
  const parsedBase = new URL(baseUrl);
  assertLoopbackHost(parsedBase.hostname);

  try {
    const rootResult = await requestOnce(`${baseUrl}/`, "GET", options.timeoutMs);
    const rootHtml = rootResult.status === 200 ? await (await fetch(`${baseUrl}/`, { signal: AbortSignal.timeout(options.timeoutMs) })).text() : "";
    const assets = extractAssetRefs(rootHtml).slice(0, 12);
    const probes: Probe[] = buildProbePlan({ entries, assets, apiRoutes: options.apiRoutes, unknownPath: UNKNOWN_PATH });

    const results: ProbeResult[] = [];
    const evaluations: ProbeEvaluation[] = [];
    const healthNotes: string[] = [];
    for (const probe of probes) {
      const result = await requestOnce(`${baseUrl}${probe.path}`, probe.method, options.timeoutMs);
      result.id = probe.id;
      results.push(result);
      const evaluation = evaluateProbe(probe, result);
      if (probe.id === "healthz") {
        if (result.status === 200) {
          const body = await (await fetch(`${baseUrl}/healthz`, { signal: AbortSignal.timeout(options.timeoutMs) })).text();
          const judged = evaluateHealthBody(body);
          if (!judged.ok) evaluation.problems.push(...judged.problems);
          evaluation.ok = evaluation.ok && judged.ok;
        }
        if (result.cacheControl !== null && !result.cacheControl.includes("no-store")) {
          healthNotes.push(`healthz cache-control is ${JSON.stringify(result.cacheControl)}; health responses should not be cached`);
        }
      }
      evaluations.push(evaluation);
    }

    let wsResult: { ok: boolean; detail: string } | null = null;
    if (options.ws) {
      const wsUrl = `ws://${parsedBase.host}/ws`;
      wsResult = await probeWebSocket(wsUrl, options.timeoutMs);
    }

    const summary = summariseProbes(evaluations);
    const ok = summary.ok && (wsResult === null || wsResult.ok);
    const report = {
      tool: "q2-release-qa/healthcheck",
      checkedAt: new Date().toISOString(),
      baseUrl,
      spawned: options.spawn,
      isolatedRoot: options.root === undefined ? null : resolve(options.root),
      dataDir,
      nodeModulesLinked,
      timeoutMs: options.timeoutMs,
      retries: options.retries,
      intervalMs: options.intervalMs,
      probes: results.map(result => {
        const evaluation = evaluations.find(item => item.id === result.id);
        return {
          ...result,
          ok: evaluation?.ok ?? false,
          critical: evaluation?.critical ?? true,
          problems: evaluation?.problems ?? [],
          observations: evaluation?.observations ?? [],
        };
      }),
      ws: wsResult,
      healthNotes,
      summary: { ...summary, ok },
      serverLogTail: tailLines(childLog.join(""), 30),
    };
    return { ok, report };
  } finally {
    if (child !== null) {
      child.kill("SIGTERM");
      await new Promise(done => setTimeout(done, 300));
      if (child.exitCode === null) child.kill("SIGKILL");
    }
  }
}

export async function main(argv: string[] = process.argv.slice(2)): Promise<number> {
  const parsed = parseArgs(argv, {
    root: "string",
    "base-url": "string",
    host: "string",
    port: "number",
    "timeout-ms": "number",
    retries: "number",
    "interval-ms": "number",
    entries: "string",
    api: "string",
    ws: "boolean",
    spawn: "boolean",
    "no-spawn": "boolean",
    json: "string",
  });
  if (parsed.unknown.length > 0) throw new Error(`unknown flag(s): ${parsed.unknown.join(" ")}`);
  const spawnWanted = optionalBoolean(parsed.values, "no-spawn") === true ? false : optionalBoolean(parsed.values, "spawn") === true;

  const { ok, report } = await runHealthcheck({
    root: optionalString(parsed.values, "root"),
    baseUrl: optionalString(parsed.values, "base-url"),
    host: optionalString(parsed.values, "host") ?? "127.0.0.1",
    port: optionalNumber(parsed.values, "port"),
    timeoutMs: optionalNumber(parsed.values, "timeout-ms") ?? 5000,
    retries: optionalNumber(parsed.values, "retries") ?? 20,
    intervalMs: optionalNumber(parsed.values, "interval-ms") ?? 250,
    entries: optionalString(parsed.values, "entries")?.split(",").map(s => s.trim()).filter(Boolean),
    apiRoutes: parseApiRoutes(optionalString(parsed.values, "api")),
    ws: optionalBoolean(parsed.values, "ws") === true,
    spawn: spawnWanted,
    json: optionalString(parsed.values, "json"),
  });

  const jsonFile = optionalString(parsed.values, "json");
  if (jsonFile !== undefined) await writeJson(resolve(jsonFile), report);

  const data = report as {
    baseUrl: string;
    probes: { id: string; path: string; status: number | null; ok: boolean; critical: boolean; problems: string[]; observations: string[]; error: string | null }[];
    ws: { ok: boolean; detail: string } | null;
    healthNotes: string[];
    summary: { ok: boolean; total: number; passed: number; failed: string[]; criticalFailed: string[] };
  };
  console.log(`[q2-health] base: ${data.baseUrl}`);
  for (const probe of data.probes) {
    const state = probe.ok ? "ok" : probe.critical ? "FAIL" : "info";
    console.log(`  ${state.padEnd(4)} ${String(probe.status ?? "-").padEnd(4)} ${probe.path}${probe.error === null ? "" : ` (${probe.error})`}`);
    for (const problem of probe.problems) console.log(`        problem: ${problem}`);
    for (const observation of probe.observations) console.log(`        ${observation}`);
  }
  if (data.ws !== null) console.log(`  ws   ${data.ws.ok ? "ok" : "FAIL"} ${data.ws.detail}`);
  for (const note of data.healthNotes) console.log(`  note: ${note}`);
  console.log(`[q2-health] ${data.summary.passed}/${data.summary.total} probes ok; critical failures: ${data.summary.criticalFailed.join(", ") || "none"}`);
  if (!ok) {
    console.error("[q2-health] FAILED");
    return 1;
  }
  console.log("[q2-health] OK");
  return 0;
}

const invokedDirectly = process.argv[1] !== undefined && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;
if (invokedDirectly) {
  main().then(
    code => process.exit(code),
    error => {
      console.error(`[q2-health] error: ${error instanceof Error ? error.message : String(error)}`);
      process.exit(2);
    },
  );
}
