import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readX01PrelaunchFrame} from '../../src/shared/world-v4/space/x01-prelaunch-wire';
import {createSpaceMissionBridge} from '../../src/client/engine/network/space-mission-bridge';

test('X01 prelaunch presentation cannot arm combat or spoof a skipped physical datum',()=>{
 let now=1;const b=createSpaceMissionBridge(()=>now);b.join('weiyang-hub',4,true,false);
 const base={phase:'berth-prelaunch',domainId:'weiyang-hub',domainRevision:4,missionId:'x01-test',shipId:'x01-expedition-01',generation:7,departureEventId:'id-7',tick:0,heightDelta:0,foldFraction:1};
 assert.ok(readX01PrelaunchFrame(base,'weiyang-hub',4));
 assert.equal(readX01PrelaunchFrame({...base,tick:1740,heightDelta:50000},'weiyang-hub',4),undefined);
 assert.equal(b.receive({version:1,state:base}),true);
 assert.equal(b.locked(),true);assert.equal(b.view(),undefined);
 assert.equal(b.send({move:{x:0,y:0,z:0},turn:{x:0,y:0,z:0},fire:true},()=>true,true),false);
 assert.equal(b.receive({version:2,state:{...base,tick:1740,heightDelta:434}}),true);
 assert.equal(b.prelaunchView()?.tick,1740);
 assert.equal(b.receive({version:3,state:{...base,generation:8}}),false);
 assert.equal(b.receive({version:3,state:base}),false,'cannot move backwards');
 assert.equal(b.receive({version:3,state:{...base,tick:1800,heightDelta:434,foldFraction:0}}),true);
 now=2000;assert.equal(b.prelaunchView(),undefined);assert.equal(b.locked(),true,'stale projection never unlocks movement');
});
