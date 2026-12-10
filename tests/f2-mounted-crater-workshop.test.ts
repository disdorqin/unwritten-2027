import {test} from 'node:test';import assert from 'node:assert/strict';
import {mountCraterWorkshop} from '../src/presence/mounted-crater-workshop.js';
import {createCraterWorkshopView} from '../src/presence/crater-workshop-view.js';
import {createWorkshopAim} from '../src/shared/crater-workshop-aim.js';
import {applyCraterMachine,applyCraterStock,readCraterMachines,readCraterStock,type CraterStock} from '../src/presence/crater-workshop-stock.js';
test('only accepted view can operate the current station, then a replay, moved view and unmount refuse',()=>{
 const foot={east:0,north:1.55,height:10},id='a'.repeat(32);let now=100,ready=true;
 const frame={foot,domain:'west',grounded:true,yaw:Math.PI,sequence:9,at:100,eyeHeight:1.6};
 const v=createCraterWorkshopView(()=>now,()=>frame),aim=createWorkshopAim([{id:'turnout',foot,center:{...foot,north:0},target:{east:0,north:0,height:11},yaw:Math.PI}]);
 const d:{players:{};craterStock?:CraterStock}={players:{}};
 const port=mountCraterWorkshop({owner:id,session:'test-socket',aim,view:v,now:()=>now,day:()=>2,mounted:()=>ready,store:{
  craterStock:id=>readCraterStock(d,id),craterMachines:(day,at)=>readCraterMachines(d,day,at),
  transactCraterMachine:(id,r,day,at,i,g)=>g()&&applyCraterMachine(d,id,r,day,at,i),
  transactCraterStock:(id,r,i,g)=>g()&&applyCraterStock(d,id,r,i)}});
 assert.equal(port.read(),undefined);assert.ok(v.record(9,Math.PI,Math.atan2(-.6,1.55)));
 const first=port.read()!;assert.equal(first.workshop.track.thrown,false);assert.ok(port.activate(first.revision));
 assert.equal(port.read()?.workshop.track.thrown,true);assert.equal(port.activate(first.revision),false);
 frame.sequence++;assert.equal(port.read(),undefined);assert.ok(v.record(10,Math.PI,1));assert.equal(port.activate(port.read()!.revision),false);
 now=2000;assert.equal(port.read(),undefined);ready=false;assert.equal(port.activate(first.revision),false);
});
