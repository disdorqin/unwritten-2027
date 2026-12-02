import test from 'node:test';
import assert from 'node:assert/strict';
import {createTownUndergroundRuntimeClient} from '../tools/voxel-tavern/town-blockout/town-underground-runtime-client';
import type {AcceptedWorldDomainFoot} from '../tools/voxel-tavern/town-blockout/world-domain-foot-client';
import {Group,Raycaster,Vector3} from 'three';
import {mountWestCraterRoad} from '../tools/voxel-tavern/town-blockout/town-za22-crater-road';
import {mountUndergroundDomainHost} from '../tools/voxel-tavern/town-blockout/underground-domain-host';
test('formal underground consumer uses only fresh matching accepted domain receipts',()=>{
 let now=1000,foot:AcceptedWorldDomainFoot|undefined={domainId:'underground/mine',revision:3,version:1,east:-119,north:189,height:-91.2,yaw:0};
 const sent:string[]=[];
 const c=createTownUndergroundRuntimeClient({readFoot:()=>foot,now:()=>now,send:message=>{sent.push(message);return true}});
 const intent={action:'mining',operation:'strike',targetId:'ore1'} as const;
 const state={domainId:'underground/mine',domainRevision:3,version:1,playerId:'server-player',held:'pickaxe',mining:{targets:[],cores:[]}};
 assert.equal(c.send(intent),false);
 assert.equal(c.receive({...state,domainRevision:2}),false);
 assert.equal(c.receive({...state,mining:{targets:[null],cores:[]}}),false);
 assert.equal(c.receive(state),true);
 assert.equal(c.receive(state),false);
 assert.equal(c.bridges(()=>true).oreBridge.interaction?.readHeld(),'pickaxe');
 assert.equal(c.send(intent),true);
 assert.deepEqual(JSON.parse(sent[0]!),{type:'event',kind:'underground-action',domainRevision:3,sequence:1,intent});
 now+=5001;assert.equal(c.read(),undefined);assert.equal(c.send(intent),false);
 assert.equal(c.receive({...state,version:2}),true);
 foot={...foot!,domainId:'underground/mine-2',revision:4};
 assert.equal(c.read(),undefined);
 assert.equal(c.receive({...state,version:3}),false);
 assert.equal(c.receive({...state,domainId:foot.domainId,domainRevision:4}),true);
 c.clear();assert.equal(c.read(),undefined);foot=undefined;
 assert.equal(c.receive(state),false);
 assert.equal(sent.length,1);
});
test('original well consumes only a private west receipt and locks the accepted ring foot during first fall',()=>{
 let now=1000;
 let foot:AcceptedWorldDomainFoot={domainId:'west',revision:5,version:1,east:-117.8166667,north:185,height:-24.2227,yaw:0};
 const sent:string[]=[];
 const c=createTownUndergroundRuntimeClient({readFoot:()=>foot,now:()=>now,send:msg=>{sent.push(msg);return true}});
 const base={domainId:'west',domainRevision:5,version:1,playerId:'guest',held:null};
 const state={...base,firstShaft:{coverOpen:false,firstFallPending:false,revision:2}};
 const crank={action:'first-shaft',operation:'crank',expectedRevision:2} as const;
 assert.equal(c.receive(base),false);
 assert.equal(c.receive({...state,held:'pickaxe'}),false);
 assert.equal(c.receive(state),true);
 assert.equal(c.send(crank),true);
 assert.equal(c.send({...crank,expectedRevision:1}),false);
 assert.equal(c.send({action:'first-shaft',operation:'depart',expectedRevision:2}),false);
 assert.equal(c.send({action:'mining',operation:'strike',targetId:'fake'}),false);
 const opened={...state,version:2,firstShaft:{coverOpen:true,firstFallPending:true,revision:3}};
 assert.equal(c.receive(opened),true);
 assert.equal(c.send({action:'first-shaft',operation:'depart',expectedRevision:3}),true);
 const receipt={id:12,riderId:'guest',departedAt:1000,travelMs:25000,fromDomain:'west',toDomain:'underground/mine'};
 assert.equal(c.receive({...opened,version:3,firstShaft:{...opened.firstShaft,receipt:{...receipt,riderId:'intruder'}}}),false);
 const riding={...opened,version:3,firstShaft:{...opened.firstShaft,receipt}};
 assert.equal(c.receive(riding),true);
 assert.equal(c.transportPending(),true);
 assert.equal(c.send({action:'first-shaft',operation:'depart',expectedRevision:3}),false);
 now+=6000;assert.equal(c.read(),undefined);assert.equal(c.transportPending(),true);
 foot={...foot,domainId:'underground/mine',revision:6,east:-119,north:189,height:-90};
 assert.equal(c.transportPending(),false);assert.equal(c.receive(riding),false);
 assert.equal(c.receive({...base,domainId:foot.domainId,domainRevision:6}),true);
 assert.equal(sent.length,2);
});
test('temporary stale transport receipt locks the source body until a new authoritative state or revision',()=>{
 let now=1000,foot:AcceptedWorldDomainFoot={domainId:'underground/mine',revision:7,version:1,east:0,north:0,height:-91,yaw:0};
 const c=createTownUndergroundRuntimeClient({readFoot:()=>foot,now:()=>now,send:()=>true});
 const lift={id:9,linkId:'mine1-mine2-lift',riderId:'player',fromDomain:'underground/mine',toDomain:'underground/mine-2',departedAt:1000,travelMs:25000};
 const state={domainId:foot.domainId,domainRevision:7,version:1,playerId:'player',held:null,automaticCollapsePosture:true,lift:{lowerOpeningCertified:true,receipt:lift}};
 assert.equal(c.receive({...state,automaticCollapsePosture:false}),false);
 assert.equal(c.receive(state),true);assert.equal(c.transportPending(),true);
 now+=6000;assert.equal(c.read(),undefined);assert.equal(c.transportPending(),true);
 assert.equal(c.send({action:'lift',operation:'depart',targetDomain:'underground/mine-2'}),false);
 assert.equal(c.receive({...state,version:2,lift:{lowerOpeningCertified:true}}),true);assert.equal(c.transportPending(),false);
 assert.equal(c.receive({...state,version:3}),true);assert.equal(c.transportPending(),true);
 foot={...foot,domainId:'underground/mine-2',revision:8};assert.equal(c.transportPending(),false);
});
test('the actual camp tool waits for a private grant receipt, with no local inventory mutation',async()=>{
 let foot:AcceptedWorldDomainFoot|undefined,notices=0;
 const sent:string[]=[];
 const c=createTownUndergroundRuntimeClient({readFoot:()=>foot,now:()=>1000,send:message=>{sent.push(message);return true}});
 const parent=new Group(),road=mountWestCraterRoad(260,()=>10.7773);
 const canSee=(p:{east:number;north:number;height:number})=>{
  if(!foot)return false;
  parent.updateMatrixWorld(true);
  const eye=new Vector3(foot.east,foot.height+1.65,-foot.north),delta=new Vector3(p.east,p.height,-p.north).sub(eye),d=delta.length();
  return !new Raycaster(eye,delta.normalize(),0,Math.max(0,d-.12)).intersectObject(parent,true)
   .find(hit=>{for(let o:typeof hit.object|null=hit.object;o;o=o.parent)if(!o.visible)return false;return true});
 };
 const h=mountUndergroundDomainHost({parent,road,readAcceptedDomainFoot:()=>foot,
  campBridge:{now:()=>1000,readWorldFoot:()=>foot,sit:()=>true,stand:()=>true,onSeatedChange(){},isAimingAt:canSee,showPickupNotice(){notices++},onRested(){},pickaxeReceipt:c.pickaxeReceipt}});
 assert.equal(h.kind,'ready');if(h.kind!=='ready'||!h.pickaxeContract)assert.fail();
 try{
  const site=h.pickaxeContract,tool=h.mounted.group.getObjectByName(site.siteId)!;
  foot={...site.approach,domainId:'underground/mine',revision:1,version:1,yaw:0};
  const state={domainId:foot.domainId,domainRevision:1,version:1,playerId:'player',held:null,pickaxe:{siteId:site.siteId,claimed:false}};
  h.mounted.sync();assert.equal(tool.visible,false);assert.notEqual(h.mounted.campPrompt()?.id,site.siteId);
  assert.equal(c.receive(state),true);h.mounted.sync();assert.equal(tool.visible,true);
  assert.equal(h.mounted.campPrompt()?.id,site.siteId);
  const pending=h.mounted.pressCamp(site.siteId);
  assert.equal(await c.pickaxeReceipt.claim('player',site.siteId),'rejected');
  assert.equal(tool.visible,true);assert.equal(notices,0);
  assert.deepEqual(JSON.parse(sent[0]!).intent,{action:'pickaxe',operation:'claim',siteId:site.siteId});
  assert.equal(c.receive({...state,version:2,domainRevision:2,pickaxe:{...state.pickaxe,claimed:true}}),false);
  assert.equal(c.receive({...state,version:2,held:'pickaxe',pickaxe:{...state.pickaxe,claimed:true}}),true);
  assert.equal(await pending,'granted');assert.equal(tool.visible,false);assert.equal(notices,1);
  assert.equal(await c.pickaxeReceipt.claim('player',site.siteId),'already-granted');assert.equal(sent.length,1);
  foot={...foot,revision:2};assert.equal(c.receive({...state,playerId:'player2',domainRevision:2}),true);h.mounted.sync();
  // A second request can be canceled by a disconnect. Nothing is granted.
  const canceled=c.pickaxeReceipt.claim('player2',site.siteId);
  assert.equal(sent.length,2);c.clear();
  assert.equal(await canceled,'rejected');
  assert.equal(await c.pickaxeReceipt.claim('player2',site.siteId),'rejected');
 }finally{c.clear();h.mounted.dispose()}
});
test('private crystal receipt mounts the canonical room and routes both real gate actions through the sole authority',()=>{
 let now=1000,foot:AcceptedWorldDomainFoot|undefined;
 const sent:string[]=[],transfers:string[]=[];
 const c=createTownUndergroundRuntimeClient({readFoot:()=>foot,now:()=>now,send:message=>{sent.push(message);return true}});
 const parent=new Group(),road=mountWestCraterRoad(260,()=>10.7773);
 const canSee=(p:{east:number;north:number;height:number})=>{
  if(!foot)return false;
  parent.updateMatrixWorld(true);
  const eye=new Vector3(foot.east,foot.height+1.65,-foot.north),delta=new Vector3(p.east,p.height,-p.north).sub(eye),d=delta.length();
  return !new Raycaster(eye,delta.normalize(),0,Math.max(0,d-.12)).intersectObject(parent,true)
   .find(hit=>{for(let o:typeof hit.object|null=hit.object;o;o=o.parent)if(!o.visible)return false;return true});
 };
 const h=mountUndergroundDomainHost({parent,road,readAcceptedDomainFoot:()=>foot,...c.bridges(canSee,target=>transfers.push(target))});
 assert.equal(h.kind,'ready');if(h.kind!=='ready')assert.fail();
 try{
  const ch=h.crystalHost!,contract=ch.contract!;
  const set=(p:{domainId:string;east:number;north:number;height:number},revision=1)=>{foot={...p,revision,version:1,yaw:0}};
  const snapshot=(version:number,stage:'closed'|'ajar'|'open',gateRevision=3)=>({domainId:foot!.domainId,domainRevision:foot!.revision,version,playerId:'accepted-player',held:'pickaxe',crystal:{frame:contract.frame,room:contract.room,stage,revision:gateRevision,lightBudget:2}});
  set(contract.winch);h.mounted.sync();assert.equal(ch.mounted,undefined);
  const wrong=snapshot(1,'closed');assert.equal(c.receive({...wrong,crystal:{...wrong.crystal,frame:{...contract.frame,east:contract.frame.east+1}}}),true);
  h.mounted.sync();assert.equal(ch.mounted,undefined);
  assert.equal(c.receive(snapshot(2,'closed')),true);h.mounted.sync();assert.ok(ch.mounted);
  assert.equal(ch.prompt(),undefined,'the physical switch centre cannot be a standing foot');
  assert.ok(contract.winchApproach);
  set({...contract.winchApproach,domainId:'underground/mine'});h.mounted.sync();
  assert.equal(h.passageAt(foot!.east,foot!.north)?.floor,foot!.height);
  assert.equal(ch.prompt()?.action,'open-mine');
  assert.equal(ch.press('crystal-gate/open-mine'),true);
  assert.deepEqual(JSON.parse(sent[0]!).intent,{action:'crystal-gate',operation:'open-mine',expectedRevision:3});
  set(contract.mine);assert.equal(c.receive(snapshot(3,'ajar')),true);h.mounted.sync();assert.equal(ch.prompt(),undefined);
  assert.equal(c.receive(snapshot(4,'open',4)),true);h.mounted.sync();
  assert.equal(ch.press('crystal-gate/traverse'),true);assert.deepEqual(transfers,['underground/crystal']);
  assert.equal(ch.passageAt('underground/crystal',contract.crystal.east,contract.crystal.north),undefined);
  set(contract.crystal,2);assert.equal(c.read(),undefined);
  assert.equal(c.receive(snapshot(1,'open',4)),true);h.mounted.sync();
  assert.ok(ch.passageAt('underground/crystal',contract.crystal.east,contract.crystal.north));
  assert.equal(ch.press('crystal-gate/traverse'),true);assert.deepEqual(transfers,['underground/crystal','underground/mine']);
  // An accepted player already inside the chamber may use its actual
  // return switch after a closed-gate receipt, not walk into the lever.
  set({...contract.returnApproach,domainId:'underground/crystal'},2);
  assert.equal(c.receive(snapshot(2,'closed',5)),true);h.mounted.sync();
  assert.equal(ch.passageAt('underground/crystal',foot!.east,foot!.north)?.floor,foot!.height);
  assert.equal(ch.press('crystal-gate/open-crystal'),true);
  assert.deepEqual(JSON.parse(sent[1]!).intent,{action:'crystal-gate',operation:'open-crystal',expectedRevision:5});
  now+=5001;h.mounted.sync();assert.equal(ch.prompt(),undefined);assert.equal(ch.stage(),'closed');
  assert.equal(ch.passageAt('underground/crystal',contract.crystal.east,contract.crystal.north),undefined);
 }finally{h.mounted.dispose()}
});
