import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createMountedZodiacRuntime,type MountedZodiacGeometry} from '../../src/presence/mounted-zodiac-runtime';
import type {ZodiacStarStoneSave} from '../../src/shared/zodiac-star-stones';
test('mounted zodiac restricts original pickup, ownership, night, support, deposit and drops',()=>{
 let now=1795850000000,night=false,saved:ZodiacStarStoneSave|undefined;
 const ring={layer:'town',east:195.9,north:225,height:12.33},stand={layer:'west',east:-30,north:120,height:4};
 const origin={...stand,east:stand.east+.5};
 const geometry:MountedZodiacGeometry={ring,sites:[{id:'snake',stand,origin,verb:'夜间取蛇石',steps:0,nightOnly:true}],supports:p=>p.height===4||p.height===12.33};
 const store={load:()=>saved,save:(state:ZodiacStarStoneSave)=>{saved=structuredClone(state);return undefined;}};
 const make=()=>createMountedZodiacRuntime({geometry,store,now:()=>now,nightOpen:()=>night});
 const r=make();
 const contact=(peerId:number,p=stand)=>({peerId,available:true,down:false,context:{principalId:String(peerId).repeat(32),domainId:p.layer,domainRevision:1,foot:{...p,yaw:0},now}});
 const first=contact(1),other=contact(2);
 r.observe([first,other]);
 const stone=r.snapshot(first).stones.find(s=>s.id==='snake')!;
 assert.equal(r.action(first,{action:'pickup',id:'snake',revision:stone.revision}),false);
 night=true;
 assert.equal(r.action({...first,available:false},{action:'pickup',id:'snake',revision:stone.revision}),false);
 assert.equal(r.action(contact(1,{...stand,east:-50}),{action:'pickup',id:'snake',revision:stone.revision}),false);
 assert.equal(r.action(first,{action:'pickup',id:'snake',revision:stone.revision}),true);
 assert.equal(r.action(other,{action:'pickup',id:'snake',revision:stone.revision}),false);
 // A connected carrier can temporarily lack a grounded interaction foot.
 // Retain its stone until an actual disconnect or down, never a frame gap.
 r.observe([other],new Set([first.peerId,other.peerId]));
 assert.equal(r.snapshot(first).carried[0]?.id,'snake');
 r.observe([first,other],new Set([first.peerId,other.peerId]));
 assert.equal(r.snapshot(first).carried[0]?.id,'snake');
 const held=r.snapshot(first).carried[0]!;
 assert.equal(r.action(first,{action:'deposit',...held}),false);
 r.observe([other]);
 const drop=r.snapshot(other).stones.find(s=>s.id==='snake')!;
 assert.equal(drop.phase,'dropped');
 assert.equal(r.action(other,{action:'pickup',id:'snake',revision:drop.revision}),false);
 now+=3100;
 assert.equal(r.action(other,{action:'pickup',id:'snake',revision:drop.revision}),true);
 const atRing=contact(2,ring);
 r.observe([atRing]);
 assert.equal(r.action(atRing,{action:'deposit',...r.snapshot(atRing).carried[0]}),true);
 assert.equal(r.authority.snapshot().ringCount,1);
 assert.equal(r.authority.snapshot().firstKeyLit,false);
 assert.equal(make().authority.snapshot().ringCount,1);
 assert.equal(make().authority.snapshot().firstKeyLit,false);
});

// Unit fixture only: exercise all eleven ordinary authority actions without
// seeding a live guest, then the exact production midnight handoff bounds.
import {zodiacStarStoneIds} from '../../src/shared/zodiac-star-stones';
import {townCeremonyMidnight,ceremonyLateWindowMs} from '../../src/presence/ceremony-arrival';
test('original sheep handoff denies landing lead and opens only at Beijing midnight, preserves late upper bound',()=>{
 const ring={layer:'town',east:195.9,north:225,height:12.33},witness={...ring,east:194.9};
 const stand={...ring,east:193.9};
 const ids=zodiacStarStoneIds.filter((x):x is Exclude<typeof x,'goat'>=>x!=='goat');
 function fixture(){
  let now=townCeremonyMidnight-30_000,saved:ZodiacStarStoneSave|undefined;
  const geometry:MountedZodiacGeometry={ring,sites:ids.map(id=>({id,stand,origin:stand,verb:'source test',steps:0})),supports:()=>true,approach:()=>true,story:{route:[witness,ring],nightAt:()=>true}};
  const r=createMountedZodiacRuntime({geometry,store:{load:()=>saved,save:s=>{saved=structuredClone(s);return undefined;}},now:()=>now,nightOpen:()=>true});
  const contact=(p=stand)=>({peerId:1,available:true,down:false,context:{principalId:'1'.repeat(32),domainId:'town',domainRevision:1,foot:{...p,yaw:0},now}});
  for(const id of ids){const a=contact();r.observe([a]);const item=r.snapshot(a).stones.find(x=>x.id===id)!;assert(r.action(a,{action:'pickup',id,revision:item.revision}));const b=contact(ring);r.observe([b]);assert(r.action(b,{action:'deposit',...r.snapshot(b).carried[0]}));}
  assert.equal(r.authority.snapshot().ringCount,11);
  for(const n of [-29_000,-27_000,-22_000,-20_000]){now=townCeremonyMidnight+n;r.observe([contact(witness)]);}
  assert.equal(r.authority.snapshot().goatRevealed,true);assert.equal(r.snapshot(contact(witness)).story?.phase,'witness');
  return {r,contact,set:(t:number)=>{now=t;r.observe([contact(witness)]);},witness};
 }
 const f=fixture(),action={action:'handoff',id:'goat',revision:0};
 for(const n of [-10_000,-1]){f.set(townCeremonyMidnight+n);assert.equal(f.r.snapshot(f.contact(f.witness)).story?.canHandoff,false);assert.equal(f.r.action(f.contact(f.witness),action),false);}
 f.set(townCeremonyMidnight);assert.equal(f.r.snapshot(f.contact(f.witness)).story?.canHandoff,true);assert(f.r.action(f.contact(f.witness),action));assert.equal(f.r.authority.snapshot().firstKeyLit,true);assert.equal(f.r.authority.snapshot().ringCount,12);
 const late=fixture();late.set(townCeremonyMidnight+ceremonyLateWindowMs);assert.equal(late.r.snapshot(late.contact(late.witness)).story?.canHandoff,false);assert.equal(late.r.action(late.contact(late.witness),action),false);
});
