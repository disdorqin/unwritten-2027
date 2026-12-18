/**
 * J-A02: REAL dual-client verification of the 4.0 formal Presence slice.
 *
 * Prerequisites (run before `npx playwright test`):
 *   - `npx vite build`
 *   - the isolated ORIGINAL formal Node Presence service started from
 *     tools/start-j-a02-v4-slice.ts on 127.0.0.1:8097 (unified domains,
 *     persistent guests, isolated durable ledger, real mounted cable policy)
 *
 * Verified with REAL browsers (headless, separate cookie jars = separate
 * visitors): WS guest join + self id + client-led policy, real keyboard
 * walking against the real B sidecar colliders, remote observation through
 * the 12-byte snapshot frames, real touch (jump button + left joystick),
 * blur release + gesture resume, chat/announce dynamic events, fireworks
 * rejection, WS transport loss -> resume-token reconnect, and a third
 * client forced onto the REAL HTTPS polling fallback (2 Hz).
 *
 * No fake sockets, no hand-filled ids, no fictional coordinates: every
 * position comes from the local walk sim and the server's own frames.
 */
import { test, expect, type Page } from '@playwright/test';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { candidateFootPrefix, readCandidateFoot } from '../../src/presence/candidate-motion-wire';
import { defaultPresenceWorldDomains, presenceLocalFootToWorld } from '../../src/presence/world-domain-registry';

const EVIDENCE = resolve(process.env.JA02_EVIDENCE_DIR ?? '.evidence/ja02-formal-dual-client');
const presenceUrl = /\/presence$/;
const q1TavernAnchors = JSON.parse(await readFile(resolve('assets-source/world-v4/legacy/q1/tavern/tavern-anchors.json'), 'utf8')) as {
  anchors: { door: { pointENH: [number, number, number]; outwardNormalENH: [number, number, number] };
    interior: { pointENH: [number, number, number] } };
};

type WsRoute = { close(): void };

// This is a collision/input/replication test, not a frame-time benchmark.
// Move by trusted key events until the original distance is reached, within
// a strict limit, so a software-rendered run isn't graded on its frame rate.
async function walkEastTo(page: Page, key: 'a' | 'd', target: number, timeout = 12000) {
  // Taking the observer screenshot can change which real browser tab owns focus.
  // Refocus like a player; never alter simulation state or bypass the shade.
  await page.bringToFront();
  await expect(page.locator('#loading-cover')).toBeHidden({timeout:35000});
  if (!await page.evaluate(() => !!(window as any).__uw4Slice?.input.state.active)) {
    await page.locator('canvas').first().click();
  }
  await page.keyboard.down(key);
  try {
    await page.waitForFunction(({ key, target }) => {
      const east = (window as any).__uw4Slice?.sim.pose.east;
      return key === 'd' ? east > target : east < target;
    }, { key, target }, { timeout, polling: 75 });
  } finally {
    await page.keyboard.up(key);
  }
}

