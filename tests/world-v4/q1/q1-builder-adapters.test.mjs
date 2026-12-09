import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { tsImport } from 'tsx/esm/api';

const {buildBuilderAdapters}=await tsImport('../../../tools/asset-pipeline/export-legacy/q1/q1-builder-adapters.mjs',import.meta.url);
const candidate=JSON.parse(readFileSync(new URL('../../../assets-source/world-v4/legacy/q1/q1-builder-adapters.json',import.meta.url)));

test('all frozen builder exports resolve to pinned native sources and actual callers',()=>{
  assert.deepEqual(buildBuilderAdapters(),candidate);
  assert.equal(candidate.builders.length,15);
  assert.equal(candidate.builders.filter(row=>row.source.path.endsWith('town-c-r30-lift-presentation.ts')).length,2);
  assert.equal(candidate.builders.filter(row=>row.callerScope==='isolated-test').length,2);
  for (const row of candidate.builders) {
    assert.equal(row.mountAllowed,false);
    for(const capture of row.captures) assert(candidate.captures[capture]);
  }
});

test('subtree selectors choose the original parent chain and skip flattened duplicate captures',()=>{
  const {dish, registeredLift, tavern}=candidate.captures;
  assert.equal(dish.path,tavern.path);
  assert.deepEqual(dish.selections[0].slice(0,-1),tavern.selections[0]);
  assert.deepEqual(dish.selections[0].at(-1).translation,[-3.666666666666667,1.96875,-5.42]);
  assert.deepEqual(registeredLift.selections[1].slice(0,-1),registeredLift.selections[0]);
  assert.equal(registeredLift.selections[1].at(-1).name,'r30-moving-wood-iron-cage');
  assert.equal(tavern.selections[1].at(-1).name,'未写酒馆 · 远处外壳');
});

test('native state and geometry probes preserve the existing rack, visitor and vault boundary',()=>{
  const {starport,vault}=candidate.isolatedNativeProbes;
  assert.deepEqual(starport.anchor,{east:324,north:657,height:347});
  assert.equal(starport.blockedAtRack,true);
  assert.equal(starport.canApproachIgnition,true);
  assert.deepEqual(Object.keys(starport.targets).sort(),['booster','ignition','navigation-core','snow-wing']);
  assert.equal(starport.crowd.length,12);
  assert.equal(starport.route.length,8);
  assert.deepEqual(vault.closed,{visible:false,floorAtSocket:null,blocksAtSocket:true});
  assert.deepEqual(vault.open,{visible:true,floorAtSocket:-2.4,blocksAtSocket:false});
});
