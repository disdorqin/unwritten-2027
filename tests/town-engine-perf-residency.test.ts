import test from 'node:test';
import assert from 'node:assert/strict';
import {planResidency,drawableTier,type PerfTier} from '../tools/voxel-tavern/town-blockout/engine-perf/residency';
import {planChunk} from '../tools/voxel-tavern/town-blockout/engine-perf/core/planner';
const chunk={id:'sample',revision:'r1',west:0,east:64,south:0,north:64,staticGeometry:true};
test('residency is distance-based and unaffected by facing',()=>{
 const foot={east:64,north:32};
 for(let yaw=0;yaw<360;yaw++)assert.equal(planResidency(chunk,{...foot,...({yaw} as object)}).tier,'near');
 assert.equal(planResidency(chunk,{east:180,north:32}).tier,'near');
 assert.equal(planResidency(chunk,{east:180,north:32}).simulate,false);
});
test('demotion uses hysteresis, promotion is immediate',()=>{
 assert.equal(planResidency(chunk,{east:205,north:32},'near').tier,'near');
 assert.equal(planResidency(chunk,{east:225,north:32},'near').tier,'middle');
 assert.equal(planResidency(chunk,{east:180,north:32},'far').tier,'near');
});
test('3D residency distinguishes vertically separated scopes and keeps legacy 2D fallback',()=>{
 const stacked={...chunk,bottomH:20,topH:24};
 assert.equal(planResidency(stacked,{east:32,north:32,height:22}).tier,'near');
 assert.equal(planResidency(stacked,{east:32,north:32,height:1000}).tier,'far');
 assert.equal(planResidency(stacked,{east:32,north:32}).tier,'near');
});
test('frame, room and layer mismatches are hard residency gates without hysteresis leakage',()=>{
 const scoped={...chunk,frameId:'building-a',roomId:'upper-room',layerId:'L2'};
 assert.equal(planResidency(scoped,{east:32,north:32,height:12,frameId:'building-a',roomId:'upper-room',layerId:'L2'}).tier,'near');
 for(const foot of [
  {east:32,north:32},
  {east:32,north:32,frameId:'other'},
  {east:32,north:32,roomId:'lobby'},
  {east:32,north:32,layerId:'L1'},
 ]) assert.equal(planResidency(scoped,foot,'near').tier,'unloaded');
 assert.equal(planChunk({...scoped,owner:'test',coverageRequired:true},
  {east:32,north:32,roomId:'lobby'}).tier,'unloaded','coverage fallback must not override a scope gate');
});
test('missing replacement retains ready coverage',()=>{
 assert.equal(drawableTier('far','near',new Set<PerfTier>(['far'])),'far');
 assert.equal(drawableTier('far','near',new Set<PerfTier>(['far','near'])),'near');
});
