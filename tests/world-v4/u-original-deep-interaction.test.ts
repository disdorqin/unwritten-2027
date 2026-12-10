import assert from 'node:assert/strict';
import test from 'node:test';
import {originalDeepInteraction,originalForgeSockets,originalNavigationSocket} from '../../src/client/engine/world/original-deep-interaction';
import {createWarriorForgeHall,warriorForgeHallSite} from '../../tools/voxel-tavern/town-blockout/underground-warrior-forge-hall';
import {r30NavigationCoreSocket} from '../../tools/voxel-tavern/town-blockout/town-c-r30-vault-interior';
import {r30DeepFrames,r30LayerWorld} from '../../tools/voxel-tavern/town-blockout/town-c-r30-deep-layer-contract';
import {guardianTargets} from '../../src/shared/vault-guardian-protocol';
import {forgeOperations} from '../../src/shared/underground-gameplay-protocol';
import type {DeepGameplayView} from '../../src/client/engine/network/underground-deep-gameplay';
const city='underground/warrior-city',palace='underground/palace';
const near=(a:any,b:any)=>assert(Math.hypot(a.east-b.east,a.north-b.north,a.height-b.height)<1e-8);
const pose=(foot:any,aim:any)=>({...foot,yaw:Math.atan2(aim.east-foot.east,aim.north-foot.north),grounded:true});
const opts={mounted:()=>true,certified:()=>true,cameraDirection:{east:0,north:1,height:0},requestId:()=>'stock-001'};
test('original forge and navigation socket coordinates exactly equal mounted native builders',()=>{
 const hall=createWarriorForgeHall({...warriorForgeHallSite,height:0});
 try{for(const op of forgeOperations){const socket=hall.sockets[op],s=originalForgeSockets[op];near(s.foot,r30LayerWorld(r30DeepFrames.minus165,socket.foot));near(s.aim,r30LayerWorld(r30DeepFrames.minus165,socket.aim));}
 near(originalNavigationSocket.foot,r30LayerWorld(r30DeepFrames.minus190,r30NavigationCoreSocket.foot));near(originalNavigationSocket.aim,r30LayerWorld(r30DeepFrames.minus190,r30NavigationCoreSocket.aim));
 }finally{hall.dispose()}
});
test('forge progression needs live state, mounted source, certified foot, orientation, and exact original socket',()=>{
 const base={phase:'materials',core:'installed',revision:4,ownBatch:false,boosterOwned:false,acceptsHeatingStoke:false} as const;
 const s=originalForgeSockets.place,p=pose(s.foot,s.aim),view:DeepGameplayView={forge:base,heldPickaxe:true};
 const o={...opts,domain:city,pose:p,view};
 assert.equal(originalDeepInteraction(o)?.intent.operation,'place');
 assert.equal(originalDeepInteraction({...o,mounted:()=>false}),undefined);
 assert.equal(originalDeepInteraction({...o,certified:()=>false}),undefined);
 assert.equal(originalDeepInteraction({...o,pose:{...p,yaw:p.yaw+Math.PI}}),undefined);
 assert.equal(originalDeepInteraction({...o,pose:{...p,height:p.height+1}}),undefined);
 assert.equal(originalDeepInteraction({...o,domain:palace}),undefined);
 assert.equal(originalDeepInteraction({...o,view:{...view,forge:{...base,stock:{carried:2,stored:0,publicStock:0}}}})?.intent.operation,'store');
 for(const [operation,forge] of [['install-core',{...base,core:'formed'}],['stoke',{...base,phase:'ready',ownBatch:true}],['collect',{...base,phase:'outlet',ownBatch:true}],['fuel',{...base,boosterOwned:true}]] as const){
  const s=originalForgeSockets[operation];assert.equal(originalDeepInteraction({...o,pose:pose(s.foot,s.aim),view:{heldPickaxe:true,forge}})?.intent.operation,operation);
 }
});
test('navigation and guardian interactions cannot skip authoritative stage or visual readiness',()=>{
 const s=originalNavigationSocket,o={...opts,domain:palace,pose:pose(s.foot,s.aim),view:{heldPickaxe:true,vault:{open:true,navigationClaimed:false}}};
 assert.equal(originalDeepInteraction(o)?.intent.operation,'claim-navigation-core');
 assert.equal(originalDeepInteraction({...o,view:{...o.view,vault:{open:false,navigationClaimed:false}}}),undefined);
 const target=r30LayerWorld(r30DeepFrames.minus190,guardianTargets[0]),foot=r30LayerWorld(r30DeepFrames.minus190,{east:-1.05,north:120,height:-2.4});
 const de=target.east-foot.east,dn=target.north-foot.north,dh=target.height-foot.height-1.65,r=Math.hypot(de,dn,dh),direction={east:de/r,north:dn/r,height:dh/r};
 const fight={...opts,domain:palace,pose:pose(foot,target),cameraDirection:direction,view:{heldPickaxe:true,guardian:{pose:'fighting',stage:1,stageRemaining:30,stageHealth:30,handCue:false,coreWindow:'stone',vaultDoorOpen:false,coreChamberDoorOpen:false}} as DeepGameplayView};
 assert.equal(originalDeepInteraction(fight)?.intent.operation,'strike');
 assert.equal(originalDeepInteraction({...fight,mounted:()=>false}),undefined);
 assert.equal(originalDeepInteraction({...fight,view:{...fight.view,heldPickaxe:false}}),undefined);
});
