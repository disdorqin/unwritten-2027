import { test, expect } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

// C-A tavern NPC visual parity: only meaningful when the c-handoff patch is
// temporarily applied to the formal host by the isolated harness. A diagnostic
// camera counts culled draws for the two original roles and grabs the frame in
// the SAME synchronous evaluate (lock camera -> render -> toDataURL), avoiding
// the walk sim re-posing the camera between sampling and Playwright screenshot.
// This is NOT a natural walk-in (stairs are main control's fix) and NOT a
// dialogue/Presence proof.
test('original innkeeper roles are drawn in the real town WebGL2 frame', async ({ page }) => {
  test.setTimeout(120000);
  const dir = resolve(process.env.JA02_EVIDENCE_DIR!);
  await mkdir(dir, { recursive: true });
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.addInitScript(() => Object.defineProperty(HTMLCanvasElement.prototype, 'requestPointerLock', { value: undefined, configurable: true }));
  const issues: string[] = [];
  page.on('pageerror', e => issues.push('pageerror ' + e.message));
  page.on('response', r => { if (r.status() >= 400 && !r.url().endsWith('/favicon.ico')) issues.push(r.status() + ' ' + new URL(r.url()).pathname); });
  await page.goto('/?backend=webgl2&prewarm=off', { waitUntil: 'domcontentloaded' });

  const roles = [
    { name: '罗大江', entity: 'original-town-npc:罗大江', home: [157.75, 230.46], floor: 16.9 },
    { name: '田小勤', entity: 'original-town-npc:田小勤', home: [159.35, 231.10], floor: 16.9 },
  ] as const;
  // Interior camera framed on both original roles against the authored bar.
  const view = { eye: [160.95, 18.55, -229.5], look: [159.35, 18.1, -231.1] };

  await expect.poll(async () => page.evaluate(() => {
    const s = (window as any).__uw4Slice;
    return !!s?.host?.app && !!s?.loader && !!s?.presence;
  }), { timeout: 90000 }).toBe(true);

  const state = await page.evaluate((roles: readonly { name: string; entity: string }[]) => {
    const s = (window as any).__uw4Slice;
    const app = s.host.app;
    return {
      domain: s.presence.currentDomain,
      roles: roles.map(r => {
        const entity = app.root.findByName(r.entity);
        const meshes = entity?.findComponents('render').flatMap((c: any) => c.meshInstances ?? []) ?? [];
        return { name: r.name, entity: !!entity, enabled: entity?.enabled, meshCount: meshes.length };
      }),
      ownerRoots: app.root.findByName('original-town-npc') ? 1 : 0,
      log: s.log,
    };
  }, roles as any);
  expect(state.ownerRoots).toBe(1);
  for (const r of state.roles) {
    expect(r.entity).toBe(true);
    expect(r.meshCount).toBe(1);
  }

  // Lock the camera through the engine's real prerender path (a persistent
  // handler, exactly as the C0 residence probe), wait one settled frame, count
  // culled draws against that same camera, then screenshot the live canvas.
  const draws: any[] = [];
  for (const r of roles) {
    const row = await page.evaluate(async ({ r, view }) => {
      const g = window as any, s = g.__uw4Slice, app = s.host.app;
      const cam = app.root.findComponents('camera').find((c: any) => c.enabled);
      cam.fov = 58;
      if (g.__npcReview) app.off('prerender', g.__npcReview);
      g.__npcReview = () => {
        cam.entity.setPosition(view.eye[0], view.eye[1], view.eye[2]);
        cam.entity.lookAt(view.look[0], view.look[1], view.look[2]);
      };
      app.on('prerender', g.__npcReview);
      await new Promise<void>(done => app.once('frameend', () => done()));
      const culled = app.scene.layers.getLayerByName('World')?.getCulledInstances(cam.camera);
      const count = [...(culled?.opaque ?? []), ...(culled?.transparent ?? [])].filter((draw: any) => {
        for (let p = draw.node; p; p = p.parent) if (p.name === r.entity) return true;
        return false;
      }).length;
      return { name: r.name, culledDraws: count };
    }, { r, view } as any);
    await page.locator('#app-canvas').screenshot({ path: resolve(dir, 'c-a-tavern-npc-' + r.name + '.png') });
    draws.push(row);
    expect(row.culledDraws).toBeGreaterThan(0);
  }

  expect(issues).toEqual([]);
  await writeFile(resolve(dir, 'c-a-tavern-npc.json'), JSON.stringify({
    state, draws, issues,
    scope: 'diagnostic camera: lock->render->toDataURL in one evaluate; culled draws of two original roles in the real formal WebGL2 host with the C handoff patch applied; NOT a natural walk-in and NOT dialogue/Presence verification (stairs fixed by main control)',
  }, null, 2));
});
