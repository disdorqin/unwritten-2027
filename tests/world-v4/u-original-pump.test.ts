import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readOriginalPump,currentPumpRole,deferOriginalPumpPress,takeOriginalPumpPress,type PumpView} from '../../src/client/engine/network/original-pump-wire';
import {createUndergroundMotionBridge} from '../../src/client/engine/network/underground-motion-bridge';
import {originalPumpSockets,originalPumpOffer,syncOriginalPumpArt} from '../../src/client/engine/world/original-pump-interaction';
import {createOriginalPumpInput} from '../../src/client/engine/player/original-pump-input';
import {c2PumpHouseFixtureSceneSite} from '../../tools/voxel-tavern/town-blockout/town-c2-r30-pump-house-adapter';
import {pumpHouseActionFootAt,pumpHouseAimAt} from '../../tools/voxel-tavern/town-blockout/underground-pump-house-scene';
import {secondMineToWorld,secondMineWorldFrame} from '../../src/shared/underground-second-mine-presence-domain';
import {readFile} from 'node:fs/promises';
import {originalRiverBankPins} from '../../src/client/engine/world/original-river-banks';
const domain='underground/mine-2',id='a'.repeat(32);
const wire=(version:number,revision:number,stage='running',operator?:string,heldPickaxe=true)=>({domainId:domain,domainRevision:3,version,playerId:id,protectedMotion:{locked:false,arrival:null},riverWater:{nightOrdinal:0,phase:'rise',baseLevel:'high',pumpOffset:-1,level:'mid'},pumpOwnPickaxe:heldPickaxe,undergroundStamina:80,pump:{snapshot:{revision,stage,water:.5,pumpedMs:stage==='running'?400:5200,repairHits:0,repairedJams:0,operator},passageOpen:true,ferryRunning:true}});
test('pump wire uses original private snapshot, same monotonic action sequence and exact revision',()=>{
 let now=100;const b=createUndergroundMotionBridge(()=>true,()=>now),messages:any[]=[];b.join(domain,3,true,true);
 const send=(x:string)=>{messages.push(JSON.parse(x));return true};
 const act=(role:string,hold:boolean,expectedRevision:number)=>b.requestPump({action:'pump',role,hold,expectedRevision},send);
 assert(!act('pump',true,0));assert(b.receive(wire(1,0)).accepted);assert.equal(currentPumpRole(b.pumpView()),'pump');assert(act('pump',true,0));assert(!act('pump',true,0));
 assert(b.receive(wire(2,1,'running',id)).accepted);assert(act('pump',true,1));assert(act('pump',false,1));
 assert(b.receive(wire(3,2,'jammed')).accepted);assert(!act('pump',true,2));assert(act('open-cover',false,2));
 assert(b.receive(wire(4,3,'cover-open',undefined,false)).accepted);assert(!act('strike-blockage',false,3));
 assert(b.receive(wire(5,3,'cover-open')).accepted);assert(act('strike-blockage',false,3));
 assert(b.receive(wire(6,4,'blockage-cleared')).accepted);assert(act('reset-lever',false,4));assert(!b.receive(wire(5,3)).accepted);
 assert.deepEqual(messages.map(x=>x.sequence),[1,2,3,4,5,6]);now+=5001;assert(!b.pumpView());assert(!act('reset-lever',false,4));
 const bad=wire(1,1);assert(!readOriginalPump({...bad,riverWater:{...bad.riverWater,level:'low'}},domain));assert(!readOriginalPump({...bad,pump:{...bad.pump,passageOpen:false}},domain));
 assert.equal(currentPumpRole(readOriginalPump(wire(1,1,'running','b'.repeat(32)),domain)),undefined);
});
test('all pump sockets match original mounted fixture and visible named controls',async()=>{
 const site={...secondMineToWorld(c2PumpHouseFixtureSceneSite),domainId:domain,yaw:secondMineWorldFrame.yaw+c2PumpHouseFixtureSceneSite.yaw};
 const bytes=await readFile('public'+originalRiverBankPins.near.pump.uri),gltf=JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)).toString());
 for(const [role,s] of Object.entries(originalPumpSockets)){
  for(const [a,b] of [[s.foot,pumpHouseActionFootAt(site,role as keyof typeof originalPumpSockets)],[s.aim,pumpHouseAimAt(site,role as keyof typeof originalPumpSockets)]]){
   assert(Math.hypot(a.east-b.east,a.north-b.north,a.height-b.height)<1e-8,role);
  }
  assert(gltf.nodes.some((n:any)=>n.name===s.node),s.node);
  const stage=role==='open-cover'?'jammed':role==='strike-blockage'?'cover-open':role==='reset-lever'?'blockage-cleared':'running',v=readOriginalPump(wire(1,1,stage),domain)!;
  const p={...s.foot,grounded:true,yaw:Math.atan2(s.aim.east-s.foot.east,s.aim.north-s.foot.north)},o={domain,view:v,pose:p,locked:false,certified:()=>true,mounted:(n:string)=>n===s.node};
  assert.equal(originalPumpOffer(o)?.intent.role,role);assert(!originalPumpOffer({...o,pose:{...p,yaw:p.yaw+Math.PI}}));assert(!originalPumpOffer({...o,mounted:()=>false}));assert(!originalPumpOffer({...o,certified:()=>false}));
 }
 const nodes=new Map<string,any>();for(const n of gltf.nodes){if(n.name)nodes.set(n.name,{enabled:true,setLocalEulerAngles(...v:number[]){this.rotation=v},setLocalPosition(...v:number[]){this.position=v}})}
 const r={findByName:(n:string)=>nodes.get(n)??null};assert(syncOriginalPumpArt(r,readOriginalPump(wire(1,1,'cover-open'),domain)));
 assert.equal(nodes.get('pump-removable-maintenance-lid').enabled,false);assert.equal(nodes.get('pump-blockage-stones').enabled,true);
 assert(!syncOriginalPumpArt(r,undefined));assert.equal(nodes.get('pump-blockage-stones').enabled,false);
});
test('hold follows accepted revisions, stops on lost target or missed heartbeat, never auto-resumes',()=>{
 let now=0,v:PumpView|undefined=readOriginalPump(wire(1,0),domain);const sent:number[]=[],released:number[]=[];
 let ready=true;const input=createOriginalPumpInput({offer:()=>ready&&currentPumpRole(v)==='pump'?{action:'pump',role:'pump',hold:true,expectedRevision:v!.revision}:undefined,view:()=>v,send:i=>{sent.push(i.expectedRevision);return true},release:i=>{released.push(i.expectedRevision);return true},now:()=>now});
 assert(input.begin());now=400;assert(input.update());assert.deepEqual(sent,[0]);
 v=readOriginalPump(wire(2,1,'running',id),domain);assert(input.update());assert.deepEqual(sent,[0,1]);
 now=1701;assert(!input.update());assert.deepEqual(released,[1]);assert(!input.update());
 assert(input.begin());ready=false;assert(!input.update());ready=true;assert(!input.update());assert.equal(sent.length,3);
});

