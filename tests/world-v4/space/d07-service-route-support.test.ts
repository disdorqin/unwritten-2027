import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {readVerifiedD07ServiceRoute,d07ServiceRouteFloor,d07ServiceRouteBodyBlocked,d07ServiceLeafSweepClear} from '../../../src/shared/world-v4/space/d07-service-route-support';
const read=async(p:string)=>Uint8Array.from(await readFile(p.startsWith('/models/')?'public'+p:p)).buffer;
const body=(east:number,north:number,height=-6)=>({east,north,height,radius:.28,bodyHeight:1.8});
test('reviewed service center source supports the west gate, inner and outer pressure stages without an open-all route',async()=>{
 const v=await readVerifiedD07ServiceRoute(read);assert.equal(v.placements,32);assert.equal(v.visual,24);assert.equal(v.sidecars,21);
 const state=new Map<string,number>();const step=(id:string)=>state.get(id)??0;
 const gate=(a:string[],n:number)=>a.forEach(id=>state.set(id,n));
 const west=['west-leaf--6--1','west-leaf--6-1'],inner=['outfit-airlock-left','outfit-airlock-right'],outer=['dock-outer-airlock-left','dock-outer-airlock-right'];
 const sample=(from:number,to:number)=>{
  let count=0;for(let n=from;n<=to+1e-8;n+=.1){const h=d07ServiceRouteFloor(v,256,n,-6,.03,.28);assert(typeof h==='number','missing floor '+n);
   assert(!d07ServiceRouteBodyBlocked(v,step,body(256,n,h)),'blocked center '+n);count++;}return count;
 };
 assert(d07ServiceRouteBodyBlocked(v,step,body(256,319.54)));
 gate(west,20);let count=sample(319.3,320.8);gate(west,0);
 count+=sample(320.9,408.7);
 assert(d07ServiceRouteBodyBlocked(v,step,body(256,409.24)));
 gate(inner,20);count+=sample(408.8,414.2);gate(inner,0);
 assert(d07ServiceRouteBodyBlocked(v,step,body(256,419.34)));
 gate(outer,20);count+=sample(414.3,422);gate(outer,0);
 assert(count>=1000);
 assert(d07ServiceRouteBodyBlocked(v,step,body(260.1,344)),'retain actual spine wall');
 assert(!d07ServiceLeafSweepClear(v,west[0],0,2,[]));
});