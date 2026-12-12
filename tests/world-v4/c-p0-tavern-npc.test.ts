import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

// C-A: the two tavern roles are restored as a pure-visual 4.0 V that reuses the
// exact authored parts/palette/costume/stroll. This does NOT claim a natural
// walk-in (stair fix is the main control's job) nor any dialogue/Presence.
// Static intake only: pin the data chain and the single-owner/pure-V contract.
const npcSrc = readFileSync('tools/voxel-tavern/town-blockout/town-npc.ts', 'utf8');
const waiterSrc = readFileSync('tools/voxel-tavern/town-blockout/tavern-waiter.ts', 'utf8');
const personSrc = readFileSync('tools/voxel-tavern/town-blockout/town-voxel-person.ts', 'utf8');
const moduleSrc = readFileSync('src/client/engine/world/original-town-npc.ts', 'utf8');
const hostSrc = readFileSync('src/client/engine/vertical-slice-main.ts', 'utf8');
const patch = readFileSync('tools/c-handoff/c-original-tavern-npc-host.patch', 'utf8');

test('reuses the exact 22 authored common voxel-person parts', () => {
  assert.match(personSrc, /export const voxelPersonParts: readonly VoxelPersonPart\[\] = \[/);
  assert.match(moduleSrc, /voxelPersonParts as commonParts/);
  assert.match(moduleSrc, /const kit: readonly Part\[\] = \[\.\.\.commonParts, \.\.\.role\.costume\]/);
  // The module must import the original source, not redefine a substitute kit.
  assert.match(moduleSrc, /from '\.\.\/\.\.\/\.\.\/\.\.\/tools\/voxel-tavern\/town-blockout\/town-voxel-person'/);
});

test('two role rows copied verbatim from 3.6 source (palette, home, floor, costume)', () => {
  const bossPalette = ['#e3ad7b', '#5a3431', '#913b38', '#e0c6a4', '#503c42', '#db7943', '#f1c774', '#8e5837'];
  const waiterPalette = ['#eeb587', '#39282b', '#426d62', '#ead3a4', '#614b3b', '#bd5944', '#f5d68b', '#75462f'];
  for (const hex of [...bossPalette, ...waiterPalette]) {
    assert.ok(npcSrc.includes("'" + hex + "'"), 'palette row lives in authored source: ' + hex);
    assert.ok(moduleSrc.includes("'" + hex + "'"), 'palette row present in C module: ' + hex);
  }
  assert.match(npcSrc, /name: '罗大江', job: '酒馆老板', home: \[157\.75, 230\.46\], stroll: \[157\.8, 230\.5\], indoorFloor: 16\.9/);
  assert.match(waiterSrc, /tavernWaiterHome = \[159\.35, 231\.10\]/);
  assert.match(waiterSrc, /tavernWaiterFloor = 16\.9/);
  assert.match(moduleSrc, /home: \[157\.75, 230\.46\], stroll: \[157\.8, 230\.5\], floor: 16\.9/);
  assert.match(moduleSrc, /home: \[159\.35, 231\.10\], stroll: \[159\.65, 231\.10\], floor: 16\.9/);
  // Costume overlay for the innkeeper (tankard handle rows) and waiter (tray rows).
  for (const row of ['[[-.555, .781, .282], [.049, .145, .066], 5]', '[[.34, .98, .29], [.47, .073, .31], 7]']) {
    assert.ok(npcSrc.includes(row), 'costume in source: ' + row);
    assert.ok(moduleSrc.includes(row), 'costume in C module: ' + row);
  }
});

test('authored yaw + coordinate convention (x=east, y=height, z=-north), feet at floor', () => {
  assert.match(moduleSrc, /atan2\(role\.stroll\[0\] - role\.home\[0\], role\.home\[1\] - role\.stroll\[1\]\)/, 'yaw matches town-npc.ts facing');
  assert.match(moduleSrc, /homeE \+ x \* c \+ z \* s/, 'east from authored yaw');
  assert.match(moduleSrc, /-homeN - x \* s \+ z \* c/, 'z = -north with authored yaw');
  assert.match(moduleSrc, /role\.floor \+ y/, 'feet anchored to authored indoorFloor');
  assert.match(moduleSrc, /24 vertices per box/, 'native cube faces kept');
  assert.match(moduleSrc, /Math\.pow\(\(x \+ \.055\) \/ 1\.055, 2\.4\)/, 'sRGB->linear RGB like light-trail');
});

test('single visual owner, pure V (no support/obstacle registration)', () => {
  assert.ok(!/registerSurface|obstacleOnly|SupportSurfaceProvider|blocksBody/.test(moduleSrc), 'no S owner');
  assert.match(moduleSrc, /new Entity\('original-town-npc'\)/, 'one owner entity');
  assert.match(moduleSrc, /export function createOriginalTavernNpc/, 'single create factory');
  assert.match(moduleSrc, /entity\.addComponent\('render'/, 'roles contribute render mesh instances');
  assert.match(moduleSrc, /setVisible\(visible: boolean\)/, 'domain-gated visibility, not a walk-in');
  assert.match(moduleSrc, /destroy\(\)/, 'disposes root/meshes/material');
});

test('shared host has NO direct NPC wiring: patch is the handoff, not a merged change', () => {
  assert.ok(!/createOriginalTavernNpc|original-town-npc/.test(hostSrc), 'gap stays UNVERIFIED until main control merges patch');
  assert.match(patch, /^diff --git a\/src\/client\/engine\/vertical-slice-main\.ts/m);
  assert.match(patch, /import \{createOriginalTavernNpc\} from '\.\/world\/original-town-npc'/);
  assert.match(patch, /const originalTavernNpc=createOriginalTavernNpc\(host\.app\)/);
  assert.match(patch, /originalTavernNpc\.setVisible\(/);
  assert.match(patch, /host\.deferCleanup\(originalTavernNpc\.destroy\)/);
});
