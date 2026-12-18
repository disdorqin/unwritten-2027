import test from 'node:test';
import assert from 'node:assert/strict';
import {surveyOriginalMineRoutes} from './original-mine-route-survey';
import {originalSnakeSpawns} from '../../src/client/engine/world/original-r30-snake';
import {minerSpawns,snowGroupSpawns,snowSites} from '../../src/shared/original-mine-encounter-pins';

test('first mine closed-gate floor physically connects all encounter and snow sites',async t=>{
 const sites={...originalSnakeSpawns,...minerSpawns,...snowGroupSpawns,...snowSites};
 assert.equal(Object.keys(sites).length,34);
 const targets=Object.fromEntries(Object.entries(sites).map(([id,[east,north]])=>[id,{east,north,height:-91}]));
 const result=await surveyOriginalMineRoutes(targets);
 t.after(result.release);
 for(const site of Object.keys(targets)){
  const path=result.rows.find(r=>r.name===site);
  assert.ok(path&&path.closestMetres<.2&&path.chain.length>1,site+' must be reachable from the original first bed');
 }
});
