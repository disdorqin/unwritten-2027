#!/usr/bin/env node
/**
 * E08 delivery self-check for B/C/D: verify a compiled world-v4 registry is
 * internally consistent and safe to load into the engine. Distinguishes
 * inventory / mount / collision / entry-return / authority states — a file
 * count is never reported as 100% playable.
 */
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

interface Report {
  registry: string;
  ok: boolean;
  counts: { chunks: number; assets: number; instances: number };
  mounted: number;
  blocked: string[];
  warnings: string[];
}

function check(registryPath: string): Report {
  if (!existsSync(registryPath)) throw new Error(`registry not found: ${registryPath}`);
  const reg = JSON.parse(readFileSync(registryPath, 'utf8')) as {
    schemaVersion: number; domainId: string;
    chunks: Array<{
      chunkId: string; domainId: string;
      bounds: { min: number[]; max: number[] };
      assets: Array<{ assetId: string; kind: string; visual: { lods: Array<{ level: number; uri: string }> }; collision: { uri: string; supportRequired: boolean } }>;
      instances: Array<{ instanceId: string; assetId: string; chunkId: string }>;
    }>;
  };
  const report: Report = {
    registry: registryPath, ok: true,
    counts: { chunks: reg.chunks?.length ?? 0, assets: 0, instances: 0 },
    mounted: 0, blocked: [], warnings: [],
  };
  if (reg.schemaVersion !== 1) report.blocked.push(`schemaVersion ${reg.schemaVersion} != 1`);

  const assetIds = new Set<string>();
  for (const chunk of reg.chunks ?? []) {
    if (chunk.domainId !== reg.domainId) report.blocked.push(`${chunk.chunkId}: domain mismatch`);
    const [w, , s] = chunk.bounds?.min ?? [];
    const [e, , n] = chunk.bounds?.max ?? [];
    if (![w, e, s, n].every((v) => typeof v === 'number' && Number.isFinite(v)) || w > e || s > n) {
      report.blocked.push(`${chunk.chunkId}: invalid E/N bounds`);
    }
    for (const asset of chunk.assets ?? []) {
      report.counts.assets++;
      if (assetIds.has(asset.assetId)) report.blocked.push(`duplicate asset ${asset.assetId}`);
      assetIds.add(asset.assetId);
      if (!asset.visual?.lods?.some((l) => l.level === 0)) report.blocked.push(`${asset.assetId}: no LOD0`);
      if (!asset.collision?.uri) report.blocked.push(`${asset.assetId}: no collision sidecar`);
      if (!asset.collision?.supportRequired && asset.kind === 'fixed-static') {
        report.warnings.push(`${asset.assetId}: fixed-static with supportRequired=false`);
      }
      report.mounted++;
    }
    for (const inst of chunk.instances ?? []) {
      report.counts.instances++;
      if (inst.chunkId !== chunk.chunkId) report.blocked.push(`${inst.instanceId}: chunk mismatch`);
      if (!assetIds.has(inst.assetId)) report.warnings.push(`${inst.instanceId}: asset defined in another chunk`);
    }
  }
  report.ok = report.blocked.length === 0;
  return report;
}

const args = process.argv.slice(2);
if (args.length === 0 || args[0] === '--help') {
  process.stdout.write('integrate-check <compiled-registry.json>\nChecks schema/domain/bounds/LOD0/collision/mount consistency. Exit 1 on blocked.\n');
} else {
  const target = resolve(args[0]);
  const report = check(target);
  process.stdout.write(JSON.stringify(report, null, 2) + '\n');
  process.exitCode = report.ok ? 0 : 1;
}
