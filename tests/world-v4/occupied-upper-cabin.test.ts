import assert from 'node:assert/strict';
import test from 'node:test';
import {createOccupiedUpperCabin} from '../../src/client/engine/world/occupied-upper-cabin';
import type {Entity} from 'playcanvas';
import type {ContainerRegistry,LoadedContainer} from '../../src/client/engine/assets/registry';
test('station-to-rider handoff reuses the same physical car even while its GLB is loading',async()=>{
 let acquired=0,released=0,disposed=0,instantiated=0;const positions:number[][]=[];
 const loads:{signal:AbortSignal;finish:()=>void}[]=[];
 const entity={enabled:false,setPosition:(...p:number[])=>positions.push(p)} as unknown as Entity;
 const entry={instantiate:()=>{instantiated++;return entity}} as unknown as LoadedContainer;
 const pool={load:(_k:unknown,{signal}:{signal:AbortSignal})=>new Promise<LoadedContainer>(resolve=>loads.push({signal,finish:()=>resolve(entry)})),
  acquire:()=>{acquired++;return true},release:()=>{released++},disposeInstance:()=>{disposed++}};
 const root={addChild:()=>{}} as unknown as Entity;
 const host=createOccupiedUpperCabin(root,pool as unknown as ContainerRegistry,e=>assert.fail(String(e)));
 const v={rideId:'station:1:5',line:1 as const,cabin:0 as const,east:223,north:180,height:12,heading:0,doorOpen:false};
 host.update(v);host.update({...v,rideId:'actual-ride',east:224});
 assert.equal(loads.length,1);assert(!loads[0].signal.aborted);
 assert.equal(host.drawRoot('actual-ride'),undefined);loads[0].finish();await new Promise(r=>setImmediate(r));
 assert.equal(host.drawRoot('station:1:5'),undefined);assert.equal(host.drawRoot('actual-ride'),entity);assert.deepEqual(positions.at(-1),[224,12,-180]);assert.equal(instantiated,1);
 for(let i=0;i<1000;i++)host.update({...v,rideId:i%2?'actual-ride':'station:1:5',east:224+i/100});
 assert.equal(loads.length,1);assert.equal(acquired,1);assert.equal(disposed,0);
 host.clear();assert.equal(host.drawRoot('actual-ride'),undefined);assert.equal(released,1);assert.equal(disposed,1);assert.equal(entity.enabled,false);
});
test('normal host requests no car without a confirmed rider, cancels late arrivals, and never grants a floor',async()=>{
 let acquires=0,errors=0;const loads:{signal:AbortSignal;finish:()=>void}[]=[];
 const pool={load:(_k:unknown,{signal}:{signal:AbortSignal})=>new Promise<LoadedContainer>(res=>loads.push({signal,finish:()=>res({} as LoadedContainer)})),
   acquire:()=>{acquires++;return false;},release:()=>{},disposeInstance:()=>{}};
 const host=createOccupiedUpperCabin({} as Entity,pool as unknown as ContainerRegistry,()=>errors++);
 host.update(undefined);assert.equal(loads.length,0);
 const v={rideId:'first',cabin:0 as const,east:300,north:680,height:347,heading:1.2,doorOpen:false};
 host.update(v);host.update({...v,north:681});assert.equal(loads.length,1);
 host.update({...v,rideId:'second',cabin:1});assert(loads[0].signal.aborted);assert.equal(loads.length,2);
 host.clear();assert(loads[1].signal.aborted);for(const l of loads)l.finish();
 await new Promise(r=>setTimeout(r,0));assert.equal(acquires,0);assert.equal(errors,0);
});
