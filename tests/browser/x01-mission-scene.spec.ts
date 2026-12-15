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

  await page.goto('/?backend=webgl2&x01-scene=preview&diag=1', { waitUntil: 'domcontentloaded' });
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
      startupPrewarm: slice.startupPrewarm ?? null,
      falseWarmupWarning: document.body.innerText.includes('图形预热候选未通过'),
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
  if (state.startupPrewarm?.error?.includes('prewarm draw set changed; retry with current workset')) {
    expect(state.falseWarmupWarning).toBe(false);
  }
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

test('X01 pinned GLBs mount and render through a real WebGL2 scene lease', async ({ page }) => {
  test.setTimeout(120000);
  const errors: string[] = [];
  const failed: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('response', response => { if (response.status() >= 400) failed.push(`${response.status()} ${response.url()}`); });
  await page.goto('/tests/browser/x01-mission-scene-harness.html', { waitUntil: 'domcontentloaded' });
  await expect.poll(() => page.evaluate(() => typeof (window as any).runX01MissionSceneGpu), { timeout: 10000 }).toBe('function');
  const { screenshotDataUrl, ...result } = await page.evaluate(() => (window as any).runX01MissionSceneGpu());
  expect(result.backend).toBe('webgl2');
  expect(result.loaded).toHaveLength(4);
  expect(result.loaded.every((asset: any) => asset.status === 200 && asset.bytes === 5320 && /^[a-f0-9]{64}$/.test(asset.sha256))).toBe(true);
  expect(result.draws).toBeGreaterThan(0);
  expect(result.pixels.changed).toBeGreaterThan(250);
  expect(result.actors).toBe(5);
  expect(result.leaseReady).toBe(true);
  expect(result.inputSent).toHaveLength(1);
  expect(result.blurDisarmed).toBe(true);
  expect(result.retired).toMatchObject({ active: false, actors: 0 });
  expect(result.registry.liveInstances).toBe(0);
  expect(errors).toEqual([]);
  expect(failed).toEqual([]);
  const out = resolve(process.env.A_P0_EVIDENCE_DIR ?? '.evidence/x01-scene');
  await mkdir(out, { recursive: true });
  const screenshot = resolve(out, 'x01-gpu-scene.png');
  await writeFile(screenshot, Buffer.from(String(screenshotDataUrl).replace(/^data:image\/png;base64,/, ''), 'base64'));
  const evidence = { ...result, errors, failed, screenshot, scope: 'isolated presentation fixture only; no Presence or campaign authority' };
  await writeFile(resolve(out, 'x01-gpu-scene.json'), JSON.stringify(evidence, null, 2));
  console.log('X01_GPU_SCENE ' + JSON.stringify(evidence));
});
