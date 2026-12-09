import { spawn } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from '@playwright/test';
// Probe the public support index along a line so a gap in that line shows up as a null top.
//
// NOT a reachability test. A null along one straight line means that line has no ground, not that
// the region is unreachable — real roads detour. Use d-west-crater-walk or an A* route to judge
// reachability; this tool only says where a straight path is interrupted.
// Usage: node tools/q2-release-qa/host-support-probe.mjs
const root = process.cwd(), port = 8311;
const ledger = resolve(root, '.qa-run/lg-' + Date.now());
mkdirSync(ledger, { recursive: true });
const env = { ...process.env, PRESENCE_PORT: String(port), PRESENCE_PERSISTENT_GUESTS: 'on', PRESENCE_UNIFIED_DOMAINS: 'on', PRESENCE_HOST: '127.0.0.1',
  PRESENCE_LOCAL_WEB_DIR: resolve(root, 'dist/client'), PRESENCE_LOCAL_ASSET_DIR: resolve(root, 'assets-source/world-v4/legacy'),
  PRESENCE_GUEST_LEDGER_DIR: ledger, JA02_TAG: 'diag' };
const server = spawn(process.execPath, ['--import', 'tsx', 'tools/start-j-a02-v4-slice.ts'], { env, cwd: root });
let browser;
try {
  const deadline = Date.now() + 120000;
  while (Date.now() < deadline) { try { if ((await fetch(`http://127.0.0.1:${port}/healthz`)).ok) break; } catch {} await new Promise(r => setTimeout(r, 400)); }
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  const page = await browser.newPage({ viewport: { width: 1024, height: 576 } });
  await page.goto(`http://127.0.0.1:${port}/`);
  await page.waitForFunction(() => window.__uw4Perf && window.__uw4Slice, undefined, { timeout: 120000 });
  await page.waitForFunction(() => { try { return (window.__uw4Perf.summary().world?.mounted ?? 0) >= 3; } catch { return false; } }, undefined, { timeout: 120000 });
  const out = await page.evaluate(() => {
    const s = window.__uw4Slice;
    const support = s?.support;
    const probes = [];
    for (const east of [223, 200, 180, 165, 155, 150, 140, 120, 100]) {
      const q = support?.query?.({ east, north: 185, heightH: 12, maxDrop: 2 });
      probes.push({ east, north: 185, top: q ? q.topH : null, id: q ? q.canonicalId?.slice(0, 40) : null });
    }
    const diag = typeof support?.diagnostics === 'function' ? support.diagnostics() : Object.keys(support ?? {});
    return { probes, diag, chunks: (window.__uw4Perf.summary().world?.chunkStates ?? []).map(c => `${c.chunkId}:${c.state}:${c.domainId}`) };
  });
  console.log(JSON.stringify(out, null, 2).slice(0, 3000));
} finally { try { await browser?.close(); } catch {} server.kill(); try { rmSync(ledger, { recursive: true, force: true }); } catch {} }
