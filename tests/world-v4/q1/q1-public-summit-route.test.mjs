import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const root=fileURLToPath(new URL('../../../',import.meta.url));
const route=JSON.parse(readFileSync(new URL('../../../assets-source/world-v4/legacy/q1/q1-public-summit-route.json',import.meta.url),'utf8'));
test('public summit route pins the actual four-sector source and certified hiking path',()=>{
  for(const [path,blob] of Object.entries(route.sources))assert.equal(execFileSync('git',['hash-object',path],{cwd:root,encoding:'utf8'}).trim(),blob);
  assert(route.ready&&route.hiking.ready);
  assert.deepEqual(route.installed,['A','B','C2']);
  assert.deepEqual(route.sectorSamples,[238,220,240,160]);
  assert.deepEqual(route.duplicates,[]);
  assert(route.hiking.metres>1100&&route.hiking.maxGrade<=.70);
  assert.equal(route.hiking.waypoints.length,34);
  assert.equal(route.hiking.samples,4491);
});
test('local gate round trip preserves foot and leaves the cable authority unresolved',()=>{
  assert.equal(route.mountAllowed,false);
  assert.deepEqual(route.localTransitions.before,route.localTransitions.returned);
  assert.deepEqual(route.localTransitions.entered,{active:true,owner:'summit',height:347});
  assert.deepEqual(route.gate,{east:300,north:669,height:347});
  assert.equal(route.cable.boardable,false);
  assert.equal(route.cable.certified,false);
  assert.equal(route.southRoad.connected,false);
});
