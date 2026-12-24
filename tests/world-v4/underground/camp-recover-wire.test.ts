import {originalPalaceRecoveryFoot} from '../../../src/client/engine/world/original-underground-recovery-domain';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createUndergroundMotionBridge} from '../../../src/client/engine/network/underground-motion-bridge';
const domain='underground/mine';
const point={layer:domain,east:-81.30073149342284,north:183.61342835664468,height:-91};
const exact=(d:string,p:{east:number;north:number;height:number})=>d===domain&&Math.hypot(p.east-point.east,p.north-point.north,p.height-point.height)<.002;
const original={domainId:domain,domainRevision:2,version:1,protectedMotion:{locked:true,arrival:null},survival:{spawn:{kind:'reconnect-fire',ticket:9,point}}};
test('active channel projects only the exact original mine reconnect receipt, never grants movement',()=>{
 let now=100;
 const b=createUndergroundMotionBridge(exact,()=>now);b.join(domain,2,true);
 assert.equal(b.arrival(),undefined);
 assert.deepEqual(b.receive(original),{accepted:true,recover:false});
 const a=b.arrival();assert.equal(a?.sourceRevision,2);assert.equal(a?.targetDomain,domain);
 assert.deepEqual(a?.receipt,{kind:'reconnect-fire',tripId:9});assert.equal(b.locked(),true);
 assert.equal(b.receive({...original,domainRevision:1,version:2}).accepted,false);
 assert.equal(b.receive({...original,version:1}).accepted,false);
 now+=5001;assert.equal(b.arrival(),undefined);assert.equal(b.locked(),true);
 b.disconnect();assert.equal(b.arrival(),undefined);
});
test('unknown, awake, unlocked or off-surface receipts have no same-domain arrival',()=>{
 for(const state of [
  {...original,protectedMotion:{locked:false,arrival:null}},
  {...original,protectedTrip:{kind:'return-shaft'}},
  {...original,survival:{spawn:{...original.survival.spawn,kind:'wake'}}},
  {...original,survival:{spawn:{...original.survival.spawn,ticket:0}}},
  {...original,survival:{spawn:{...original.survival.spawn,point:{...point,layer:'west'}}}},
  {...original,survival:{spawn:{...original.survival.spawn,point:{...point,east:100}}}},
  {...original,survival:{spawn:{...original.survival.spawn,point:{...point,east:String(point.east)}}}},
 ]){
  const b=createUndergroundMotionBridge(exact,()=>100);b.join(domain,2,true);b.receive(state);
  assert.equal(b.arrival(),undefined);
 }
});

test('second mine recovery projects only the original upper camp ticket, retains movement lock',()=>{
 const b=createUndergroundMotionBridge(exact,()=>100);b.join('underground/mine-2',2,true);
 assert.equal(b.receive({...original,domainId:'underground/mine-2'}).accepted,true);
 assert.equal(b.arrival()?.sourceDomain,'underground/mine-2');assert.equal(b.arrival()?.targetDomain,domain);assert(b.locked());
 const bad=createUndergroundMotionBridge(()=>true,()=>100);bad.join('underground/mine-2',2,true);
 bad.receive({...original,domainId:'underground/mine-2',survival:{spawn:{...original.survival.spawn,point:{...point,layer:'west'}}}});
 assert.equal(bad.arrival(),undefined);
});

test('all registered deep routes project the same certified camp recovery, unknown domains fail closed',()=>{
 for(const source of ['underground/crystal','underground/warrior-city','underground/palace','underground/link/minus140-to-minus165','underground/link/minus165-to-minus190','underground/unknown']){
  const b=createUndergroundMotionBridge(exact,()=>100);b.join(source,2,true);b.receive({...original,domainId:source});
  assert.equal(b.arrival()?.sourceDomain,source==='underground/unknown'?undefined:source);assert(b.locked());
  if(b.arrival())assert.equal(b.arrival()?.targetDomain,domain);
 }
});

test('camp tool projects the active original unclaimed offer on the shared sequence, not a new authority',()=>{
 let now=100;
 const b=createUndergroundMotionBridge(exact,()=>now);b.join(domain,2,true);
 const state={domainId:domain,domainRevision:2,version:1,protectedMotion:{locked:false,arrival:null},pickaxeOffer:point,
  pickaxe:{siteId:'mine-camp-old-pickaxe',claimed:false}};
 const sent:unknown[]=[];const send=(raw:string)=>{sent.push(JSON.parse(raw));return true;};
 assert.equal(b.claimPickaxe(send),false);
 assert.equal(b.receive({...state,domainRevision:1}).accepted,false);
 assert.equal(b.receive(state).accepted,true);
 assert.deepEqual(b.pickaxeOffer(),{east:point.east,north:point.north,height:point.height});
 assert.equal(b.claimPickaxe(send),true);
 assert.deepEqual(sent,[{type:'event',kind:'underground-action',domainRevision:2,sequence:1,
  intent:{action:'pickaxe',operation:'claim',siteId:'mine-camp-old-pickaxe'}}]);
 now+=5001;assert.equal(b.claimPickaxe(send),false);
 b.receive({...state,version:2,pickaxe:{...state.pickaxe,claimed:true}});
 assert.equal(b.claimPickaxe(send),false);
 b.receive({...state,version:3,protectedMotion:{locked:true,arrival:null}});
 assert.equal(b.claimPickaxe(send),false);
 b.disconnect();assert.equal(b.claimPickaxe(send),false);
});

test('actual same-domain palace fire projects its own protected receipt, never another deep target',()=>{
 const palace='underground/palace',point={layer:palace,...originalPalaceRecoveryFoot};
 const row={...original,domainId:palace,survival:{spawn:{kind:'reconnect-fire',ticket:13,point}}};
 for(const source of [palace,'underground/warrior-city','underground/mine']){
  const b=createUndergroundMotionBridge(()=>true,()=>100);b.join(source,2,true);
  assert.equal(b.receive({...row,domainId:source}).accepted,true);
  assert.equal(b.arrival()?.targetDomain,source===palace?palace:undefined);assert.equal(b.locked(),true);
 }
 const b=createUndergroundMotionBridge(()=>true,()=>100);b.join(palace,2,true);
 b.receive({...row,survival:{spawn:{...row.survival.spawn,point:{...point,east:point.east+.2}}}});
 assert.equal(b.arrival(),undefined);
});