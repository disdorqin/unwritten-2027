import assert from 'node:assert/strict';
import test from 'node:test';
import { buildDeviceComparison, formatDeviceComparisonReport, type DeviceRunInput } from '../../../src/client/engine/diagnostics/q2/device-comparison';
import type { DeviceClass } from '../../../src/client/engine/diagnostics/q2/rum-payload';

function run(id: string, phase: DeviceRunInput['phase'], iteration: number, options: { deviceClass?: DeviceClass; frameMs?: number; frames?: number; software?: boolean | null } = {}): DeviceRunInput {
  const frameMs = options.frameMs ?? 16.7;
  const frames = options.frames ?? (phase === 'steady' ? 3600 : 40);
  return {
    runId: id, deviceLabel: options.deviceClass === 'mobile' ? 'synthetic-phone' : 'synthetic-rtx4060',
    deviceClass: options.deviceClass ?? 'desktop', backend: 'hardware-probe', software: options.software === undefined ? false : options.software,
    phase, iteration,
    samples: Array.from({ length: frames }, (_, index) => ({ frame: index + 1, frameMs, cpuUpdateMs: 4, cpuRenderMs: 3, gpuMs: 5 })),
  };
}

function completeSet(deviceClass: DeviceClass, frameMs = 16.7, software: boolean | null = false): DeviceRunInput[] {
  const runs: DeviceRunInput[] = [];
  for (let i = 1; i <= 3; i++) runs.push(run(`${deviceClass}-cold-${i}`, 'cold', i, { deviceClass, frameMs, software }));
  for (let i = 1; i <= 3; i++) runs.push(run(`${deviceClass}-warm-${i}`, 'warm', i, { deviceClass, frameMs, software }));
  runs.push(run(`${deviceClass}-steady`, 'steady', 1, { deviceClass, frameMs, software }));
  for (let i = 1; i <= 5; i++) runs.push(run(`${deviceClass}-roundtrip-${i}`, 'roundtrip', i, { deviceClass, frameMs, software }));
  return runs;
}

test('Q2-07 missing real hardware runs stay external pending, never fabricated', () => {
  const comparison = buildDeviceComparison([run('only-cold-1', 'cold', 1)]);
  const gate = comparison.gates[0]!;
  assert.equal(gate.status, 'external-pending');
  assert.ok(gate.missing.includes('desktop:cold:2'));
  assert.ok(gate.missing.includes('desktop:warm:1'));
  assert.ok(gate.missing.includes('desktop:steady:60s'));
  assert.ok(gate.missing.includes('desktop:roundtrip:5'));
  assert.match(formatDeviceComparisonReport(comparison), /external pending/);
});

test('Q2-07 complete synthetic hardware set passes only bucket-approximatively', () => {
  const comparison = buildDeviceComparison(completeSet('desktop'));
  assert.equal(comparison.gates[0]?.status, 'pass-bucket-approximate');
  assert.equal(comparison.runs.length, 12);
  assert.match(formatDeviceComparisonReport(comparison), /not a production gate/);
});

test('Q2-07 slow or software-backed runs fail or remain unevaluable', () => {
  const slow = completeSet('desktop');
  slow[2] = run('slow-cold-3', 'cold', 3, { frameMs: 50 });
  assert.equal(buildDeviceComparison(slow).gates[0]?.status, 'fail');
  const software = completeSet('desktop', 16.7, true);
  assert.equal(buildDeviceComparison(software).gates[0]?.status, 'external-pending');
  const unknown = completeSet('desktop', 16.7, null);
  assert.equal(buildDeviceComparison(unknown).gates[0]?.status, 'external-pending');
  const mobileSlow = completeSet('mobile', 50);
  assert.equal(buildDeviceComparison(mobileSlow).gates[0]?.status, 'fail');
});
