/** Q1 diagnostic: read the server cable-line frames after an ordinary join. */
import { test, expect } from '@playwright/test';

test('Q1 cable state probe', async ({ page }) => {
  test.setTimeout(120000);
  await page.goto('/?name=Q1-Cable-State', { waitUntil: 'domcontentloaded' });
  await expect.poll(async () => page.evaluate(() => {
    const s = (window as any).__uw4Slice;
    return !!(s?.presence && s.presence.status === 'connected' && !document.getElementById('loading-cover')!.hidden);
  }), { timeout: 60000 }).toBe(true);
  const state = await page.evaluate(() => {
    const s = (window as any).__uw4Slice;
    return {
      line1: s.presence.getCableLineState?.(1) ?? 'NO-METHOD',
      line2: s.presence.getCableLineState?.(2) ?? 'NO-METHOD',
      now: s.presence.cableServerNow?.() ?? 'NO-METHOD',
      env: s.presence.townEnvironment,
      domain: s.presence.currentDomain,
    };
  });
  console.log('CABLE_STATE ' + JSON.stringify(state));
});