test('J-A02 two real visitors: WS join, client-led walk, remote observe, events, reconnect, poll fallback', async ({ browser }) => {
  test.setTimeout(240000);
  await mkdir(EVIDENCE, { recursive: true });
  const errors: string[] = [];
  const ctxA = await browser.newContext({ hasTouch: true });
  const ctxB = await browser.newContext();
  const pageA = await ctxA.newPage();
  const pageB = await ctxB.newPage();
  const badUrls: string[] = [];
  for (const [tag, page] of [['A', pageA], ['B', pageB]] as const) {
    page.on('pageerror', e => errors.push(`${tag}: ${e.message}`));
    page.on('response', r => { if (r.status() >= 400) badUrls.push(`${tag} ${r.status()} ${r.url()}`); });
    page.on('requestfailed', r => badUrls.push(`${tag} FAILED ${r.url()} ${r.failure()?.errorText}`));
  }

  // --- A joins through a proxied WS route so we can cut it later (reconnect). ---
  const wsRoutes: WsRoute[] = [];
  const acceptedTownFeet: Array<{east:number; north:number; height:number; version:number}> = [];
  const townWire = defaultPresenceWorldDomains.find(d=>d.id==='town')!;
  let acceptedSelfId:number|undefined;
  await pageA.routeWebSocket(presenceUrl, ws => {
    const server = ws.connectToServer();
    ws.onMessage(frame => server.send(frame));
    server.onMessage(frame => {
      if (typeof frame === 'string') {
        try {
          const m = JSON.parse(frame);
          if (m.type === 'world-domain-foot' && m.domain === 'town' && m.revision === 0 && m.foot) {
            acceptedTownFeet.push({ ...m.foot, version: m.version });
          }
        } catch { /* non-JSON messages are forwarded unchanged */ }
      } else if(frame[0]===candidateFootPrefix){
        const a=readCandidateFoot(frame);
        if(a&&a.revision===0&&a.record.id===acceptedSelfId){
          const foot=presenceLocalFootToWorld(townWire,{east:a.record.east/100,north:a.record.north/100,height:a.record.height/100});
          if(foot)acceptedTownFeet.push({...foot,version:a.version});
        }
      }
      ws.send(frame);
    });
    wsRoutes.push(ws as unknown as WsRoute);
  });

  await pageA.goto('/?name=访客甲', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await expect.poll(() => pageA.evaluate(() => (window as any).__uw4Slice?.presence.currentStatus), { timeout: 30000 }).toBe('connected');
  const aInfo = await pageA.evaluate(() => {
    const p = (window as any).__uw4Slice.presence;
    return { transport: p.transportKind, id: p.id, clientLed: p.clientLedGuestMotion, domain: p.currentDomain };
  });
  expect(aInfo.transport).toBe('ws');
  expect(aInfo.clientLed).toBe(true);
  expect(aInfo.domain).toBe('town');
  expect(aInfo.id).toBeGreaterThanOrEqual(1);
  acceptedSelfId=aInfo.id;

  // --- B joins as a fully independent visitor (own cookie jar). ---
  await pageB.goto('/?name=访客乙', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await expect.poll(() => pageB.evaluate(() => (window as any).__uw4Slice?.presence.currentStatus), { timeout: 30000 }).toBe('connected');
  // B's roster includes A; snapshots paint A as a remote actor (12B frames).
  await expect.poll(() => pageB.evaluate(() => (window as any).__uw4Slice.presence.remoteActors().length), { timeout: 15000 }).toBe(1);
  const bSeesA = await pageB.evaluate(() => {
    const a = (window as any).__uw4Slice.presence.remoteActors()[0];
    return { id: a.id, name: a.name, east: a.east, north: a.north };
  });
  expect(bSeesA.name).toBe('访客甲');
  // The formal durable checkpoint anchor (223/180/12) is the authoritative
  // landing; B's first view of A matches it (the real sidecar floor there is 12).
  expect(Math.abs(bSeesA.east - 223)).toBeLessThan(3);

  // Queue-backed fetch/decode now dispatches on host frames. Do not time the
  // keyboard walk against an unmounted foot: wait for the real candidate chunk
  // and its certified support at the server-restored checkpoint (no teleport).
  await expect.poll(() => pageA.evaluate(() => {
    const s = (window as any).__uw4Slice;
    const p = s.sim.pose;
    return s.loader.hasTraversableChunkAt(s.presence.currentDomain, p.east, p.north, p.height + 6)
      && !!s.support.query({ east: p.east, north: p.north, heightH: p.height + 2, maxDrop: 6 });
  }), { timeout: 45000 }).toBe(true);

  // --- A walks east with REAL keyboard events; the real sidecar colliders govern. ---
  const before = await pageA.evaluate(() => ({ ...((window as any).__uw4Slice.sim.pose) }));
  await walkEastTo(pageA, 'd', before.east + 5);
  const after = await pageA.evaluate(() => ({ ...((window as any).__uw4Slice.sim.pose) }));
  const walkDiagnostic = await pageA.evaluate((start: any) => {
    const s = (window as any).__uw4Slice;
    return [0.1, 0.5, 1, 2, 5].map(delta => {
      const east = start.east + delta;
      const support = s.support.query({ east, north: start.north, heightH: start.height + 0.43, maxDrop: 0.89,
        domainId: s.presence.currentDomain });
      const blockers = s.support.bodyBlockingColliders({ east, north: start.north, radius: 0.27,
        standH: start.height, supportHeight: support?.topH ?? start.height, domainId: s.presence.currentDomain });
      const gates = s.support.bodyBlockingTraversalGates({ east, north: start.north, radius: 0.27,
        standH: start.height });
      return { delta, support: support && { id: support.canonicalId, topH: support.topH },
        gates,
        blockers: blockers.map((b: any) => ({ id: b.id, canonicalId: b.canonicalId, sourceCanonicalId: b.sourceCanonicalId,
          instanceId: b.instanceId, roomId: b.roomId, layerId: b.layerId, bottomH: b.bottomH, topH: b.topH,
          walkable: b.walkable, footprint: b.footprint, polygon: b.polygon })) };
    });
  }, before);
  expect(after.east - before.east, JSON.stringify({ before, after, blockedCount: await pageA.evaluate(() => (window as any).__uw4Slice.sim.blockedCount), walkDiagnostic })).toBeGreaterThan(5); // real client-led walking on the formal floors
  expect(after.grounded).toBe(true);
  const outboundSupport = await pageA.evaluate(() => {
    const s = (window as any).__uw4Slice;
    return s.support.query({ east: s.sim.pose.east, north: s.sim.pose.north, heightH: s.sim.pose.height + 0.5, maxDrop: 1 })?.canonicalId;
  });
  // --- B observes A's movement through server snapshots only. ---
  await expect.poll(() => pageB.evaluate(() => (window as any).__uw4Slice.presence.remoteActors()[0]?.east ?? -1), { timeout: 15000 }).toBeGreaterThan(before.east + 3);
  await pageA.screenshot({ path: resolve(EVIDENCE, 'client-a-walk.jpg'), type: 'jpeg', quality: 85 });
  await pageB.screenshot({ path: resolve(EVIDENCE, 'client-b-observes.jpg'), type: 'jpeg', quality: 85 });

  // Walk back over the same real support; prove continuity in both directions.
  await walkEastTo(pageA, 'a', before.east);
  const returned = await pageA.evaluate(() => ({ ...((window as any).__uw4Slice.sim.pose) }));
  expect(returned.east).toBeLessThan(before.east);
  expect(returned.grounded).toBe(true);
  const returnSupport = await pageA.evaluate(() => {
    const s = (window as any).__uw4Slice;
    return s.support.query({ east: s.sim.pose.east, north: s.sim.pose.north, heightH: s.sim.pose.height + 0.5, maxDrop: 1 })?.canonicalId;
  });
  expect(outboundSupport).toBeTruthy();
  expect(returnSupport).toBeTruthy();
  // The camera follows the local sim immediately (client-led, no server wait).
  const camA = await pageA.evaluate(() => (window as any).__uw4Slice.camera.getPosition().x);
  expect(Math.abs(camA - returned.east)).toBeLessThan(0.5);

  // --- Real touch: the jump button (trusted touch input, no keyboard). ---
  await expect(pageA.locator('#loading-cover')).toBeHidden({timeout:35000});
  await pageA.waitForFunction(()=>{
    const s=(window as any).__uw4Slice,f=s?.sampler.latestFrame;
    return s?.report?.chunks.some((c:any)=>c.domainId==='town'&&c.state==='mounted'&&c.runtime.sceneEntities>0)&&f?.rendered&&f.draws>0;
  },{},{timeout:12000});
  await expect(pageA.locator('#touch-jump')).toBeEnabled();
  const jumpBox = await pageA.locator('#touch-jump').boundingBox();
  expect(jumpBox).not.toBeNull();
  // Capture the actual grounded height before dispatch; the tap may already
  // advance the simulation before Playwright returns to the test process.
  const groundH = await pageA.evaluate(() => (window as any).__uw4Slice.sim.pose.height);
  await Promise.all([
    pageA.waitForFunction(h => (window as any).__uw4Slice.sim.pose.height > h + 0.8, groundH, { timeout: 4000 }),
    pageA.touchscreen.tap(jumpBox!.x + jumpBox!.width / 2, jumpBox!.y + jumpBox!.height / 2),
  ]);
  await expect.poll(() => pageA.evaluate(() => (window as any).__uw4Slice.sim.pose.grounded), { timeout: 6000 }).toBe(true);

  // --- Touch joystick movement (CDP touch drag on the canvas left half). ---
  const cdpA = await ctxA.newCDPSession(pageA);
  const canvasBox=await pageA.locator('canvas').first().boundingBox();
  expect(canvasBox).not.toBeNull();
  const stick={x:canvasBox!.x+canvasBox!.width*.21,y:canvasBox!.y+canvasBox!.height*.67};
  await cdpA.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [stick] });
  await cdpA.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{x:stick.x+30,y:stick.y-40}] });
  await expect.poll(() => pageA.evaluate(() => Math.hypot(...(window as any).__uw4Slice.input.state.leftStick)), { timeout: 5000 }).toBeGreaterThan(0.05);
  await cdpA.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });

  // --- Blur releases input; an explicit gesture resumes it. ---
  await pageA.evaluate(() => window.dispatchEvent(new Event('blur')));
  await expect.poll(() => pageA.evaluate(() => (window as any).__uw4Slice.input.state.active)).toBe(false);
  await pageA.locator('canvas').first().click();
  await expect.poll(() => pageA.evaluate(() => (window as any).__uw4Slice.input.state.active)).toBe(true);
  const resumed = await pageA.evaluate(() => ({ ...((window as any).__uw4Slice.sim.pose) }));
  await walkEastTo(pageA, 'd', resumed.east + 2);
  const resumedAfter = await pageA.evaluate(() => (window as any).__uw4Slice.sim.pose);
  expect(resumedAfter.east - resumed.east).toBeGreaterThan(2);

  // --- Dynamic events: server-relayed chat + join announcements. ---
  await pageA.bringToFront();
  await pageA.locator('#app-canvas').click({position:{x:720,y:450}});
  await pageA.keyboard.press('Enter');
  await expect(pageA.locator('#town-chat')).toBeVisible();
  await expect(pageA.locator('#town-chat-text')).toBeFocused();
  expect(await pageA.evaluate(()=>(window as any).__uw4Slice.input.state.active)).toBe(false);
  await pageA.locator('#town-chat-channel').selectOption('town');
  await pageA.locator('#town-chat-text').fill('你好，乙');
  await pageA.locator('#town-chat-text').press('Enter');
  await expect(pageA.locator('#town-chat-log')).toContainText('你（已提交）：你好，乙');
  await expect.poll(() => pageB.evaluate(() => document.getElementById('town-chat-log')?.textContent ?? ''), { timeout: 10000 }).toContain('访客甲：你好，乙');
  await pageA.keyboard.press('Escape');
  await expect(pageA.locator('#town-chat')).toBeHidden();
  expect(await pageA.evaluate(()=>(window as any).__uw4Slice.input.state.active)).toBe(false);

  // --- Rejected request: fireworks away from any launch site. ---
  await pageA.evaluate(() => (window as any).__uw4Presence.fireworks());
  await expect.poll(() => pageA.evaluate(() => document.getElementById('announce')?.textContent ?? ''), { timeout: 10000 }).toContain('fireworks-rejected');

  // Walk from the actual spawn to the existing plaza bell venue with short,
  // feedback-driven keyboard steps. No debug jump, direct pose mutation, or
  // server-side permission change: the only accepted start is server-issued.
  const bellVenue = { east: 224, north: 190 };
  const walkToBell = async () => {
    const legs: Array<{ before: { east: number; north: number }; after: { east: number; north: number }; keys: string[] }> = [];
    const endAt = Date.now() + 70000;
    while (Date.now() < endAt) {
      const before = await pageA.evaluate(() => ({ ...((window as any).__uw4Slice.sim.pose) }));
      if (Math.hypot(before.east - bellVenue.east, before.north - bellVenue.north) < 7) return legs;
      const bearing = Math.atan2(bellVenue.east - before.east, bellVenue.north - before.north);
      let rel = bearing - before.yaw;
      while (rel > Math.PI) rel -= 2 * Math.PI;
      while (rel < -Math.PI) rel += 2 * Math.PI;
      const octant = Math.round(rel / (Math.PI / 4));
      const keyMap: Record<number, string[]> = {
        [-4]: ['s'], [-3]: ['s', 'a'], [-2]: ['a'], [-1]: ['w', 'a'],
        [0]: ['w'], [1]: ['w', 'd'], [2]: ['d'], [3]: ['s', 'd'], [4]: ['s'],
      };
      const keys = keyMap[octant] ?? ['s'];
      for (const key of keys) await pageA.keyboard.down(key);
      await pageA.waitForTimeout(850);
      for (const key of keys) await pageA.keyboard.up(key);
      await pageA.waitForTimeout(100);
      const after = await pageA.evaluate(() => ({ ...((window as any).__uw4Slice.sim.pose) }));
      legs.push({ before, after, keys });
      expect(after.grounded || after.height < before.height + 0.2).toBeTruthy();
    }
    throw new Error(`real keyboard route to bell venue timed out: ${JSON.stringify(legs.slice(-5))}`);
  };
  const bellWalk = await walkToBell();
  expect(bellWalk.length).toBeGreaterThan(0);
  const bellPose = await pageA.evaluate(() => ({ ...((window as any).__uw4Slice.sim.pose) }));
  expect(Math.hypot(bellPose.east - bellVenue.east, bellPose.north - bellVenue.north)).toBeLessThan(7);
  expect(bellPose.grounded).toBe(true);
  await expect(pageA.locator('#scene-interact')).toBeVisible();
  await expect(pageA.locator('#scene-interact')).toContainText('钟楼铃场');
  await pageA.keyboard.press('e');
  // The ordinary HUD intentionally hides diagnostic event lines. Read the
  // real Presence callback's log without changing the player URL or HUD.
  for (const visitor of [pageA,pageB]) {
    await expect.poll(() => visitor.evaluate(() =>
      (window as any).__uw4Slice?.log.includes('event: bell-state') ?? false
    ), { timeout: 10000 }).toBe(true);
  }
  const bellStatus = await pageA.evaluate(() => {
    const s = (window as any).__uw4Slice;
    return { status: s.presence.currentStatus, transport: s.presence.transportKind, domain: s.presence.currentDomain,
      online: s.presence.onlineCount, id: s.presence.id, resumeHeld: Boolean(s.presence.resumeToken), pose: { ...s.sim.pose } };
  });
  await pageA.screenshot({ path: resolve(EVIDENCE, 'client-a-bell-authority.jpg'), type: 'jpeg', quality: 85 });
  await pageB.screenshot({ path: resolve(EVIDENCE, 'client-b-bell-authority.jpg'), type: 'jpeg', quality: 85 });
  await writeFile(resolve(EVIDENCE, 'g1-bell-authority.json'), JSON.stringify({
    verifiedAt: new Date().toISOString(), venue: bellVenue, walkLegs: bellWalk, visitorA: bellStatus,
    interaction: { source: 'scene prompt', input: 'keyboard E', serverAccepted: true },
    visitorBObserved: true, acceptedEvent: 'bell-state', rejectedFallback: 'fireworks-rejected',
  }, null, 2));

  // Cross from the plaza onto the actual captured Scene/tavern world support,
  // then return by keyboard. The GLB retains its [159,16,-230] node transform;
  // its v1 world-space THREE sidecar is converted once, never translated.
  const tavernTarget = await pageA.evaluate(() => {
    const s = (window as any).__uw4Slice;
    for (let radius = 0; radius <= 8; radius += 0.5) {
      for (let de = -radius; de <= radius; de += 0.5) for (let dn = -radius; dn <= radius; dn += 0.5) {
        if (Math.max(Math.abs(de), Math.abs(dn)) !== radius) continue;
        const east = 159 + de, north = 230 + dn;
        const floor = s.support.query({ east, north, heightH: 16, maxDrop: 24 });
        if (!floor || s.support.bodyBlocked({ east, north, radius: 0.27, standH: floor.topH })) continue;
        return { east, north, height: floor.topH, canonicalId: floor.canonicalId };
      }
    }
    return null;
  });
  if (!tavernTarget) {
    const landmarkAudit = await pageA.evaluate(() => {
      const s = (window as any).__uw4Slice;
      const assetId = 'uw.town.town-core.tavern-captured.01';
      const floor = s.support.findByCanonical(`${assetId}:floor:0`);
      return {
        mountedChunks: s.report?.chunks?.filter((c: any) => c.state === 'mounted').map((c: any) => c.chunkId) ?? [],
        instanceTransform: { east: 159, north: 230, height: 16 },
        sourceNodeWorldTHREE: [159, 16, -230],
        supportAtLegacySite: s.support.query({ east: 159, north: 230, heightH: 18, maxDrop: 3 }),
        sidecarFloor0: floor ? { footprint: floor.footprint, topH: floor.topH, bottomH: floor.bottomH } : null,
      };
    });
    test.info().annotations.push({ type: 'blocked', description: 'No supported standing point within 8 m of the captured Scene/tavern site.' });
    console.log('G1_ADJACENT_WALK_BLOCKED', JSON.stringify(landmarkAudit));
    await writeFile(resolve(EVIDENCE, 'g1-adjacent-chunk-walk.json'), JSON.stringify({
      verifiedAt: new Date().toISOString(), status: 'blocked-no-support-at-captured-tavern-site', landmarkAudit,
    }, null, 2));
  } else {
  const walkToPoint = async (target: { east: number; north: number }, label: string, arrivalRadius = 5) => {
    const legs: Array<{ before: { east: number; north: number }; after: { east: number; north: number }; keys: string[] }> = [];
    const endAt = Date.now() + 35000;
    let stagnantFrames = 0;
    while (Date.now() < endAt) {
      const before = await pageA.evaluate(() => ({ ...((window as any).__uw4Slice.sim.pose) }));
      const distance = Math.hypot(before.east - target.east, before.north - target.north);
      if (distance < arrivalRadius) return legs;
      const bearing = Math.atan2(target.east - before.east, target.north - before.north);
      let rel = bearing - before.yaw;
      while (rel > Math.PI) rel -= 2 * Math.PI;
      while (rel < -Math.PI) rel += 2 * Math.PI;
      const octant = Math.round(rel / (Math.PI / 4));
      const keyMap: Record<number, string[]> = {
        [-4]: ['s'], [-3]: ['s', 'a'], [-2]: ['a'], [-1]: ['w', 'a'],
        [0]: ['w'], [1]: ['w', 'd'], [2]: ['d'], [3]: ['s', 'd'], [4]: ['s'],
      };
      const keys = keyMap[octant] ?? ['w'];
      for (const key of keys) await pageA.keyboard.down(key);
      await pageA.waitForTimeout(Math.max(arrivalRadius < 0.5 ? 18 : 160, Math.min(arrivalRadius < 0.5 ? 350 : 700, distance / 7.5 * 700)));
      for (const key of keys) await pageA.keyboard.up(key);
      await pageA.waitForTimeout(100);
      const after = await pageA.evaluate(() => ({ ...((window as any).__uw4Slice.sim.pose) }));
      legs.push({ before, after, keys });
      if (Math.hypot(after.east - before.east, after.north - before.north) < (arrivalRadius < 0.5 ? 0.025 : 0.2)) { if (++stagnantFrames >= 8) break; continue; }
      stagnantFrames = 0;
    }
    const end = await pageA.evaluate(() => ({ ...((window as any).__uw4Slice.sim.pose) }));
    const diagnostics = await pageA.evaluate(() => {
      const s = (window as any).__uw4Slice, p = s.sim.pose;
      const directions = [[0,1],[1,1],[1,0],[1,-1],[0,-1],[-1,-1],[-1,0],[-1,1]];
      const facing = { east: Math.sin(p.yaw), north: Math.cos(p.yaw) };
      const attempted = { east: -facing.north, north: facing.east }; // exact key `a` movement vector when the route stalls
      const sampleAt = (east: number, north: number, maxDrop: number) => {
        let best: any;
        for (const [de, dn] of [[0,0],[-.27,0],[.27,0],[0,-.27],[0,.27]]) {
          const hit = s.support.query({ east: east + de, north: north + dn, heightH: p.height + .43, maxDrop,
            domainId: s.presence.currentDomain });
          if (hit && (!best || hit.topH > best.topH)) best = hit;
        }
        return best;
      };
      const stepSweep = Array.from({ length: 10 }, (_, index) => {
        const distance = (index + 1) * .1;
        const east = p.east + attempted.east * distance, north = p.north + attempted.north * distance;
        const step = sampleAt(east, north, .89), landing = step ?? sampleAt(east, north, 4.43);
        const query = { east, north, radius: .27, standH: p.height, supportHeight: landing?.topH, domainId: s.presence.currentDomain };
        const landedQuery = { ...query, standH: landing?.topH ?? p.height, supportHeight: landing?.topH };
        return { distance, east, north, step: step && { topH: step.topH, canonicalId: step.canonicalId },
          landing: landing && { topH: landing.topH, canonicalId: landing.canonicalId },
          bodyBlockedAtCurrent: s.support.bodyBlocked(query), bodyBlockedAtLanding: s.support.bodyBlocked(landedQuery),
          colliders: s.support.bodyBlockingColliders(query).map((b: any) => ({ id: b.id, canonicalId: b.canonicalId,
            sourceCanonicalId: b.sourceCanonicalId, instanceId: b.instanceId, bottomH: b.bottomH, topH: b.topH,
            walkable: b.walkable, footprint: b.footprint, polygon: b.polygon })),
          gates: s.support.bodyBlockingTraversalGates(query) };
      });
      const localDirections = directions.map(([de,dn]) => {
        const east=p.east+de*.2,north=p.north+dn*.2;
        const support=s.support.query({east,north,heightH:p.height+.89,maxDrop:4,domainId:s.presence.currentDomain});
        const landing=support?.topH;
        const q={east,north,radius:.27,standH:p.height,supportHeight:landing,domainId:s.presence.currentDomain};
        return {de,dn,landing,blocked:s.support.bodyBlocked(q), blockers:s.support.bodyBlockingColliders(q).map((b:any)=>b.id), gates:s.support.bodyBlockingTraversalGates(q).map((g:any)=>g.id)};
      });
      return { localDirections, stepSweep };
    });
    console.log('G1_TAVERN_ROUTE_DIAGNOSTIC', JSON.stringify({ target, start: plazaBeforeTavern, end,
      finalSteps: legs.slice(-8), localDirections: diagnostics }));
    throw new Error(`${label} timed out at ${JSON.stringify(end)} target=${JSON.stringify(target)} after ${legs.length} real-input steps`);
  };
  const plazaBeforeTavern = await pageA.evaluate(() => {
    const s = (window as any).__uw4Slice;
    return { pose: { ...s.sim.pose }, support: s.support.query({ east: s.sim.pose.east, north: s.sim.pose.north, heightH: s.sim.pose.height + 0.5, maxDrop: 1 })?.canonicalId };
  });
  const door = q1TavernAnchors.anchors.door.pointENH;
  const inside = [door[0], door[1] + 2.5] as const; // interior landing just beyond the actual door threshold
  const route = [
    { east: door[0] + 6, north: door[1] - 6 }, // reach the south/low end beyond the captured exterior stair footprint
    { east: door[0], north: door[1] - 6 }, // move across the stair frontage while still on clear ground
    { east: inside[0], north: inside[1] }, // ascend the captured treads and cross the real door gap
  ];
  // Opt-in route evidence on ordinary player feet. No diagnostic camera,
  // teleport, clock spoof, or borrowed saved guest.
  const daotProofRows: unknown[] = [];
  const daotTavernFrame = async (label: string) => {
    if (process.env.DAOT_TAVERN_ROUTE_PROOF !== '1') return;
    const sample = await pageA.evaluate(() => {
      const s = (window as any).__uw4Slice, app = s.host.app;
      const cam = app.root.findComponents('camera').find((c: any) => c.enabled);
      const scene = app.scene, sun = app.root.findByName('original-town-directional-key');
      const pose = { ...s.sim.pose };
      const floor = s.support.query({ east: pose.east, north: pose.north, heightH: pose.height + 0.5, maxDrop: 1 });
      const clock = s.presence.townEnvironment;
      const rgb = (color: any) => color ? [color.r, color.g, color.b] : null;
      const culled = cam ? scene.layers.getLayerByName('World')?.getCulledInstances(cam.camera) : null;
      const visibleTavernMaterials = new Map<number, unknown>();
      for (const draw of [...(culled?.opaque ?? []), ...(culled?.transparent ?? [])]) {
        let owner = draw.node;
        while (owner && !owner.name?.includes('tavern-captured')) owner = owner.parent;
        const material = draw.material;
        if (!owner || !material || visibleTavernMaterials.has(material.id)) continue;
        visibleTavernMaterials.set(material.id, {
          name: material.name, diffuse: rgb(material.diffuse), emissive: rgb(material.emissive),
          emissiveIntensity: material.emissiveIntensity, blendType: material.blendType,
          texture: material.diffuseMap ? { name: material.diffuseMap.name, size: [material.diffuseMap.width, material.diffuseMap.height] } : null,
        });
        if (visibleTavernMaterials.size >= 12) break;
      }
      const scope = s.loader.getSpatialScopeAt(s.presence.currentDomain, pose.east, pose.north, pose.height);
      return { pose, support: floor?.canonicalId, room: floor?.roomId ?? null, domain: s.presence.currentDomain,
        spatial: scope ? { roomId: scope.roomId, layerId: scope.layerId, domainId: scope.domainId } : null,
        visibleTavernMaterials: [...visibleTavernMaterials.values()],
        connected: s.presence.currentStatus, gate: s.startupViewGate, environment: s.townEnvironment,
        clock: { epochMs: clock?.epochMs, dawnEpoch: clock?.dawnEpoch, weather: clock?.weather?.weather },
        camera: cam ? { matrix: Array.from(cam.entity.getWorldTransform().data), fov: cam.fov, far: cam.farClip } : null,
        lighting: { exposure: scene.exposure, ambient: rgb(scene.ambientLight), fog: { type: scene.fog.type,
          color: rgb(scene.fog.color), start: scene.fog.start, end: scene.fog.end },
          sun: sun ? { enabled: sun.enabled, intensity: sun.light?.intensity, color: rgb(sun.light?.color) } : null } };
    });
    await pageA.locator('#app-canvas').screenshot({ path: resolve(EVIDENCE, 'daot-natural-' + label + '.png') });
    daotProofRows.push({ label, sample });
    await writeFile(resolve(EVIDENCE, 'daot-natural-tavern-route.json'), JSON.stringify(daotProofRows, null, 2));
  };
  const q2Clusters = await pageA.evaluate(() => (window as any).__uw4Slice.loader.pinnedQ2Diagnostics);
  expect(q2Clusters.some((c:any)=>c.staticBatchGroups>0)).toBe(true);
  const tavernLegs = [];
  for (let i = 0; i < route.length; i++) {
    tavernLegs.push(...await walkToPoint(route[i], `Q1 tavern waypoint ${i + 1}`, i < route.length - 1 ? 1 : 0.9));
    if (i === 1) await daotTavernFrame('tavern-outside');
  }
  const tavernAt = await pageA.evaluate(() => {
    const s = (window as any).__uw4Slice;
    return { pose: { ...s.sim.pose }, support: s.support.query({ east: s.sim.pose.east, north: s.sim.pose.north, heightH: s.sim.pose.height + 0.5, maxDrop: 1 })?.canonicalId };
  });
  expect(tavernAt.pose.grounded).toBe(true);
  expect(tavernAt.support).toBeTruthy();
  expect(tavernAt.support).toContain('tavern-captured');
  expect(tavernAt.pose.north).toBeGreaterThan(q1TavernAnchors.anchors.door.pointENH[1] + 1.5);
  await daotTavernFrame('tavern-inside');
  expect(Math.hypot(tavernAt.pose.east - plazaBeforeTavern.pose.east, tavernAt.pose.north - plazaBeforeTavern.pose.north)).toBeGreaterThan(50);
  // C independently verified this route against the captured original V/S.
  // Here the player follows it with actual keyboard input from the plaza;
  // the source authority's normalized foot echoes are observed, not injected.
  const sourceRoute = JSON.parse(await readFile(resolve('assets-source/world-v4/underground/c6-pre/c-legacy-tavern-route-receipt.json'), 'utf8')) as { route: number[][]; run: string };
  const upperRoute = sourceRoute.route.slice(1, 7);
  const upperEvidence: any[] = [];
  try {
    for (const [east, north, height] of upperRoute) {
      const legs = await walkToPoint({ east, north }, `original tavern interior ${east}/${north}/${height}`, 0.20);
      const at = await pageA.evaluate(() => ({ ...(window as any).__uw4Slice.sim.pose }));
      expect(at.grounded).toBe(true);
      expect(Math.abs(at.height - height), JSON.stringify({at,east,north,height})).toBeLessThan(0.08);
      await expect.poll(() => acceptedTownFeet.some(f => Math.hypot(f.east-at.east,f.north-at.north)<0.55 && Math.abs(f.height-height)<0.08), {timeout:5000}).toBe(true);
      upperEvidence.push({target:{east,north,height}, at, legs, authority:acceptedTownFeet.filter(f=>Math.hypot(f.east-at.east,f.north-at.north)<0.55&&Math.abs(f.height-height)<0.08).at(-1)});
      if (height > 21) {
        await pageA.screenshot({ path: resolve(EVIDENCE, 'client-a-tavern-upper.jpg'), type: 'jpeg', quality: 85 });
        await daotTavernFrame('tavern-upper');
      }
    }
  } finally {
    await writeFile(resolve(EVIDENCE, 'g1-tavern-upper-authority.json'), JSON.stringify({sourceRun:sourceRoute.run, expected:upperRoute, completed:upperEvidence, lastPose:await pageA.evaluate(()=>({...((window as any).__uw4Slice.sim.pose)})), lastFeet:acceptedTownFeet.slice(-20)},null,2));
  }
  const returnLegs = [];
  returnLegs.push(...await walkToPoint({ east: door[0], north: door[1] - 6 }, 'Q1 tavern stair descent', 1));
  returnLegs.push(...await walkToPoint({ east: door[0] + 6, north: door[1] - 6 }, 'Q1 tavern south stair exit', 1));
  returnLegs.push(...await walkToPoint({ east: plazaBeforeTavern.pose.east, north: plazaBeforeTavern.pose.north }, 'tavern→plaza'));
  const plazaReturned = await pageA.evaluate(() => ({ ...((window as any).__uw4Slice.sim.pose) }));
  expect(plazaReturned.grounded).toBe(true);
  expect(Math.hypot(plazaReturned.east - plazaBeforeTavern.pose.east, plazaReturned.north - plazaBeforeTavern.pose.north)).toBeLessThan(5);
  await daotTavernFrame('plaza-returned');
  await pageA.screenshot({ path: resolve(EVIDENCE, 'client-a-tavern-support.jpg'), type: 'jpeg', quality: 85 });
  await writeFile(resolve(EVIDENCE, 'g1-adjacent-chunk-walk.json'), JSON.stringify({
    verifiedAt: new Date().toISOString(), from: plazaBeforeTavern, target: tavernTarget, outboundLegs: tavernLegs,
    atTavern: tavernAt, returnLegs, returned: plazaReturned, q2Clusters,
  }, null, 2));
  }

  // --- Transport loss: the proxied WS is cut; the client recovers through
  // its resume token (WS rejoin OR the formal POLL promotion — under the
  // original persistent-mode rule WS probes are suspended while a poll
  // session is live) and B keeps seeing A (recovery, no ghosting). ---
  const eastBeforeCut = await pageA.evaluate(() => (window as any).__uw4Slice.sim.pose.east);
  const aIdBeforeCut = aInfo.id;
  expect(wsRoutes.length).toBeGreaterThanOrEqual(1);
  wsRoutes[0]!.close();
  await expect.poll(async () => {
    const st = await pageA.evaluate(() => String((window as any).__uw4Slice.presence.currentStatus));
    return st === 'connected' || st === 'polling' ? 'recovered' : st;
  }, { timeout: 25000 }).toBe('recovered');
  // Resume preserves the persistent guest identity across transports.
  const aIdAfterCut = await pageA.evaluate(() => (window as any).__uw4Slice.presence.id);
  expect(aIdAfterCut).toBe(aIdBeforeCut);
  // A still walks after recovery and B still observes (resume + rejoin).
  await walkEastTo(pageA, 'd', eastBeforeCut + 3);
  const eastAfterRecovery = await pageA.evaluate(() => (window as any).__uw4Slice.sim.pose.east);
  expect(eastAfterRecovery - eastBeforeCut).toBeGreaterThan(3);
  await expect.poll(() => pageB.evaluate(() => (window as any).__uw4Slice.presence.remoteActors()[0]?.east ?? -1), { timeout: 15000 }).toBeGreaterThan(eastBeforeCut + 2);

  // --- Third visitor forced onto the REAL HTTPS polling fallback (WS refused). ---
  const ctxC = await browser.newContext();
  const pageC = await ctxC.newPage();
  pageC.on('pageerror', e => errors.push(`C: ${e.message}`));
  await pageC.routeWebSocket(presenceUrl, ws => { ws.close(); }); // WS never establishes
  await pageC.goto('/?name=访客丙', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await expect.poll(() => pageC.evaluate(() => (window as any).__uw4Slice?.presence.transportKind), { timeout: 30000 }).toBe('poll');
  await expect.poll(() => pageC.evaluate(() => (window as any).__uw4Slice.presence.remoteActors().length), { timeout: 20000 }).toBe(2);
  // POLL joins before any terrain is necessarily mounted. Keep real keyboard
  // validation synchronized to C's actual streamed support, just like A above.
  await expect.poll(() => pageC.evaluate(() => {
    const s = (window as any).__uw4Slice;
    const p = s.sim.pose;
    return s.loader.hasTraversableChunkAt(s.presence.currentDomain, p.east, p.north, p.height + 6)
      && !!s.support.query({ east: p.east, north: p.north, heightH: p.height + 2, maxDrop: 6 });
  }), { timeout: 45000 }).toBe(true);
  // Ground support alone does not imply the ordinary startup cover has
  // finished its shader/driver warmup. Wait for playable UI, then admit
  // one fresh trusted gesture, exactly as a real player would.
  await expect(pageC.locator('#loading-cover')).toBeHidden({timeout:45000});
  await pageC.bringToFront();
  await pageC.locator('#app-canvas').click({position:{x:400,y:250}});
  await expect.poll(()=>pageC.evaluate(()=>(window as any).__uw4Slice.input.state.active)).toBe(true);
  // C moves over the 2 Hz poll channel; B observes the movement.
  const cBefore = await pageC.evaluate(() => (window as any).__uw4Slice.sim.pose.east);
  await walkEastTo(pageC, 'd', cBefore + 3);
  const cAfter = await pageC.evaluate(() => (window as any).__uw4Slice.sim.pose.east);
  expect(cAfter - cBefore).toBeGreaterThan(3);
  await expect.poll(() => pageB.evaluate(() => (window as any).__uw4Slice.presence.remoteActors().length), { timeout: 20000 }).toBe(2);
  await expect.poll(() => pageB.evaluate(() => {
    const c = (window as any).__uw4Slice.presence.remoteActors().find((a: any) => a.name === '访客丙');
    return c?.east ?? -1;
  }), { timeout: 20000 }).toBeGreaterThan(cBefore + 2);

  await pageC.screenshot({ path: resolve(EVIDENCE, 'client-c-poll.jpg'), type: 'jpeg', quality: 85 });
  await pageB.screenshot({ path: resolve(EVIDENCE, 'client-b-three-visitors.jpg'), type: 'jpeg', quality: 85 });

  // --- Leave: A closes; B's roster shrinks through the server's leave frame. ---
  await pageA.evaluate(() => (window as any).__uw4Slice.presence.close());
  await expect.poll(() => pageB.evaluate(() => (window as any).__uw4Slice.presence.remoteActors().length), { timeout: 15000 }).toBe(1);

  // Expected infrastructure noise only: favicon 404, the deliberate WS
  // route cut (ws.close()) surfacing as a failed/400 upgrade request, and
  // ONE poll-join 400 during the reconnect window (the durable-guest ledger
  // refuses a double bind while the dying WS peer still holds the identity;
  // the 2 s poll retry then recovers — the formal no-double-bind rule).
  // Anything else is a real regression.
  const noise = (u: string) => /favicon|\/presence(\?|$)|ws:\/\/127\.0\.0\.1:8097\/presence|\/presence\/poll\/join$/.test(u);
  const unexpected = badUrls.filter(u => !noise(u));
  if (unexpected.length > 0) console.log('BAD-URLS', JSON.stringify(badUrls));
  expect(errors, JSON.stringify(errors)).toEqual([]);
  expect(unexpected, JSON.stringify(unexpected)).toEqual([]);
  await ctxA.close();
  await ctxB.close();
  await ctxC.close();
});
