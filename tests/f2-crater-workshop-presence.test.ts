import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createWorkshopAim} from '../src/shared/crater-workshop-aim.js';
import {createCraterWorkshopPresence} from '../src/presence/crater-workshop-presence.js';
import {createUndergroundInventoryStore} from '../src/presence/underground-inventory-store.js';

test('crater Presence receipt binds accepted eye and persisted stock, replay cannot operate twice',()=>{
 const dir=mkdtempSync(join(tmpdir(),'f7-crater-receipts-')),owner='a'.repeat(32);
 try{
  let store=createUndergroundInventoryStore(dir),now=100,rev=2,mounted=true;
  const foot={east:0,north:1.55,height:10},anchor={sequence:9,domain:'west',grounded:true,at:100,eyeHeight:1.6,yaw:Math.PI,foot};
  const aim=createWorkshopAim([{id:'turnout',foot,center:{...foot,north:0},target:{east:0,north:0,height:11},yaw:Math.PI}]);
  const frames:any[]=[];
  const p=createCraterWorkshopPresence({owner,session:'peer-1',aim,store,now:()=>now,day:()=>0,mounted:()=>mounted,accepted:()=>anchor,domainRevision:()=>rev,send:x=>frames.push(x)});
  const view=(requestId:string,extra:Record<string,unknown>={})=>p.event({type:'event',kind:'crater-workshop-view',requestId,domainRevision:rev,sequence:anchor.sequence,heading:Math.PI,pitch:Math.atan2(-.6,1.55),...extra});
  const act=(requestId:string,revision:string,extra:Record<string,unknown>={})=>p.event({type:'event',kind:'crater-workshop-action',requestId,domainRevision:rev,revision,...extra});
  assert.equal(view('forged',{east:0}),false);assert.equal(view('wrong-yaw',{heading:0}),false);
  assert(view('first'));const prepared=frames.at(-1);assert.equal(prepared.station,'turnout');
  assert(act('first',prepared.revision));const receipt=frames.find(f=>f.type==='crater-workshop-receipt'&&f.requestId==='first');
  assert(receipt.accepted);assert.notEqual(receipt.beforeRevision,receipt.revision);
  assert.equal(store.craterMachines(0,now)?.thrown,true);
  assert(act('first',prepared.revision));assert.deepEqual(frames.at(-1),receipt);assert.equal(store.craterStock(owner)?.revision,1);
  assert(view('stale'));const stale=frames.at(-1);anchor.sequence++;assert.equal(act('stale',stale.revision),false);
  assert(view('empty-bag'));const empty=frames.at(-1);
  assert.equal(p.event({type:'event',kind:'crater-workshop-carry',requestId:'empty-bag',domainRevision:rev,revision:empty.revision,operation:'equip-existing-core',mineral:'stardust'}),false);
  assert.equal(store.craterStock(owner)?.held,null);assert.equal(store.craterStock(owner)?.revision,1);
  assert(view('moved'));const moved=frames.at(-1);rev++;assert.equal(act('moved',moved.revision),false);
  assert(view('unmounted'));const missing=frames.at(-1);mounted=false;assert.equal(act('unmounted',missing.revision),false);
  store=createUndergroundInventoryStore(dir);assert.equal(store.craterMachines(0,now)?.thrown,true);assert.equal(store.craterStock(owner)?.revision,1);
 }finally{rmSync(dir,{recursive:true,force:true});}
});
