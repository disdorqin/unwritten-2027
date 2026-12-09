import assert from 'node:assert/strict';
import test from 'node:test';
import {createOccupiedUpperCabin} from '../../src/client/engine/world/occupied-upper-cabin';
import type {Entity} from 'playcanvas';
import type {ContainerRegistry,LoadedContainer} from '../../src/client/engine/assets/registry';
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
