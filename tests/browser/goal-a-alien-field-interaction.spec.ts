import { expect, test } from '@playwright/test';

const preview = '/tools/voxel-tavern/town-blockout/alien-world/preview.html';
const wrapAngle = (angle: number): number => {
  while (angle > Math.PI) angle -= Math.PI * 2;
  while (angle < -Math.PI) angle += Math.PI * 2;
  return angle;
};

test('Goal-A landing: walk from the arrival gate, turn in place, and complete the field task', async ({ page }) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  await page.goto(preview);
  await page.locator('#position').waitFor();
  await page.waitForTimeout(1600);

  // Keep real pointer-lock input inside the viewport through the three planned turns.
  let cursorX = 1200, cursorY = 450;
  await page.mouse.move(cursorX, cursorY);
  await page.keyboard.press('f');
  await expect.poll(() => page.evaluate(() => document.pointerLockElement?.id ?? '')).toBe('world');
  await expect.poll(() => page.locator('#position').innerText()).toMatch(/[\d.-]+\s*\/\s*[\d.-]+\s*\/\s*[\d.-]+/);

  const position = async (): Promise<{ east: number; north: number; height: number }> => {
    const match = (await page.locator('#position').innerText()).match(/([\d.-]+)\s*\/\s*([\d.-]+)\s*\/\s*([\d.-]+)/);
    if (!match) throw new Error('first-person position is not available yet');
    return { east: Number(match[1]), north: Number(match[2]), height: Number(match[3]) };
  };
  // The candidate starts facing the first registered route segment from E64/N64 to E80/N82.
  let yaw = -Math.atan2(16, 18), pitch = -0.05;
  const turn = async (nextYaw: number, nextPitch = pitch): Promise<void> => {
    const dx = Math.round(-wrapAngle(nextYaw - yaw) / 0.0022);
    const dy = Math.round((pitch - nextPitch) / 0.0019);
    cursorX += dx;
    cursorY += dy;
    expect(cursorX).toBeGreaterThan(0);
    expect(cursorX).toBeLessThan(1440);
    expect(cursorY).toBeGreaterThan(0);
    expect(cursorY).toBeLessThan(900);
    await page.mouse.move(cursorX, cursorY);
    yaw = wrapAngle(yaw - dx * 0.0022);
    pitch = Math.max(-1.25, Math.min(1.25, pitch - dy * 0.0019));
    await page.waitForTimeout(100);
  };
  const walkTo = async (targetEast: number, targetNorth: number): Promise<void> => {
    for (let attempt = 0; attempt < 24; attempt++) {
      const current = await position();
      const eastDelta = targetEast - current.east;
      const northDelta = targetNorth - current.north;
      const distance = Math.hypot(eastDelta, northDelta);
      if (distance <= 0.35) return;
      await turn(-Math.atan2(eastDelta, northDelta));
      await page.keyboard.down('w');
      await page.waitForTimeout(Math.min(750, Math.max(250, (distance - 0.15) / 4.1 * 1000)));
      await page.keyboard.up('w');
      await page.waitForTimeout(550);
    }
    const finalPosition = await position();
    throw new Error(`could not walk to ${targetEast}/${targetNorth}; stopped at ${finalPosition.east}/${finalPosition.north}`);
  };

  // Route join -> station south door -> map table approach. E/N remain local metres.
  await walkTo(80, 82);
  await walkTo(80, 87.8);
  await walkTo(72.2, 92);

  const current = await position();
  const targetEast = 72.2, targetNorth = 93.8;
  const deltaEast = targetEast - current.east;
  const deltaNorth = targetNorth - current.north;
  const distance = Math.hypot(deltaEast, deltaNorth);
  const targetPitch = Math.atan2(1.57 - 1.65, distance);
  await turn(-Math.atan2(deltaEast, deltaNorth), targetPitch);
  await expect(page.locator('#interaction-prompt')).toBeVisible();
  await expect(page.locator('#interaction-prompt')).toContainText('E操作设备');
  await page.keyboard.press('e');
  await expect(page.locator('#field-status')).toContainText('勘测完成：地形点与回门基准已登记');
  expect(pageErrors).toEqual([]);
});