test('one deliberate pump press may defer only across the same fresh HTTP exchange context',()=>{
 const v=readOriginalPump(wire(10,17,'blockage-cleared'),domain)!;
 const a={action:'pump',role:'reset-lever',hold:false,expectedRevision:17};
 const c={domain,revision:3,session:'same-poll-session',now:1000,foot:{east:127.62,north:156,height:-140,yaw:4.02}};
 const pending=deferOriginalPumpPress(a,v,c);assert(pending);
 assert.deepEqual(takeOriginalPumpPress(pending,v,{...c,now:1200}),a);
 for(const other of [{...c,now:1501},{...c,now:999},{...c,revision:4},{...c,session:'new-session'},{...c,domain:'underground/mine'},
   {...c,foot:{...c.foot,east:c.foot.east+.01}},{...c,foot:{...c.foot,yaw:c.foot.yaw+.01}}]){
  assert.equal(takeOriginalPumpPress(pending,v,other),undefined);
 }
 assert.equal(takeOriginalPumpPress(pending,readOriginalPump(wire(11,18,'running'),domain),{...c,now:1100}),undefined);
 assert.equal(deferOriginalPumpPress({...a,hold:true},v,c),undefined);
 assert.equal(deferOriginalPumpPress({...a,role:'pump',hold:true},readOriginalPump(wire(12,17),domain),c),undefined);
 assert.equal(deferOriginalPumpPress({...a,expectedRevision:16},v,c),undefined);
});