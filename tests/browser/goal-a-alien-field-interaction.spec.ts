import { expect, test } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import * as THREE from 'three';
import { GOAL_A_DOMAINS } from '../../tools/voxel-tavern/town-blockout/alien-world/core/goal-a-domains';
import { createGoalARegionScene, supportAtRegion } from '../../tools/voxel-tavern/town-blockout/alien-world/geometry/goal-a-region';
import { goalAInteractionFor } from '../../tools/voxel-tavern/town-blockout/alien-world/geometry/goal-a-interactions';

const preview = '/tools/voxel-tavern/town-blockout/alien-world/preview.html';
const wrapAngle = (angle: number): number => {
  while (angle > Math.PI) angle -= Math.PI * 2;
  while (angle < -Math.PI) angle += Math.PI * 2;
  return angle;
};

const approaches = [
  { domainId: 'alien-red-landing', taskId: 'red-landing-survey', path: [[80, 82], [80, 87.8], [72.2, 92]] },
  { domainId: 'alien-red-quarry', taskId: 'red-quarry-power', path: [[390, 362], [390, 370.8], [386, 375], [386, 381.5], [397.8, 382]] },
  { domainId: 'alien-signal-relay', taskId: 'silent-relay-calibration', path: [[376, 350], [376, 344], [376, 340], [376.75, 342.75]] },
  { domainId: 'alien-signal-observatory', taskId: 'silent-observatory-chart', path: [[240, 220], [240, 236]] },
] as const;

