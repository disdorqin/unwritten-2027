// C-A isolated runner: temporarily applies the pure-visual NPC handoff patch to
// the formal host, builds + serves the real WebGL2 host, runs the diagnostic
// draw probe, then ALWAYS restores the host (try/finally). The patch is a
// handoff to main control; it never stays merged in this branch's host.
import { build } from 'vite';
import { resolve, join } from 'node:path';
import { mkdir, readFile } from 'node:fs/promises';
import { spawn, execFileSync } from 'node:child_process';
import { once } from 'node:events';
const scratch = process.env.DEVSPACE_MANAGED_TEMP;
if (!scratch) throw Error('Run only under managed_temp');
const pc = resolve('node_modules/playcanvas');
const version = JSON.parse(await readFile(join(pc, 'package.json'), 'utf8')).version;
if (version !== '2.24.3') throw Error('Unexpected PlayCanvas dependency');
const host = 'src/client/engine/vertical-slice-main.ts';
const patch = 'tools/c-handoff/c-original-tavern-npc-host.patch';
// Refuse to touch a dirty host: no foreign in-flight edits may be overwritten.
if (execFileSync('git', ['diff', '--quiet', '--', host], { stdio: 'pipe' }).length) throw Error('host has uncommitted edits');
execFileSync('git', ['apply', patch], { stdio: 'inherit' });
let applied = true;
const outDir = join(scratch, 'client');
const ledger = join(scratch, 'guest-ledger');
await mkdir(ledger, { recursive: true });
try {
  await build({ configFile: false, publicDir: false,
    resolve: { alias: { playcanvas: join(pc, 'build/playcanvas/src/index.js') } },
    build: { target: 'es2022', outDir, rollupOptions: { input: resolve('v4-slice.html') } },
    worker: { format: 'es' } });
  console.log('C_NPC_REAL_CANDIDATE_BUILD_OK');
  const reviewSchedule = JSON.stringify({ dawnEpoch: Date.now() - Math.round(.20 * 600000), beaconOffsetsAfterDusk: Array.from({ length: 12 }, (_, i) => 50000 + i * 11000), cueFreshnessMs: 60000 });
  const env = { ...process.env, TOWN_NIGHT_SCHEDULE: reviewSchedule,
    UW4_ORIGINAL_TOUR: 'off', UW4_CANDIDATE_OFFICE: 'off', UW4_CANDIDATE_LEGACY_FINAL: 'off',
    UW4_CANDIDATE_PREPARE: 'off', PRESENCE_CANDIDATE_MOTION: 'on',
    PRESENCE_HOST: '127.0.0.1', PRESENCE_PORT: '0',
    PRESENCE_UNIFIED_DOMAINS: 'on', PRESENCE_PERSISTENT_GUESTS: 'on',
    PRESENCE_LOCAL_WEB_DIR: outDir, PRESENCE_LOCAL_ASSET_DIR: resolve('assets-source/world-v4/legacy'),
    PRESENCE_GUEST_LEDGER_DIR: ledger, TOWN_NIGHT_BEACON_RECEIPT: join(ledger, 'beacon.json'),
    TOWN_WEATHER_WARNING_RECEIPT: join(ledger, 'weather.json'), JA02_TAG: 'c-npc-parity' };
  const server = spawn(process.execPath, ['--import', 'tsx', 'tools/start-j-a02-v4-slice.ts'], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  let logs = '', origin;
  server.stdout.on('data', data => { const s = String(data); logs += s; process.stdout.write(s);
    const m = logs.match(/J-A02 isolated formal presence: (http:\/\/127\.0\.0\.1:\d+)\//); if (m) origin = m[1]; });
  server.stderr.on('data', d => process.stderr.write(d));
  try {
    for (let i = 0; i < 900 && !origin; i++) { if (server.exitCode !== null) throw Error('candidate server exited'); await new Promise(r => setTimeout(r, 100)); }
    if (!origin) throw Error('candidate server did not listen');
    const specs = ['tests/browser/c-p0-tavern-npc.spec.ts'];
    const test = spawn(process.execPath, ['node_modules/@playwright/test/cli.js', 'test', ...specs, '--output', join(scratch, 'playwright-output')],
      { env: { ...env, JA02_BASE_URL: origin, JA02_EVIDENCE_DIR: resolve('.evidence/p0-c-a'), UW4_LIGHTING_BACKEND: 'webgl2' }, stdio: 'inherit' });
    const [code] = await once(test, 'exit');
    if (code !== 0) process.exitCode = Number(code) || 1;
  } finally {
    if (server.exitCode === null) { const closed = once(server, 'exit'); server.kill(); await closed; }
  }
} finally {
  // Always restore the shared host so the branch stays patch-only.
  if (applied) { execFileSync('git', ['apply', '-R', patch], { stdio: 'inherit' }); applied = false; console.log('C_NPC_HOST_RESTORED'); }
}
