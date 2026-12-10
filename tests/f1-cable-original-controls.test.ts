import test from 'node:test';
import assert from 'node:assert/strict';
import {createCableLineAuthority} from '../src/presence/cable-line-authority.js';
import {repairStep,upperRepairAnchors as site} from '../src/client/engine/world/upper-cable-affordance.js';
for(const line of [1,2] as const)test('original visible controls survive restart on cable '+line,()=>{
 let durable:any,ms=1000; const store={load:()=>structuredClone(durable),save:(v:unknown)=>{durable=structuredClone(v);}};
 let a=createCableLineAuthority(()=>ms++,store);const self={},other={};
 const step=(siteKey:keyof typeof site,actor=self)=>repairStep(a.snapshotFor(line,actor),site,p=>p===site[siteKey]);
 const use=(place:keyof typeof site,kind:string,n?:number)=>{const e=step(place)?.event;assert.equal(e?.kind,kind);if(n!==undefined)assert.equal((e as any).index,n);assert.ok(a.applyEvent(line,e as any,self));};
 a.applyEvent(line,{kind:'wake',impact:line===1?'sled':'night-window'},self);for(let i=0;i<9;i++)use('brake','strike-rust');use('brake','pull-brake');
 for(let i=1;i<=8;i++){use('cableWheel','pry-cable');assert.equal(a.snapshot(line).cableHeight,i/8);assert.equal(a.snapshot(line).cableAligned,i===8);if(i===4)a=createCableLineAuthority(()=>ms++,store);}
 for(let i=1;i<=3;i++){use('cableWheel','tighten-cable');assert.equal(a.snapshot(line).cableTurns,i);if(i===2)a=createCableLineAuthority(()=>ms++,store);}
 for(let i=0;i<4;i++){use('weightTower','take-weight',i);assert.equal(step('weightFrame',other),undefined);assert.equal(a.applyEvent(line,{kind:'hang-weight',index:i},other),undefined);
 if(i===2){a=createCableLineAuthority(()=>ms++,store);assert.equal(a.snapshot(line).carriedWeight,null);assert.deepEqual(a.snapshot(line).weightMounted,[true,true,false,false]);use('weightTower','take-weight',i);}
 use('weightFrame','hang-weight',i);assert.equal(a.snapshot(line).stage,i===3?'full-line':'one-station');}
 const open=a.hello(line);a=createCableLineAuthority(()=>ms++,store);assert.deepEqual(a.hello(line),open);assert.deepEqual(a.snapshot(line).weightMounted,[true,true,true,true]);assert.equal(a.snapshot(line===1?2:1).stage,'dormant');
});