for (const approach of approaches) test(`Goal-A ${approach.domainId}: enter, navigate, turn in place, and complete its field task`, async ({ page }) => {
  test.setTimeout(900_000);
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  console.log(`[Goal-A ${approach.domainId}] opening preview`);
  await page.goto(preview);
  await page.locator('#position').waitFor();
  console.log(`[Goal-A ${approach.domainId}] preview ready`);
  // Keep pointer-lock's synthetic cursor in a wide virtual viewport for the
  // long out-and-back walk; a narrow cursor range clips 180° southbound turns.
  await page.setViewportSize({ width: 8192, height: 900 });
  await page.waitForTimeout(1600);
  await page.locator('#domain').selectOption(approach.domainId);
  await page.waitForTimeout(500);
  const domain = GOAL_A_DOMAINS.find(({ id }) => id === approach.domainId)!;

  // Keep real pointer-lock input inside the viewport and count actual browser deltas.
  let cursorX = 4096, cursorY = 450;
  await page.evaluate(() => {
    (window as Window & { __goalAPointerMoves?: Array<{ x: number; y: number }> }).__goalAPointerMoves = [];
    document.addEventListener('mousemove', (event) => {
      (window as Window & { __goalAPointerMoves?: Array<{ x: number; y: number }> }).__goalAPointerMoves?.push({
        x: event.movementX, y: event.movementY,
      });
    });
  });
  await page.mouse.move(cursorX, cursorY);
  await page.keyboard.press('f');
  await expect.poll(() => page.evaluate(() => document.pointerLockElement?.id ?? '')).toBe('world');
  await expect.poll(() => page.locator('#position').innerText()).toMatch(/[\d.-]+\s*\/\s*[\d.-]+\s*\/\s*[\d.-]+/);

  const position = async (): Promise<{ east: number; north: number; height: number }> => {
    const match = (await page.locator('#position').innerText()).match(/([\d.-]+)\s*\/\s*([\d.-]+)\s*\/\s*([\d.-]+)/);
    if (!match) throw new Error('first-person position is not available yet');
    return { east: Number(match[1]), north: Number(match[2]), height: Number(match[3]) };
  };
  // Match setWalking()'s route-derived spawn orientation for this selected domain.
  const firstRoutePoint = domain.route[1]!;
  let yaw = -Math.atan2(firstRoutePoint.east - domain.entry.east, firstRoutePoint.north - domain.entry.north);
  let pitch = -0.05;
  const turn = async (nextYaw: number, nextPitch = pitch): Promise<void> => {
    const dx = Math.round(-wrapAngle(nextYaw - yaw) / 0.0022);
    const dy = Math.round((pitch - nextPitch) / 0.0019);
    cursorX += dx;
    cursorY += dy;
    const moveCount = await page.evaluate(() =>
      (window as Window & { __goalAPointerMoves?: Array<{ x: number; y: number }> }).__goalAPointerMoves?.length ?? 0);
    await page.mouse.move(cursorX, cursorY);
    const received = await page.evaluate((from) =>
      (window as Window & { __goalAPointerMoves?: Array<{ x: number; y: number }> }).__goalAPointerMoves?.slice(from) ?? [], moveCount);
    const actualDelta = received.reduce((sum, move) => ({ x: sum.x + move.x, y: sum.y + move.y }), { x: 0, y: 0 });
    yaw = wrapAngle(yaw - actualDelta.x * 0.0022);
    pitch = Math.max(-1.25, Math.min(1.25, pitch - actualDelta.y * 0.0019));
    await page.waitForTimeout(100);
  };
  const walkTo = async (targetEast: number, targetNorth: number): Promise<void> => {
    let stagnantAttempts = 0;
    let priorDistance = Number.POSITIVE_INFINITY;
    for (let attempt = 0; attempt < 80; attempt++) {
      const current = await position();
      const eastDelta = targetEast - current.east;
      const northDelta = targetNorth - current.north;
      const distance = Math.hypot(eastDelta, northDelta);
      if (distance <= 0.35) return;
      stagnantAttempts = distance >= priorDistance - 0.08 ? stagnantAttempts + 1 : 0;
      priorDistance = distance;
      if (stagnantAttempts >= 8) {
        throw new Error(`route blocked at ${current.east.toFixed(2)}/${current.north.toFixed(2)} toward ${targetEast}/${targetNorth}; ${distance.toFixed(2)}m remains`);
      }
      await turn(-Math.atan2(eastDelta, northDelta));
      await page.keyboard.down('w');
      await page.waitForTimeout(Math.min(2500, Math.max(100, (distance - 0.25) / 4.1 * 850)));
      await page.keyboard.up('w');
      await page.waitForTimeout(100);
    }
    const finalPosition = await position();
    throw new Error(`could not walk to ${targetEast}/${targetNorth}; stopped at ${finalPosition.east}/${finalPosition.north}`);
  };

  const task = goalAInteractionFor(approach.domainId);
  expect(task.id).toBe(approach.taskId);
  const [joinEast, joinNorth] = approach.path[0]!;
  const joinIndex = domain.route.findIndex(({ east, north }) => Math.hypot(east - joinEast, north - joinNorth) < 0.01);
  expect(joinIndex).toBeGreaterThan(0);
  const waypoints = [
    ...domain.route.slice(1, joinIndex + 1).map(({ east, north }) => [east, north] as const),
    ...approach.path.slice(1),
  ];
  const routeWaypointCount = domain.route.slice(1, joinIndex + 1).length;
  console.log(`[Goal-A ${domain.id}] pointer locked, walking from actual spawn ${JSON.stringify(await position())}`);
  // Reach the FIRST canonical route waypoint before turning onto its next leg.
  // The old script cut across the corner from the spawn to a point on leg 2.
  const firstFoot=await position(), [firstEast,firstNorth]=waypoints[0]!;
  const firstSteps=Math.max(1,Math.ceil(Math.hypot(firstEast-firstFoot.east,firstNorth-firstFoot.north)/6));
  for(let i=1;i<=firstSteps;i++)await walkTo(firstFoot.east+(firstEast-firstFoot.east)*i/firstSteps,firstFoot.north+(firstNorth-firstFoot.north)*i/firstSteps);
  console.log(`[Goal-A ${domain.id}] reached first route waypoint ${firstEast}/${firstNorth}`);
  for (let segment = 0; segment + 1 < waypoints.length; segment++) {
    const [east0, north0] = waypoints[segment]!;
    const [east1, north1] = waypoints[segment + 1]!;
    const maxStep = segment < routeWaypointCount - 1 ? 6 : 3;
    const subdivisions = Math.max(1, Math.ceil(Math.hypot(east1 - east0, north1 - north0) / maxStep));
    for (let step = 1; step <= subdivisions; step++) {
      const t = step / subdivisions;
      await walkTo(east0 + (east1 - east0) * t, north0 + (north1 - north0) * t);
    }
    console.log(`[Goal-A ${domain.id}] outbound ${segment+1}/${waypoints.length-1}: ${east1}/${north1}`);
  }

  const current = await position();
  const scene = createGoalARegionScene(domain, 8);
  scene.root.updateMatrixWorld(true);
  const focus = scene.root.getObjectByName(task.focusObject);
  expect(focus).toBeDefined();
  const focusWorld = focus!.localToWorld(new THREE.Vector3(...task.localFocus));
  const support = supportAtRegion(scene, current.east, current.north);
  expect(support).toBeDefined();
  const eye = new THREE.Vector3(current.east, support!.height + 1.65, -current.north);
  const toFocus = focusWorld.clone().sub(eye);
  const targetYaw = -Math.atan2(toFocus.x, -toFocus.z);
  const targetPitch = Math.atan2(toFocus.y, Math.hypot(toFocus.x, toFocus.z));
  scene.dispose();
  await turn(targetYaw, targetPitch);
  await expect(page.locator('#interaction-prompt')).toBeVisible();
  console.log(`[Goal-A ${domain.id}] reached task, focus accepted`);
  if (domain.id === 'alien-signal-relay') {
    await expect(page.locator('#interaction-prompt')).toContainText('AX07');
    await page.keyboard.press('e');
    await expect(page.locator('#interaction-prompt')).toContainText('A / ◀');
    // The console starts at mid-band. Tune and lock the physical controls through
    // normal first-person key input; a wrong lock must reset the three-step loop.
    await page.keyboard.press('e');
    await expect(page.locator('#field-status')).toContainText('相位不匹配');
    for (const key of ['d', 'e', 'a', 'a', 'e', 'd', 'e']) await page.keyboard.press(key);
    await expect(page.locator('#field-status')).toContainText('三段信号已稳定锁定');
    await expect(page.locator('#interaction-prompt')).toContainText('重复练习');
    await page.keyboard.press('r');
    await expect(page.locator('#field-status')).toContainText('待机');
    await page.keyboard.press('e');
    await expect(page.locator('#interaction-prompt')).toContainText('A / ◀');
    await page.keyboard.press('Escape');
    await expect(page.locator('#field-status')).toContainText('已取消');
    if(await page.evaluate(()=>document.pointerLockElement?.id!=='world')){
      await page.keyboard.press('f');
      await expect.poll(()=>page.evaluate(()=>document.pointerLockElement?.id??'')).toBe('world');
    }
  } else if (domain.id === 'alien-red-quarry') {
    await expect(page.locator('#interaction-prompt')).toContainText('E操作设备');
    await page.keyboard.press('e');
    await expect(page.locator('#field-status')).toContainText(task.completedText);
    await expect(page.locator('#interaction-prompt')).toContainText('AX06');
    await page.keyboard.press('e');
    await expect(page.locator('#interaction-prompt')).toContainText('A / ◀');
    await page.keyboard.press('e');
    await expect(page.locator('#field-status')).toContainText('样本清单复位');
    for (const key of ['d', 'e', 'a', 'a', 'e', 'd', 'e']) await page.keyboard.press(key);
    await expect(page.locator('#field-status')).toContainText('三枚岩芯特征已对照');
    await expect(page.locator('#interaction-prompt')).toContainText('重复练习');
    await page.keyboard.press('r');
    await expect(page.locator('#field-status')).toContainText('待机');
    await page.keyboard.press('e');
    await page.keyboard.press('Escape');
    await expect(page.locator('#field-status')).toContainText('练习已取消');
    if(await page.evaluate(()=>document.pointerLockElement?.id!=='world')){
      await page.keyboard.press('f');
      await expect.poll(()=>page.evaluate(()=>document.pointerLockElement?.id??'')).toBe('world');
    }
    // Leave the repair console, walk to the newly-dressed maintenance bay
    // through ordinary first-person input, and record the real visible model.
    await walkTo(380, 382.5);
    const dressedScene = createGoalARegionScene(domain, 8);
    dressedScene.root.updateMatrixWorld(true);
    const workbench = dressedScene.root.getObjectByName('ca03-maintenance-bench-top');
    expect(workbench).toBeDefined();
    const workbenchPoint = workbench!.getWorldPosition(new THREE.Vector3());
    const currentFoot = await position();
    const currentSupport = supportAtRegion(dressedScene, currentFoot.east, currentFoot.north);
    expect(currentSupport).toBeDefined();
    const workbenchEye = new THREE.Vector3(currentFoot.east, currentSupport!.height + 1.65, -currentFoot.north);
    const workbenchTarget = workbenchPoint.clone().sub(workbenchEye);
    const workbenchYaw = -Math.atan2(workbenchTarget.x, -workbenchTarget.z);
    const workbenchPitch = Math.atan2(workbenchTarget.y, Math.hypot(workbenchTarget.x, workbenchTarget.z));
    dressedScene.dispose();
    await turn(workbenchYaw, workbenchPitch);
    const evidencePath = resolve('.evidence/goal-a-ca03/red-quarry-maintenance-bay.jpg');
    await mkdir(resolve('.evidence/goal-a-ca03'), { recursive: true });
    await page.screenshot({ path: evidencePath, type: 'jpeg', quality: 88 });
  } else {
    await expect(page.locator('#interaction-prompt')).toContainText('E操作设备');
    await page.keyboard.press('e');
    await expect(page.locator('#field-status')).toContainText(task.completedText);
  }
  if (domain.id === 'alien-red-landing') {
    // Leave the station through its real south doorway and walk the apron to the return anchor.
    for (const [toEast, toNorth] of [[80, 87.8], [80, 82], [100, 64], [domain.return.east, domain.return.north]] as const) {
      const current = await position();
      const subdivisions = Math.max(1, Math.ceil(Math.hypot(toEast - current.east, toNorth - current.north) / 6));
      const fromEast = current.east, fromNorth = current.north;
      for (let step = 1; step <= subdivisions; step++) {
        const t = step / subdivisions;
        await walkTo(fromEast + (toEast - fromEast) * t, fromNorth + (toNorth - fromNorth) * t);
      }
    }
    const returned = await position();
    expect(Math.hypot(returned.east - domain.return.east, returned.north - domain.return.north)).toBeLessThan(1);
  }
  if (domain.id === 'alien-signal-observatory') {
    const marksScene = createGoalARegionScene(domain, 8);
    marksScene.root.updateMatrixWorld(true);
    const marker = marksScene.root.getObjectByName('ca03-observatory-chart-bearing-1');
    expect(marker).toBeDefined();
    const markerWorld = marker!.getWorldPosition(new THREE.Vector3());
    const markFoot = await position();
    const markSupport = supportAtRegion(marksScene, markFoot.east, markFoot.north);
    expect(markSupport).toBeDefined();
    const markEye = new THREE.Vector3(markFoot.east, markSupport!.height + 1.65, -markFoot.north);
    const markTarget = markerWorld.clone().sub(markEye);
    const markYaw = -Math.atan2(markTarget.x, -markTarget.z);
    const markPitch = Math.atan2(markTarget.y, Math.hypot(markTarget.x, markTarget.z));
    marksScene.dispose();
    await turn(markYaw, markPitch);
    await page.setViewportSize({ width: 1280, height: 720 });
    await mkdir(resolve('.evidence/goal-a-ca03'), { recursive: true });
    await page.screenshot({ path: resolve('.evidence/goal-a-ca03/silent-observatory-service-marks.jpg'), type: 'jpeg', quality: 88 });
    await page.setViewportSize({ width: 8192, height: 900 });
    // Continue the same first-person traversal over the west stair and back off the raised deck.
    const platformRoute = [[240, 220], [263, 220], [360, 352], [380, 352], [360, 352]] as const;
    let from: readonly [number, number] = approach.path.at(-1)!;
    for (const [toEast, toNorth] of platformRoute) {
      const [fromEast, fromNorth] = from;
      const subdivisions = Math.max(1, Math.ceil(Math.hypot(toEast - fromEast, toNorth - fromNorth) / 6));
      for (let step = 1; step <= subdivisions; step++) {
        const t = step / subdivisions;
        await walkTo(fromEast + (toEast - fromEast) * t, fromNorth + (toNorth - fromNorth) * t);
      }
      from = [toEast, toNorth];
    }
  }
  if (domain.id !== 'alien-red-landing') {
    // Retrace the task spur, then follow the already registered route to the
    // return anchor. The observatory has just completed its platform spur above.
    const joinEast = approach.path[0]![0], joinNorth = approach.path[0]![1];
    const joinIndex = domain.route.findIndex(({ east, north }) => Math.hypot(east - joinEast, north - joinNorth) < 0.01);
    expect(joinIndex).toBeGreaterThan(0);
    let returnWaypoints: readonly (readonly [number, number])[];
    if (domain.id === 'alien-signal-observatory') {
      let platformJoinIndex = -1;
      domain.route.forEach(({ east, north }, index) => {
        if (Math.hypot(east - 360, north - 352) < 0.01) platformJoinIndex = index;
      });
      expect(platformJoinIndex).toBeGreaterThan(joinIndex);
      returnWaypoints = domain.route.slice(platformJoinIndex + 1).map(({ east, north }) => [east, north] as const);
    } else {
      returnWaypoints = [
        ...approach.path.slice(0, -1).reverse().map(([east, north]) => [east, north] as const),
        ...domain.route.slice(joinIndex + 1).map(({ east, north }) => [east, north] as const),
      ];
    }
    console.log(`[Goal-A ${domain.id}] starting return route`);
    for (const [targetEast, targetNorth] of returnWaypoints) {
      const from = await position();
      const subdivisions = Math.max(1, Math.ceil(Math.hypot(targetEast - from.east, targetNorth - from.north) / 12));
      for (let step = 1; step <= subdivisions; step++) {
        const t = step / subdivisions;
        await walkTo(from.east + (targetEast - from.east) * t, from.north + (targetNorth - from.north) * t);
      }
      console.log(`[Goal-A ${domain.id}] return waypoint ${targetEast}/${targetNorth}`);
    }
    const returned = await position();
    expect(Math.hypot(returned.east - domain.return.east, returned.north - domain.return.north)).toBeLessThan(1);
  }
  await page.keyboard.press('e');
  await expect(page.locator('#return-status')).toContainText('候选回门已受理');
  expect(pageErrors).toEqual([]);
});
