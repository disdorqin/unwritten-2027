import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createMountedZodiacRuntime,type MountedZodiacGeometry} from '../../src/presence/mounted-zodiac-runtime';
import {createZodiacActivityBridge,findZodiacAction,parseZodiacView} from '../../src/client/engine/network/zodiac-activity-bridge';
import type {StarStoneLocation,ZodiacStarStoneSave} from '../../src/shared/zodiac-star-stones';
const p=(east:number,north=0,height=12):StarStoneLocation=>({layer:'town',east,north,height});
test('compact zodiac heartbeat only renews the exact installed scoped snapshot',()=>{
 let now=1000;const b=createZodiacActivityBridge(()=>now);b.join('town',3);
 const state={domainId:'town',domainRevision:3,ringCount:0,ring:p(140),stones:[],sites:[],carried:[]};
 const heartbeat={domainId:'town',domainRevision:3,sequence:1};
 assert.equal(b.renew(heartbeat),false);assert.ok(b.receive(state,1));
 now+=3400;assert.equal(b.renew({...heartbeat,sequence:2}),false);assert.ok(b.renew(heartbeat));
 now+=3400;assert.ok(b.read());assert.equal(b.renew({...heartbeat,domainRevision:4}),false);
 now+=200;assert.equal(b.read(),undefined);b.join('town',4);assert.equal(b.renew(heartbeat),false);
 assert.ok(b.receive({...state,domainRevision:4}));assert.equal(b.renew({...heartbeat,domainRevision:4}),false);
 b.disconnect();assert.equal(b.read(),undefined);
});
test('original guide, overnight and orbit offers use their distinct preparation anchor and authoritative state',()=>{
 let now=1795850000000,night=true,saved:ZodiacStarStoneSave|undefined;
 const guide=p(100),mouse=p(103,0,9),bed=p(110),pig=p(113),tiger=p(122,0);
 const geometry:MountedZodiacGeometry={ring:p(140),supports:()=>true,approach:()=>true,sites:[
  {id:'mouse',origin:mouse,stand:mouse,verb:'引路',steps:1,preparation:{kind:'guide',entry:guide,stay:()=>true}},
  {id:'pig',origin:pig,stand:pig,verb:'住宿',steps:1,preparation:{kind:'overnight',bed,nightAt:()=>night,stay:()=>true}},
  {id:'tiger',origin:tiger,stand:tiger,verb:'环行',steps:1,preparation:{kind:'orbit',center:p(120),minRadius:1.9,maxRadius:2.1}}
 ]};
 const runtime=createMountedZodiacRuntime({geometry,store:{load:()=>saved,save:x=>{saved=structuredClone(x);return undefined}},now:()=>now,nightOpen:()=>night});
 const bridge=createZodiacActivityBridge(()=>now);bridge.join('town',0);
 const contact=(peerId:number,point:StarStoneLocation)=>({peerId,available:true,down:false,context:{principalId:String(peerId).repeat(32),domainId:point.layer,domainRevision:0,foot:{...point,yaw:0},now}});
 const offer=(peerId:number,point:StarStoneLocation,accept:(kind:string)=>boolean=()=>true)=>{
  assert.ok(bridge.receive(runtime.snapshot(contact(peerId,point))));
  return findZodiacAction(bridge.read(),point,(_p,_id,kind)=>accept(kind),now);
 };
 assert.equal(offer(1,mouse),undefined,'cannot prepare downstairs at the pickup site');
 assert.equal(offer(1,guide,k=>k==='site'),undefined,'requires distinct guide source lease');
 const m=offer(1,guide,k=>k==='prepare-site')!;
 assert.equal(m.intent.action,'prepare');assert.equal(m.intent.id,'mouse');assert.ok(bridge.permits(m.intent));
 assert.ok(runtime.action(contact(1,guide),m.intent));
 assert.equal(offer(1,guide),undefined);
 const pickup=offer(1,mouse,k=>k==='site')!;assert.equal(pickup.intent.action,'pickup');assert.ok(runtime.action(contact(1,mouse),pickup.intent));
 night=false;assert.equal(offer(2,bed),undefined);
 night=true;const rest=offer(2,bed)!;assert.equal(rest.intent.action,'prepare');assert.ok(runtime.action(contact(2,bed),rest.intent));
 assert.equal(offer(2,bed),undefined,'cannot restart active overnight activity');assert.equal(bridge.permits(rest.intent),false);
 const orbit=offer(3,tiger)!;assert.equal(orbit.intent.action,'prepare');assert.ok(runtime.action(contact(3,tiger),orbit.intent));
 assert.equal(offer(3,tiger),undefined,'cannot repeatedly start active orbit');assert.equal(bridge.permits(orbit.intent),false);
});
test('authored crystal monkey pickup needs the exact host visual lease and live authority',()=>{
 const domain='underground/crystal',stand={layer:domain,east:1,north:2,height:-91},origin={...stand,east:2};
 const bridge=createZodiacActivityBridge(()=>1000);bridge.join(domain,3);
 const raw={domainId:domain,domainRevision:3,ringCount:0,ring:p(140),carried:[],stones:[{id:'monkey',revision:7,phase:'origin',origin:{...origin,area:domain}}],sites:[{id:'monkey',origin,stand,verb:'晶簇共鸣中取猴石',steps:0,prepared:0,available:true,reach:.35,authoredArt:true}]};
 assert.ok(bridge.receive(raw));
 const intent={id:'monkey',revision:7,action:'pickup'} as const;
 assert.equal(bridge.permits(intent),false);
 assert.equal(findZodiacAction(bridge.read(),stand,()=>true,1000),undefined);
 assert.equal(findZodiacAction(bridge.read(),stand,()=>false,1000,()=>true),undefined);
 assert.deepEqual(findZodiacAction(bridge.read(),stand,()=>true,1000,()=>true)?.intent,intent);
 assert.ok(bridge.permits(intent,true));
 assert.ok(bridge.receive({...raw,sites:[{...raw.sites[0],available:false}]}));
 assert.equal(bridge.permits(intent,true),false);
 assert.equal(findZodiacAction(bridge.read(),stand,()=>true,1000,()=>true),undefined);
 bridge.join('town',4);assert.equal(bridge.permits(intent,true),false);
});
test('handoff is only from a live server witness plus a distinct mounted story source; no key is created locally',()=>{
 const bridge=createZodiacActivityBridge(()=>0);bridge.join('town',0);
 const raw={domainId:'town',domainRevision:0,ringCount:11,goatRevealed:true,firstKeyLit:false,ring:p(140),stones:[],sites:[],carried:[],story:{phase:'witness',point:p(120),yaw:0,speed:0,canHandoff:true}};
 assert.equal(parseZodiacView({...raw,story:{...raw.story,phase:'approach'}},'town',0),undefined);
 assert.equal(parseZodiacView({...raw,ringCount:10},'town',0),undefined);
 assert.equal(parseZodiacView({...raw,goatRevealed:false},'town',0),undefined);
 assert.equal(parseZodiacView({...raw,story:{...raw.story,point:{...raw.story.point,layer:'sky'}}},'town',0),undefined);
 assert.ok(bridge.receive(raw));
 assert.equal(findZodiacAction(bridge.read(),p(120),()=>false,0),undefined);
 assert.equal(findZodiacAction(bridge.read(),p(123),()=>true,0),undefined);
 const a=findZodiacAction(bridge.read(),p(120),(_p,_id,k)=>k==='story',0)!;
 assert.deepEqual(a.intent,{action:'handoff',id:'goat',revision:0});
 assert.ok(bridge.permits(a.intent));assert.equal(bridge.permits({...a.intent,revision:1}),false);
 assert.ok(bridge.receive({...raw,story:{...raw.story,canHandoff:false}}));
 assert.equal(bridge.permits(a.intent),false);
 bridge.disconnect();assert.equal(bridge.read(),undefined);
});
