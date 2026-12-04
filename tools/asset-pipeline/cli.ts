#!/usr/bin/env node
/**
 * world-v4 asset pipeline CLI — real, runnable entry for schema v1.
 * Commands: inventory | validate | compile | report  (see --help).
 * Deterministic: given the same inputs, produces byte-identical registry output.
 */
import { readFileSync, existsSync, mkdirSync, writeFileSync, readdirSync, renameSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { formatReport, validateChunk, validateWorld } from '../../src/shared/world-v4/validate';
import type { ChunkManifest, WorldManifest } from '../../src/shared/world-v4/schema';

const HELP = `world-v4 asset pipeline (schema v1)

Usage:
  node --import tsx tools/asset-pipeline/cli.ts <command> [options]

Commands:
  inventory --source <legacy|fixtures> [--out <file>]   List discovered chunk manifests
  validate  --domain <id> --fixtures <dir>              Validate chunk(s), print report, exit 1 on errors
  compile   --domain <id> --fixtures <dir> --out <dir>  Deterministically compile chunk registry
  report    --fixtures <dir> [--world-id <id>] [--out <file>]  Aggregate validation report (JSON)

Options:
  --help    Show this help
`;

type Args = Record<string, string | boolean>;
function parseArgs(argv: string[]): Args {
  const out: Args = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const next = argv[i + 1];
      if (next && !next.startsWith('--')) { out[a.slice(2)] = next; i++; }
      else out[a.slice(2)] = true;
    }
  }
  return out;
}

function loadChunks(fixturesDir: string, domain?: string): ChunkManifest[] {
  const dir = resolve(fixturesDir);
  if (!existsSync(dir)) throw new Error(`fixtures dir not found: ${dir}`);
  const files = readdirSync(dir).filter((f) => f.endsWith('.chunk.json')).sort();
  const chunks = files.map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')) as ChunkManifest);
  return domain ? chunks.filter((c) => c.domainId === domain) : chunks;
}

function atomicWrite(path: string, content: string): void {
  mkdirSync(dirname(path), { recursive: true });
  const tmp = `${path}.tmp-${process.pid}`;
  writeFileSync(tmp, content, 'utf8');
  renameSync(tmp, path);
}

function main(): void {
  const argv = process.argv.slice(2);
  const args = parseArgs(argv);
  const cmd = argv[0];
  if (!cmd || cmd === '--help' || cmd === '-h') { process.stdout.write(HELP); return; }

  switch (cmd) {
    case 'inventory': {
      const source = typeof args.source === 'string' ? args.source : 'fixtures';
      const dir = source === 'fixtures'
        ? resolve('tests/world-v4/fixtures')
        : resolve('assets-source/world-v4', source);
      const chunks = loadChunks(dir);
      const lines = [`source=${source} dir=${dir}`, `chunks=${chunks.length}`];
      for (const c of chunks) lines.push(`  ${c.chunkId} domain=${c.domainId} assets=${c.assets.length} instances=${c.instances.length}`);
      const text = lines.join('\n') + '\n';
      if (typeof args.out === 'string') atomicWrite(args.out, text);
      else process.stdout.write(text);
      return;
    }
    case 'validate': {
      const domain = args.domain as string | undefined;
      const fixtures = args.fixtures as string | undefined;
      if (!domain || !fixtures) throw new Error('validate requires --domain and --fixtures');
      const chunks = loadChunks(fixtures, domain);
      if (chunks.length === 0) throw new Error(`no chunks found for domain ${domain}`);
      let failed = false;
      for (const c of chunks) {
        const report = validateChunk(c);
        process.stdout.write(formatReport(report) + '\n');
        if (!report.ok) failed = true;
      }
      if (failed) process.exitCode = 1;
      return;
    }
    case 'compile': {
      const domain = args.domain as string | undefined;
      const fixtures = args.fixtures as string | undefined;
      const out = args.out as string | undefined;
      if (!domain || !fixtures || !out) throw new Error('compile requires --domain, --fixtures and --out');
      const chunks = loadChunks(fixtures, domain);
      for (const c of chunks) {
        const report = validateChunk(c);
        if (!report.ok) throw new Error(`cannot compile invalid chunk ${c.chunkId}:\n${formatReport(report)}`);
      }
      // Deterministic registry: sorted keys, no timestamps, no absolute paths.
      const registry = {
        schemaVersion: 1,
        domainId: domain,
        chunks: chunks.map((c) => ({
          chunkId: c.chunkId,
          domainId: c.domainId,
          bounds: c.bounds,
          assets: c.assets.map((a) => ({
            assetId: a.assetId, kind: a.kind, revision: a.revision,
            visual: a.visual, collision: a.collision, anchors: a.anchors,
          })),
          instances: c.instances,
        })).sort((a, b) => a.chunkId.localeCompare(b.chunkId)),
      };
      const path = join(resolve(out), `${domain}.registry.json`);
      const content = JSON.stringify(registry, null, 2) + '\n';
      atomicWrite(path, content);
      process.stdout.write(`compiled ${domain}: ${chunks.length} chunks -> ${path}\n`);
      return;
    }
    case 'report': {
      const fixtures = args.fixtures as string | undefined;
      if (!fixtures) throw new Error('report requires --fixtures');
      const chunks = loadChunks(fixtures);
      const domains = [...new Set(chunks.map((c) => c.domainId))];
      const worldId = typeof args['world-id'] === 'string' ? args['world-id'] : 'uw.world-v4.local';
      const world: WorldManifest = {
        schemaVersion: 1,
        worldId,
        domains: domains.map((d) => ({ domainId: d, legacyDomainId: d, chunks: chunks.filter((c) => c.domainId === d).map((c) => c.chunkId) })),
      };
      const report = validateWorld(world, chunks);
      const text = JSON.stringify(report, null, 2) + '\n';
      if (typeof args.out === 'string') atomicWrite(args.out, text);
      else process.stdout.write(text);
      if (!report.ok) process.exitCode = 1;
      return;
    }
    default:
      throw new Error(`unknown command: ${cmd}\n${HELP}`);
  }
}

try { main(); } catch (err) { console.error(String(err)); process.exit(1); }
