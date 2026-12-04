/* B-R02: drive the real 3.x entry in an independent headless Playwright context and
   capture the actual mounted scene through the opt-in read-only hook.
   Never touches the user's browser, desktop, pointer lock or online saves. */
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const BASE = process.env.B_CAPTURE_URL ?? 'http://127.0.0.1:3187';
const OUT = resolve('.evidence/world-v4/legacy/runtime');
const mode = process.argv[2] ?? 'catalog';
const selectArg = process.argv.find(arg => arg.startsWith('--select='))?.slice('--select='.length);
const url = new URL('/tools/voxel-tavern/town-blockout.html', BASE);
url.searchParams.set('bCapture', '1');
url.searchParams.set('profile', '1');
url.searchParams.set('mRoadSurvey', '1');

mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: [
    '--enable-unsafe-swiftshader',
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
  ],
});
try {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    deviceScaleFactor: 1,
    permissions: [],
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(String(error)));
  page.on('response', response => {
    if (response.status() >= 500) errors.push(`HTTP ${response.status()} ${response.url()}`);
  });
  await page.goto(url.href, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForFunction(() => Boolean(globalThis.__bLegacyCapture), null, { timeout: 180000 });
  // Let the first real frames settle; no frame-rate claim is made from this context.
  await page.waitForTimeout(1600);

  const runtime = await page.evaluate(() => globalThis.__bLegacyCapture.runtime());
  const renderer = await page.evaluate(() => {
    const canvas = document.querySelector('canvas');
    const gl = canvas?.getContext('webgl2');
    const debug = gl?.getExtension('WEBGL_debug_renderer_info');
    return {
      canvas: canvas ? { width: canvas.width, height: canvas.height } : null,
      vendor: debug ? gl.getParameter(debug.UNMASKED_VENDOR_WEBGL) : null,
      gpu: debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : null,
    };
  });

  if (mode === 'catalog') {
    const catalog = await page.evaluate(() => globalThis.__bLegacyCapture.catalog({ limit: 20000 }));
    const textures = await page.evaluate(() => globalThis.__bLegacyCapture.textures({}, 256));
    const support = await page.evaluate(() => {
      const points = [[0, 0], [0, 20], [-40, 0], [40, 0], [0, 120], [0, 666.5]];
      return points.map(([east, north]) => ({ east, north, ...globalThis.__bLegacyCapture.support(east, north) }));
    });
    const payload = { capturedAt: new Date().toISOString(), url: url.href, runtime, renderer, errors, catalog, textures, support };
    writeFileSync(resolve(OUT, 'scene-catalog.json'), JSON.stringify(payload, null, 2));
    const summary = {
      capturedAt: payload.capturedAt,
      url: payload.url,
      renderer: payload.renderer,
      errors: payload.errors,
      runtime: payload.runtime,
      nodes: payload.catalog.map(({ uuid, name, type, path, visible, meshes, instances, canvasTextures }) =>
        ({ uuid, name, type, path, visible, meshes, instances, canvasTextures })),
      textures: payload.textures.map(({ uuid, name, colorSpace, width, height, canvas, usedBy }) =>
        ({ uuid, name, colorSpace, width, height, canvas, usedBy })),
      support: payload.support,
      honestyNote: 'Full pixel data stays in the local .evidence catalog; committed summary omits base64 payloads.',
    };
    mkdirSync(resolve('assets-source/world-v4/legacy/runtime'), { recursive: true });
    writeFileSync(resolve('assets-source/world-v4/legacy/runtime', 'scene-catalog-summary.json'), JSON.stringify(summary, null, 2));
    console.log('B_RUNTIME_CATALOG', JSON.stringify({
      nodes: catalog.length,
      meshes: catalog.reduce((sum, node) => sum + node.meshes, 0),
      instances: catalog.reduce((sum, node) => sum + node.instances, 0),
      canvasTextures: textures.filter(texture => texture.dataURL).length,
      errors: errors.slice(0, 10),
      renderer,
      runtime: { room: runtime.room, foot: runtime.foot, renderCalls: runtime.renderCalls },
    }));
  } else if (mode === 'path-scan') {
    // J-B02 P0-R01 forensics: scan the real support chain along a straight path.
    const from = (process.argv.find(arg => arg.startsWith('--from='))?.slice('--from='.length) ?? '290,300').split(',').map(Number);
    const to = (process.argv.find(arg => arg.startsWith('--to='))?.slice('--to='.length) ?? '393,393').split(',').map(Number);
    const step = Number(process.argv.find(arg => arg.startsWith('--step='))?.slice('--step='.length) ?? 4);
    const rows = await page.evaluate(([fx, fy, tx, ty, stepSize]) => {
      const capture = globalThis.__bLegacyCapture;
      const out = [];
      const dist = Math.hypot(tx - fx, ty - fy);
      const steps = Math.ceil(dist / stepSize);
      for (let i = 0; i <= steps; i++) {
        const east = fx + (tx - fx) * (i / steps);
        const north = fy + (ty - fy) * (i / steps);
        const s = capture.support(east, north);
        out.push({
          east: Number(east.toFixed(2)), north: Number(north.toFixed(2)),
          terrain: s.terrain, supportAt: s.supportAt, canEnter: s.canEnter,
          sceneryBlocked: s.sceneryBlocked, districtsBlocked: s.districtsBlocked,
          forestBlocked: s.forestBlocked, streetscapeBlocked: s.streetscapeBlocked,
          ridgeSupport: s.domain?.ridgeSupport, ridgeBlocked: s.domain?.ridgeBlocked,
          surface: s.domain?.surface, westReady: s.domain?.westReady,
        });
      }
      return out;
    }, [from[0], from[1], to[0], to[1], step]);
    const firstUnsupported = rows.findIndex(r => r.supportAt === undefined || r.supportAt === null);
    const unsupported = rows.filter(r => r.supportAt === undefined || r.supportAt === null);
    const blockedRows = rows.filter(r => r.sceneryBlocked || r.districtsBlocked || r.forestBlocked || r.streetscapeBlocked);
    const payload = {
      capturedAt: new Date().toISOString(), url: url.href, from, to, step,
      points: rows.length,
      firstUnsupportedIndex: firstUnsupported,
      unsupportedCount: unsupported.length,
      blockedCount: blockedRows.length,
      unsupportedSample: unsupported.slice(0, 12),
      rows,
    };
    mkdirSync(resolve('assets-source/world-v4/legacy/runtime'), { recursive: true });
    writeFileSync(resolve('assets-source/world-v4/legacy/runtime/j-b02-path-scan.json'), JSON.stringify(payload, null, 2));
    console.log('B_PATH_SCAN', JSON.stringify({
      points: rows.length, firstUnsupportedIndex: firstUnsupported,
      unsupportedCount: unsupported.length, blockedCount: blockedRows.length,
      firstUnsupported: unsupported[0] ?? null,
      diagnostics: { seamReady: (runtime.diagnostics)?.summit?.seamReady, domainReady: (runtime.diagnostics)?.summit?.cloudSeamDomainReady,
        frontPreparationError: (runtime.diagnostics)?.summit?.frontPreparationError },
    }));
  } else if (mode === 'route') {
    // J-B02 P0-R01: reactive climb navigation with genuine drag-look + keyboard
    // input (no teleport, no install flags). Waits for summit preparation,
    // then reads the seam certificate and the domain-transfer acceptance.
    const maxMs = Number(process.argv.find(arg => arg.startsWith('--max='))?.slice('--max='.length) ?? 900000);
    const GOAL = [300, 666.5];
    await page.locator('#town-panel-toggle').click();
    await page.selectOption('#jump', { label: '山口' });
    await page.waitForTimeout(1500);

    const diag = () => page.evaluate(() => globalThis.__bLegacyCapture.runtime());
    const snap = await diag();
    console.log('B_START', JSON.stringify({ rearConnected: snap.diagnostics?.ridge?.rearConnected, roadCount: snap.diagnostics?.ridge?.roadCount, routes: (snap.diagnostics?.ridge?.routes ?? []).map(r => r.length) }));

    // Pre-scan the climb transect: support + walkability on an 8 m grid.
    const grid = await page.evaluate(() => {
      const capture = globalThis.__bLegacyCapture;
      const out = [];
      for (let e = 275; e <= 370; e += 8) {
        for (let n = 300; n <= 676; n += 8) {
          const o = capture.obstructedAt(e, n);
          out.push({ e, n, h: o?.ground, ok: Boolean(o?.supported) && !o?.obstructed });
        }
      }
      return out;
    });

    const nearest = (e, n) => grid.reduce((best, g) => {
      const d = Math.hypot(g.e - e, g.n - n);
      return d < best.d ? { d, g } : best;
    }, { d: Infinity, g: null });
    const passable = (e, n) => { const q = nearest(e, n); return q.g && q.g.ok && Number.isFinite(q.g.h) ? q.g : null; };

    // Preferred chain: the certified front hiking trail (legal route).
    let trail = [];
    for (let i = 0; i < 30; i++) {
      const snap2 = await diag();
      trail = snap2.diagnostics?.ridge?.frontTrailPath ?? [];
      if (trail.length > 2) break;
      await page.waitForTimeout(4000);
    }
    console.log('B_TRAIL', JSON.stringify({ ready: trail.length > 2, points: trail.length }));
    const RAD_PER_PX = 0.003;
    const samples = [];
    let elapsed = 0;
    let stuck = 0;
    let sideFlip = 1;
    const t0 = Date.now();
    const follow = async () => {
      const state = await diag();
      const foot = state.foot;
      const dGoal = Math.hypot(GOAL[0] - foot.east, GOAL[1] - foot.north);
      if (dGoal < 2.5) return true;
      const goalBearing = Math.atan2(GOAL[0] - foot.east, GOAL[1] - foot.north);
      let chosen = null;
      outer:
      for (const d of [20, 14, 9]) {
        for (const offDeg of [0, 20, -20, 40, -40, 65, -65, 90, -90]) {
          const bearing = goalBearing + offDeg * Math.PI / 180;
          const te = foot.east + Math.sin(bearing) * d;
          const tn = foot.north + Math.cos(bearing) * d;
          const g1 = passable(te, tn);
          if (!g1) continue;
          const gHalf = passable((foot.east + te) / 2, (foot.north + tn) / 2);
          if (!gHalf) continue;
          const rise = g1.h - foot.height;
          if (Math.abs(rise) > 0.8 * d) continue;
          chosen = { e: te, n: tn };
          break outer;
        }
      }
      if (!chosen) {
        sideFlip = -sideFlip;
        const bearing = goalBearing + sideFlip * Math.PI / 2;
        chosen = { e: foot.east + Math.sin(bearing) * 6, n: foot.north + Math.cos(bearing) * 6 };
        stuck++;
      }
      const desired = Math.atan2(chosen.e - foot.east, chosen.n - foot.north);
      let delta = desired - foot.yaw;
      while (delta > Math.PI) delta -= 2 * Math.PI;
      while (delta < -Math.PI) delta += 2 * Math.PI;
      if (Math.abs(delta) > 0.03) {
        const px = Math.max(-240, Math.min(240, -delta / RAD_PER_PX));
        await page.mouse.move(640, 400);
        await page.mouse.down();
        await page.mouse.move(640 + px, 400, { steps: 6 });
        await page.mouse.up();
        await page.waitForTimeout(110);
      }
      const before = foot;
      await page.keyboard.down('KeyW');
      await page.waitForTimeout(2600);
      await page.keyboard.up('KeyW');
      elapsed += 2600;
      const after = await diag();
      const moved = Math.hypot(after.foot.east - before.east, after.foot.north - before.north);
      stuck = moved < 0.4 ? stuck + 1 : 0;
      const record = {
        elapsedMs: elapsed,
        foot: { e: +after.foot.east.toFixed(1), n: +after.foot.north.toFixed(1), h: +after.foot.height.toFixed(1) },
        moved: +moved.toFixed(1), stuck, dGoal: +dGoal.toFixed(1),
        summit: { status: after.diagnostics?.summit?.status, seamReady: after.diagnostics?.summit?.seamReady, domainReady: after.diagnostics?.summit?.cloudSeamDomainReady },
        ridge: { rearConnected: after.diagnostics?.ridge?.rearConnected, reject: after.diagnostics?.ridge?.moveReject?.reason ?? null },
        rearSeamOpen: after.diagnostics?.summit?.rearSeam?.open ?? null,
        room: after.room,
      };
      samples.push(record);
      if (samples.length % 8 === 0 || stuck >= 2) console.log('B_CLIMB', JSON.stringify(record).slice(0, 300));
      if (stuck >= 10) { console.log('B_CLIMB_STUCK', JSON.stringify(record).slice(0, 400)); return false; }
      return false;
    };
    // If the certified trail exists, follow it exactly with real input.
    if (trail.length > 2) {
      for (const wp of trail) {
        if (Date.now() - t0 > maxMs) break;
        const wpDeadline = Date.now() + 90000;
        // walk until this waypoint is reached (or it is clearly passed)
        for (;;) {
        if (Date.now() - t0 > maxMs || Date.now() > wpDeadline) break;
        const state = await diag();
        const foot = state.foot;
        const d = Math.hypot(wp[0] - foot.east, wp[1] - foot.north);
        if (d < 3) { stuck = 0; break; }
        const desired = Math.atan2(wp[0] - foot.east, wp[1] - foot.north);
        let delta = desired - foot.yaw;
        while (delta > Math.PI) delta -= 2 * Math.PI;
        while (delta < -Math.PI) delta += 2 * Math.PI;
        if (Math.abs(delta) > 0.03) {
          const px = Math.max(-240, Math.min(240, -delta / RAD_PER_PX));
          await page.mouse.move(640, 400);
          await page.mouse.down();
          await page.mouse.move(640 + px, 400, { steps: 6 });
          await page.mouse.up();
          await page.waitForTimeout(110);
        }
        const before = foot;
        await page.keyboard.down('KeyW');
        await page.waitForTimeout(2400);
        await page.keyboard.up('KeyW');
        elapsed += 2400;
        const after = await diag();
        const moved = Math.hypot(after.foot.east - before.east, after.foot.north - before.north);
        stuck = moved < 0.4 ? stuck + 1 : 0;
        if (stuck === 3 || stuck === 6) {
          const side = stuck === 3 ? 'KeyD' : 'KeyA';
          await page.keyboard.down(side);
          await page.waitForTimeout(600);
          await page.keyboard.up(side);
          elapsed += 600;
        }
        if (stuck >= 9) { console.log('B_TRAIL_STUCK at', JSON.stringify(wp), 'foot', JSON.stringify(after.foot)); break; }
        samples.push({ elapsedMs: elapsed, wp, foot: { e: +after.foot.east.toFixed(1), n: +after.foot.north.toFixed(1), h: +after.foot.height.toFixed(1) }, moved: +moved.toFixed(1), room: after.room, summit: { status: after.diagnostics?.summit?.status, seamReady: after.diagnostics?.summit?.seamReady } });
        if (samples.length % 8 === 0) console.log('B_TRAIL_WALK', JSON.stringify(samples.at(-1)).slice(0, 300));
        }
      }
    } else {
      while (Date.now() - t0 < maxMs) { if (await follow()) break; }
    }
    // Corridor crossing: aim through the certified band to the summit side.
    const corridor = [[300, 664], [300, 666.5], [300, 668.5], [300, 671], [300, 674]];
    for (const target of corridor) {
      const state = await diag();
      const foot = state.foot;
      const desired = Math.atan2(target[0] - foot.east, target[1] - foot.north);
      let delta = desired - foot.yaw;
      while (delta > Math.PI) delta -= 2 * Math.PI;
      while (delta < -Math.PI) delta += 2 * Math.PI;
      if (Math.abs(delta) > 0.03) {
        const px = Math.max(-240, Math.min(240, -delta / RAD_PER_PX));
        await page.mouse.move(640, 400);
        await page.mouse.down();
        await page.mouse.move(640 + px, 400, { steps: 6 });
        await page.mouse.up();
        await page.waitForTimeout(110);
      }
      await page.keyboard.down('KeyW');
      await page.waitForTimeout(3200);
      await page.keyboard.up('KeyW');
      elapsed += 3200;
      const after = await diag();
      samples.push({ elapsedMs: elapsed, corridor: target, foot: { e: +after.foot.east.toFixed(1), n: +after.foot.north.toFixed(1), h: +after.foot.height.toFixed(1) }, room: after.room, seamReady: after.diagnostics?.summit?.seamReady, domainReady: after.diagnostics?.summit?.cloudSeamDomainReady });
      console.log('B_CORRIDOR', JSON.stringify({ target, foot: after.foot, room: after.room }));
    }
    const finalDiag = await diag();
    const payload = {
      capturedAt: new Date().toISOString(), url: url.href, maxMs, elapsedMs: elapsed,
      gridPoints: grid.length, samples,
      final: {
        foot: finalDiag.foot, room: finalDiag.room,
        summit: finalDiag.diagnostics?.summit ?? null,
        ridge: finalDiag.diagnostics?.ridge ?? null,
        rearSeam: finalDiag.diagnostics?.summit?.rearSeam ?? null,
      },
      errors,
    };
    writeFileSync(resolve('assets-source/world-v4/legacy/runtime/j-b02-route-walk.json'), JSON.stringify(payload, null, 2));
    console.log('B_ROUTE_DONE', JSON.stringify({
      elapsedMs: elapsed, finalFoot: finalDiag.foot, room: finalDiag.room,
      summitStatus: finalDiag.diagnostics?.summit?.status,
      seamReady: finalDiag.diagnostics?.summit?.seamReady,
      domainReady: finalDiag.diagnostics?.summit?.cloudSeamDomainReady,
      rearSeamOpen: finalDiag.diagnostics?.summit?.rearSeam?.open,
      frontStripMetres: finalDiag.diagnostics?.summit?.rearSeam?.frontStripMetres,
      rearConnected: finalDiag.diagnostics?.ridge?.rearConnected,
    }));

  } else if (mode === 'p0') {
    const diagnostics = runtime.diagnostics ?? {};
    const scan = (points) => page.evaluate(entries =>
      entries.map(([east, north]) => ({ east, north, ...globalThis.__bLegacyCapture.support(east, north) })), points);
    const grid = (e0, e1, es, n0, n1, ns) => {
      const points = [];
      for (let east = e0; east <= e1 + 1e-6; east += es) {
        for (let north = n0; north <= n1 + 1e-6; north += ns) points.push([Number(east.toFixed(3)), Number(north.toFixed(3))]);
      }
      return points;
    };
    const lip = diagnostics.crater?.lip;
    const fence = lip ? await scan(grid(lip.east - 2, lip.east + 2, 0.25, lip.north - 4.5, lip.north + 4.5, 0.25)) : [];
    const seam = await scan(grid(280, 310, 2, 660, 672, 1.5));
    const gate = await scan(grid(285, 296, 1, 295, 305, 1));
    const mirror = await scan(grid(344, 356, 1, 86, 100, 1));
    const payload = {
      capturedAt: new Date().toISOString(),
      url: url.href,
      renderer,
      runtime,
      errors,
      probes: {
        'P0-R01-rear-seam': seam,
        'P0-R01-mountain-gate': gate,
        'P0-R02-crater-fence': fence,
        'P0-R05-mirror-island': mirror,
      },
    };
    mkdirSync(resolve('assets-source/world-v4/legacy/runtime'), { recursive: true });
    writeFileSync(resolve('assets-source/world-v4/legacy/runtime/p0-evidence.json'), JSON.stringify(payload, null, 2));
    const summarize = rows => ({ points: rows.length, blocked: rows.filter(row =>
      row.sceneryBlocked || row.districtsBlocked || row.forestBlocked || row.streetscapeBlocked).length,
      supported: rows.filter(row => row.canEnter).length });
    console.log('B_P0_EVIDENCE', JSON.stringify({
      diagnostics: {
        summit: { seamReady: diagnostics.summit?.seamReady, domainReady: diagnostics.summit?.cloudSeamDomainReady,
          previewRear: diagnostics.summit?.previewRear, frontPreparationError: diagnostics.summit?.frontPreparationError },
        cable: diagnostics.cable,
        underground: diagnostics.underground,
        craterLip: diagnostics.crater?.lip,
      },
      probes: Object.fromEntries(Object.entries(payload.probes).map(([key, rows]) => [key, summarize(rows)])),
      errors: errors.slice(0, 10),
    }));
  } else if (mode === 'walk') {
    const destination = process.argv.find(arg => arg.startsWith('--to='))?.slice('--to='.length) ?? '山口';
    const durationMs = Number(process.argv.find(arg => arg.startsWith('--ms='))?.slice('--ms='.length) ?? 12000);
    const walkKey = process.argv.find(arg => arg.startsWith('--key='))?.slice('--key='.length) ?? 'KeyW';
    const before = await page.evaluate(() => globalThis.__bLegacyCapture.runtime());
    // The jump selector lives in the settings dialog, which is closed by default.
    await page.locator('#town-panel-toggle').click();
    await page.selectOption('#jump', { label: destination });
    await page.waitForTimeout(1200);
    const landed = await page.evaluate(() => globalThis.__bLegacyCapture.runtime());
    const trajectory = [];
    const stepMs = 3000;
    const reverseKey = { KeyW: 'KeyS', KeyS: 'KeyW', KeyA: 'KeyD', KeyD: 'KeyA' }[walkKey] ?? 'KeyW';
    const legs = [{ key: walkKey, ms: durationMs, label: 'outbound' }];
    if (process.argv.includes('--return')) legs.push({ key: reverseKey, ms: durationMs, label: 'return' });
    for (const leg of legs) {
      await page.keyboard.down(leg.key);
      for (let elapsed = 0; elapsed < leg.ms; elapsed += stepMs) {
        const slice = Math.min(stepMs, leg.ms - elapsed);
        await page.waitForTimeout(slice);
        const sample = await page.evaluate(() => globalThis.__bLegacyCapture.runtime());
        const local = await page.evaluate(([east, north]) => globalThis.__bLegacyCapture.support(east, north), [sample.foot.east, sample.foot.north]);
        trajectory.push({ leg: leg.label, elapsedMs: elapsed + slice, foot: sample.foot,
          fenceBlocks: local.domain?.fenceBlocks, westReady: local.domain?.westReady, westHeight: local.domain?.westHeight,
          room: sample.room, summit: sample.diagnostics?.summit ? {
            status: sample.diagnostics.summit.status, active: sample.diagnostics.summit.active,
            ready: sample.diagnostics.summit.ready, seamReady: sample.diagnostics.summit.seamReady,
            domainReady: sample.diagnostics.summit.cloudSeamDomainReady,
            cable: sample.diagnostics.summit.cable,
          } : null });
      }
      await page.keyboard.up(leg.key);
    }
    await page.waitForTimeout(400);
    const after = await page.evaluate(() => globalThis.__bLegacyCapture.runtime());
    const foot = after.foot;
    const local = await page.evaluate(([east, north]) => globalThis.__bLegacyCapture.support(east, north), [foot.east, foot.north]);
    const payload = { capturedAt: new Date().toISOString(), url: url.href, destination, durationMs,
      before, landed, after, local, trajectory, renderer, errors };
    mkdirSync(resolve('assets-source/world-v4/legacy/runtime'), { recursive: true });
    writeFileSync(resolve('assets-source/world-v4/legacy/runtime', `walk-${destination}.json`), JSON.stringify(payload, null, 2));
    console.log('B_RUNTIME_WALK', JSON.stringify({
      destination, before: before.foot, landed: landed.foot, after: after.foot,
      room: after.room, diagnostics: after.diagnostics?.summit, errors: errors.slice(0, 10),
    }));
  } else if (mode === 'legacy') {
    const outDir = resolve('assets-source/world-v4/legacy/runtime/landmarks');
    mkdirSync(outDir, { recursive: true });
    const results = [];
    const capture = async (url, name, selector) => {
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
      await page.waitForFunction(() => Boolean(globalThis.__bLegacyCapture), null, { timeout: 180000 });
      await page.waitForTimeout(2200);
      if (selector) { await page.locator(selector).click(); await page.waitForTimeout(1800); }
      const diagnostics = await page.evaluate(() => globalThis.__bLegacyCapture.runtime().diagnostics);
      const catalog = await page.evaluate(() => globalThis.__bLegacyCapture.catalog({ limit: 4000 }));
      let exported = null;
      try {
        const result = await page.evaluate(() => globalThis.__bLegacyCapture.exportGLB({ limit: 64 }));
        writeFileSync(resolve(outDir, `${name}.glb`), Buffer.from(result.glb, 'base64'));
        exported = { bytes: result.bytes, nodes: result.nodes.length };
      } catch (error) { exported = { error: String(error) }; }
      return { name, url, diagnostics, nodes: catalog.length,
        meshes: catalog.reduce((sum, node) => sum + node.meshes, 0),
        instances: catalog.reduce((sum, node) => sum + node.instances, 0),
        canvasTextures: catalog.reduce((sum, node) => sum + node.canvasTextures, 0), exported };
    };
    const skyUrl = new URL('/tools/voxel-tavern/sky-city-review.html', BASE);
    skyUrl.searchParams.set('bCapture', '1');
    // Existing review flag: artInspect=panorama loads the full sky-city tier, not the silhouette.
    skyUrl.searchParams.set('artInspect', 'panorama');
    results.push(await capture(skyUrl.href, 'sky-city', null));
    const weiyangUrl = new URL('/tools/voxel-tavern/goal-b-weiyang-review.html', BASE);
    weiyangUrl.searchParams.set('bCapture', '1');
    await page.goto(weiyangUrl.href, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForFunction(() => Boolean(globalThis.__bLegacyCapture), null, { timeout: 180000 });
    for (const deck of ['lower', 'middle', 'upper']) {
      await page.locator(`[data-deck="${deck}"]`).click();
      await page.waitForTimeout(1200);
      const diagnostics = await page.evaluate(() => globalThis.__bLegacyCapture.runtime().diagnostics);
      const catalog = await page.evaluate(() => globalThis.__bLegacyCapture.catalog({ limit: 4000 }));
      let exported = null;
      try {
        const result = await page.evaluate(path => globalThis.__bLegacyCapture.exportGLB({ path, limit: 64 }), `weiyang-${deck}-deck-level`);
        writeFileSync(resolve(outDir, `weiyang-${deck}.glb`), Buffer.from(result.glb, 'base64'));
        exported = { bytes: result.bytes, nodes: result.nodes.length };
      } catch (error) { exported = { error: String(error) }; }
      results.push({ name: `weiyang-${deck}`, url: weiyangUrl.href, diagnostics, nodes: catalog.length,
        meshes: catalog.reduce((sum, node) => sum + node.meshes, 0),
        instances: catalog.reduce((sum, node) => sum + node.instances, 0), exported });
    }
    // Legacy Weiyang five cabins: bridge/observation, captain/berth, dining, medical, hydroponics.
    for (const [name, path] of [
      ['weiyang-cabin-observation', 'goal-b-weiyang-cabin-bridge'],
      ['weiyang-cabin-berth', 'goal-b-weiyang-cabin-captain'],
      ['weiyang-cabin-dining', 'weiyang-life-room-dining'],
      ['weiyang-cabin-medical', 'weiyang-life-room-medical'],
      ['weiyang-cabin-hydroponics', 'weiyang-life-room-hydroponics'],
    ]) {
      const result = await page.evaluate(selector => globalThis.__bLegacyCapture.exportGLB({ path: selector, limit: 8 }), path);
      writeFileSync(resolve(outDir, `${name}.glb`), Buffer.from(result.glb, 'base64'));
      results.push({ name, url: weiyangUrl.href, path, nodes: result.nodes.length,
        meshes: result.nodes.reduce((sum, node) => sum + node.meshes, 0),
        instances: result.nodes.reduce((sum, node) => sum + node.instances, 0),
        exported: { bytes: result.bytes, nodes: result.nodes.length } });
    }
    writeFileSync(resolve(outDir, 'landmarks.json'), JSON.stringify({ capturedAt: new Date().toISOString(), errors, results }, null, 2));
    console.log('B_LEGACY_CAPTURE', JSON.stringify({ results: results.map(({ name, nodes, meshes, instances, exported }) =>
      ({ name, nodes, meshes, instances, bytes: exported.bytes ?? null, error: exported.error ?? null })), errors: errors.slice(0, 10) }));
  } else if (mode === 'garden') {
    const outDir = resolve('assets-source/world-v4/legacy/runtime/garden');
    mkdirSync(outDir, { recursive: true });
    const results = [];
    for (const [domain, query] of [
      ['alien-garden-dome', 'bCapture=1&terrain=ga21'],
      ['alien-garden-isles', 'bCapture=1&terrain=ga21&room=isles'],
    ]) {
      const gardenUrl = new URL('/tools/voxel-tavern/goal-b-floating-garden-review.html', BASE);
      gardenUrl.search = query;
      await page.goto(gardenUrl.href, { waitUntil: 'domcontentloaded', timeout: 60000 });
      await page.waitForFunction(() => Boolean(globalThis.__bLegacyCapture), null, { timeout: 180000 });
      await page.waitForTimeout(2200);
      const diagnostics = await page.evaluate(() => globalThis.__bLegacyCapture.runtime().diagnostics);
      const catalog = await page.evaluate(() => globalThis.__bLegacyCapture.catalog({ limit: 4000 }));
      let exported = null;
      try {
        const result = await page.evaluate(() => globalThis.__bLegacyCapture.exportGLB({ limit: 48 }));
        writeFileSync(resolve(outDir, `${domain}.glb`), Buffer.from(result.glb, 'base64'));
        exported = { bytes: result.bytes, nodes: result.nodes.length };
      } catch (error) { exported = { error: String(error) }; }
      results.push({ domain, url: gardenUrl.href, diagnostics,
        nodes: catalog.length, meshes: catalog.reduce((sum, node) => sum + node.meshes, 0),
        instances: catalog.reduce((sum, node) => sum + node.instances, 0), exported });
    }
    writeFileSync(resolve(outDir, 'garden-domains.json'), JSON.stringify({ capturedAt: new Date().toISOString(), errors, results }, null, 2));
    console.log('B_GARDEN_CAPTURE', JSON.stringify({ results: results.map(({ domain, nodes, meshes, instances, exported }) =>
      ({ domain, nodes, meshes, instances, bytes: exported.bytes ?? null, error: exported.error ?? null })), errors: errors.slice(0, 10) }));
  } else if (mode === 'alien') {
    const previewUrl = new URL('/tools/voxel-tavern/town-blockout/alien-world/preview.html', BASE);
    previewUrl.searchParams.set('bCapture', '1');
    await page.goto(previewUrl.href, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForFunction(() => Boolean(globalThis.__bLegacyCapture), null, { timeout: 180000 });
    const domains = await page.evaluate(() => Array.from(document.querySelector('#domain').options).map(option => option.value));
    const results = [];
    const outDir = resolve('assets-source/world-v4/legacy/runtime/alien');
    mkdirSync(outDir, { recursive: true });
    for (const domain of domains) {
      await page.selectOption('#domain', domain);
      await page.waitForTimeout(3200);
      const diagnostics = await page.evaluate(() => globalThis.__bLegacyCapture.runtime().diagnostics);
      const catalog = await page.evaluate(() => globalThis.__bLegacyCapture.catalog({ limit: 4000 }));
      let exportResult = null;
      try {
        exportResult = await page.evaluate(path => globalThis.__bLegacyCapture.exportGLB({ path, limit: 32 }), domain);
        const safeName = domain.replace(/[^a-zA-Z0-9_-]/g, '_');
        writeFileSync(resolve(outDir, `${safeName}.glb`), Buffer.from(exportResult.glb, 'base64'));
      } catch (error) {
        exportResult = { error: String(error) };
      }
      results.push({
        domain, diagnostics,
        nodes: catalog.length,
        meshes: catalog.reduce((sum, node) => sum + node.meshes, 0),
        instances: catalog.reduce((sum, node) => sum + node.instances, 0),
        canvasTextures: catalog.reduce((sum, node) => sum + node.canvasTextures, 0),
        export: exportResult?.error ? { error: exportResult.error } : { bytes: exportResult.bytes, nodes: exportResult.nodes.length },
      });
    }
    writeFileSync(resolve(outDir, 'alien-domains.json'), JSON.stringify({ capturedAt: new Date().toISOString(), url: previewUrl.href, errors, results }, null, 2));
    console.log('B_ALIEN_CAPTURE', JSON.stringify({ domains: results.map(({ domain, nodes, meshes, instances, export: exported }) =>
      ({ domain, nodes, meshes, instances, bytes: exported.bytes ?? null, error: exported.error ?? null })), errors: errors.slice(0, 10) }));
  } else if (mode === 'export') {
    const selectors = (selectArg ?? '').split(',').map(item => item.trim()).filter(Boolean);
    if (!selectors.length) throw new Error('export mode requires --select=<path substring[,path...]>');
    mkdirSync(resolve('assets-source/world-v4/legacy/runtime'), { recursive: true });
    const results = [];
    for (const selector of selectors) {
      const result = await page.evaluate(path => globalThis.__bLegacyCapture.exportGLB({ path, limit: 96 }), selector);
      const safeName = selector.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80);
      const glbPath = resolve('assets-source/world-v4/legacy/runtime', `${safeName}.glb`);
      writeFileSync(glbPath, Buffer.from(result.glb, 'base64'));
      const metaPath = resolve(OUT, `${safeName}.capture.json`);
      writeFileSync(metaPath, JSON.stringify({ capturedAt: new Date().toISOString(), url: url.href, selector, runtime, renderer, errors, nodes: result.nodes, bytes: result.bytes }, null, 2));
      results.push({ selector, glbPath, bytes: result.bytes, nodes: result.nodes.length });
    }
    console.log('B_RUNTIME_EXPORT', JSON.stringify({ results, errors: errors.slice(0, 10) }));
  } else {
    throw new Error('mode must be catalog or export');
  }
  await context.close();
} finally {
  await browser.close();
}
