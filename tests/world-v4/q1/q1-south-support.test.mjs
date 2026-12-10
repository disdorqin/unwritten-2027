import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { register, tsImport } from 'tsx/esm/api';
import { patchSouthSupport, sourcePath, buildSouthSupportPatch, readReviewedSouthSupportDonor } from '../../../tools/asset-pipeline/export-legacy/q1/q1-south-support-patch.mjs';

const root = new URL('../../../', import.meta.url);
const sourceURL = new URL(sourcePath, root);
const productionSource = readFileSync(sourceURL, 'utf8').replaceAll('\r\n', '\n');
const source = readReviewedSouthSupportDonor(productionSource);
async function originalHostWithPatch(apply = true) {
  const patched = apply ? productionSource : source;
  if(apply)assert.equal(patched,patchSouthSupport(source).source,'production must consume reviewed Q1 patch');
  const rewritten = patched.replace(/from '(\.\/[^']+)'/g, (_all, path) => 'from ' + JSON.stringify(new URL(path + '.ts', sourceURL).href))
    .replace("from 'three'", 'from ' + JSON.stringify(import.meta.resolve('three')));
  const js = ts.transpileModule(rewritten, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
  return import('data:text/javascript;base64,' + Buffer.from(js).toString('base64'));
}

test('C minimal patch selects actual southern tread and cut, never resurrects excavated terrain', async () => {
  // The patched original module is loaded from an in-memory data URL. Its
  // native relative TS dependency tree needs the same resolver during this
  // test; do not require callers to alter the repository-wide test command.
  const unregister = register();
  try {
  const { createTownD2R30ProductionHost } = await originalHostWithPatch();
  const { createA32SouthSectorInstaller } = await tsImport('../../../tools/voxel-tavern/town-blockout/town-a32-south-installer.ts', import.meta.url);
  const { surveyA32SouthRoadJoint } = await tsImport('../../../tools/voxel-tavern/town-blockout/town-a32-south-road.ts', import.meta.url);
  const originalModule = await originalHostWithPatch(false);
  const original = originalModule.createTownD2R30ProductionHost({ deferDetails: true });
  let ghostFloors = 0;
  try {
    const survey = surveyA32SouthRoadJoint(original.trail, original.surfaceAt);
    original.install('A', createA32SouthSectorInstaller());
    for (const p of survey.grade.profile) {
      const support = original.supportAt(p.east, p.north), raw = original.port.collision.surfaceAt(p.east, p.north);
      if (raw > support + .06 && raw < support + .45) {
        assert.ok(Math.abs(original.supportNearFeet(p.east, p.north, raw) - raw) < 1e-7, 'original host reproduces phantom raster support');
        ghostFloors++;
      }
    }
    assert.ok(ghostFloors > 0);
  } finally { original.dispose(); }
  const host = createTownD2R30ProductionHost({ deferDetails: true });
  let excavated = 0, samples = 0;
  try {
    const survey = surveyA32SouthRoadJoint(host.trail, host.surfaceAt);
    host.install('A', createA32SouthSectorInstaller());
    for (const p of survey.grade.profile) {
      const support = host.supportAt(p.east, p.north), ground = host.surfaceAt(p.east, p.north);
      assert.notEqual(support, undefined); assert.notEqual(ground, undefined);
      assert.equal(host.blocked(p.east, p.north, support, .27, 1.8), false);
      assert.ok(Math.abs(host.supportNearFeet(p.east, p.north, support) - support) < 1e-7, 'native road deck remains a near-foot candidate');
      const originalGround = host.port.collision.surfaceAt(p.east, p.north);
      if (originalGround > support + .06 && originalGround < support + .45) {
        excavated++;
        assert.ok(Math.abs(host.supportNearFeet(p.east, p.north, originalGround) - support) < 1e-7, 'removed raster cannot become a ghost floor');
      }
      samples++;
    }
    assert.equal(excavated, ghostFloors, 'patched and original hosts exercise the same exact cut samples');
    console.log(JSON.stringify({ samples, excavated, reproducedOriginalGhostFloors: ghostFloors }));
    assert.equal(host.group.getObjectByName('night-a-south-sector').userData.a32Road.connected, false, 'support fix cannot grant a cross-domain road permit');
    host.uninstall('A');
    assert.equal(host.supportNearFeet(0, 0, host.surfaceAt(0, 0)), host.surfaceAt(0, 0));
  } finally { host.dispose(); }
  assert.equal(readFileSync(sourceURL, 'utf8').replaceAll('\r\n', '\n'), productionSource, 'shared source remains untouched during test');
  assert.equal(readFileSync(new URL('../../../tools/asset-pipeline/export-legacy/q1/q1-south-support.patch', import.meta.url), 'utf8').replaceAll('\r\n', '\n'), buildSouthSupportPatch());
  } finally { await unregister(); }
});
