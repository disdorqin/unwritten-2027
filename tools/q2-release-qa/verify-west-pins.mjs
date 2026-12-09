// Probe the west static server for a repinned GLB and the C envelope. A stale pin makes the
// server answer 500 ("west resource pin mismatch") instead of the bytes.
import { spawn } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
const root = process.cwd(), port = 8430;
const ledger = resolve(root, '.qa-run/west-verify/ledger'); mkdirSync(ledger, { recursive: true });
const env = { ...process.env, PRESENCE_PORT: String(port), PRESENCE_PERSISTENT_GUESTS: 'on', PRESENCE_UNIFIED_DOMAINS: 'on', PRESENCE_HOST: '127.0.0.1',
  PRESENCE_LOCAL_WEB_DIR: resolve(root, 'dist/client'), PRESENCE_LOCAL_ASSET_DIR: resolve(root, 'assets-source/world-v4/legacy'),
  PRESENCE_GUEST_LEDGER_DIR: ledger, JA02_TAG: 'wv' };
const server = spawn(process.execPath, ['--import', 'tsx', 'tools/start-j-a02-v4-slice.ts'], { env, cwd: root });
const log = []; server.stdout.on('data', d => log.push(String(d))); server.stderr.on('data', d => log.push(String(d)));
try {
  const dl = Date.now() + 180000;
  while (Date.now() < dl) { try { if ((await fetch(`http://127.0.0.1:${port}/healthz`)).ok) break; } catch {} await new Promise(r => setTimeout(r, 400)); }
  // The three west prefixes the server exposes; probe one GLB from the repinned chunk.
  const urls = [
    '/west/q1-crater.-1.-2.lod0.glb',
    '/models/world-v4/legacy/q1/crater/q1-crater.-1.-2.lod0.glb',
    '/models/world-v4/legacy/c/crater-r1/envelope.json',
  ];
  for (const u of urls) {
    const r = await fetch(`http://127.0.0.1:${port}${u}`);
    const len = (await r.arrayBuffer()).byteLength;
    console.log(String(r.status).padEnd(4), String(len).padStart(9), u);
  }
} finally { server.kill(); console.log('server log tail:', log.join('').split('\n').filter(l=>/error|mismatch|refus/i.test(l)).slice(0,3).join(' | ')); }
