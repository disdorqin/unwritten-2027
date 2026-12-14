import { test, expect } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

test('X01 preview query cannot create mission state or arm the formal scene', async ({ page }) => {
  test.setTimeout(90000);
  const errors: string[] = [];
  const badResponses: string[] = [];
  const missionFrames: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('response', response => {
    if (response.status() >= 400 && !response.url().endsWith('/favicon.ico')) {
      badResponses.push(`${response.status()} ${response.url()}`);
    }
  });
  page.on('websocket', socket => socket.on('framesent', frame => {
    if (typeof frame.payload === 'string' && /space-mission-(?:depart|action)/.test(frame.payload)) {
      missionFrames.push(frame.payload);
    }
  }));

  await page.goto('/?backend=webgl2&prewarm=off&x01-scene=preview&diag=1', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#loading-cover')).toBeHidden({ timeout: 60000 });
  await expect.poll(() => page.evaluate(() => {
    const state = (window as any).__uw4Slice;
    return !!state?.presence && state.presence.currentStatus === 'connected';
  }), { timeout: 30000 }).toBe(true);

  const state = await page.evaluate(() => {
    const slice = (window as any).__uw4Slice;
    const canvas = document.querySelector<HTMLCanvasElement>('#app-canvas')!;
    const gl = canvas.getContext('webgl2');
    return {
      backend: slice.host.app.graphicsDevice?.isWebGL2 === true ? 'webgl2' : 'other',
      context: !!gl,
      connected: slice.presence.currentStatus === 'connected',
      locked: slice.presence.spaceMissionLocked,
      projection: slice.presence.spaceMissionPresentation ?? null,
      scene: slice.x01Scene,
      fakeActor: slice.host.app.root.findByName('uw-x01-actor-player') !== null,
      hudHidden: document.querySelector<HTMLElement>('#space-mission-status')?.hidden ?? true,
      inputActive: slice.input.state.active,
    };
  });
  expect(state.context).toBe(true);
  expect(state.backend).toBe('webgl2');
  expect(state.connected).toBe(true);
  expect(state.locked).toBe(false);
  expect(state.projection).toBeNull();
  expect(state.scene?.diagnostics).toMatchObject({ active: false, actors: 0, ready: false });
  expect(state.scene?.lease).toBe(false);
  expect(state.fakeActor).toBe(false);
  expect(state.hudHidden).toBe(true);
  expect(missionFrames).toEqual([]);
  expect(errors).toEqual([]);
  expect(badResponses).toEqual([]);

  const evidence = { url: page.url(), state, errors, badResponses, missionFrames,
    assertion: 'query parameters do not construct a projection, mount the X01 scene, lock input, or emit mission wire events' };
  const out = resolve(process.env.JA02_EVIDENCE_DIR ?? '.evidence/x01-formal-query-gate');
  await mkdir(out, { recursive: true });
  await writeFile(resolve(out, 'x01-formal-query-gate.json'), JSON.stringify(evidence, null, 2));
  console.log('X01_FORMAL_QUERY_GATE ' + JSON.stringify(evidence));
});
