import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {prepareD07SourceHost} from '../../src/presence/d07-approach-source-host';
import {d07ApproachFloor,type D07ApproachSupport} from '../../src/shared/world-v4/space/d07-approach-support';
const read=async(name:string)=>Uint8Array.from(await readFile(name.startsWith('/models/')?'public'+name:name)).buffer;
test('same byte-verified D07 server geometry rejects sealed crossing, accepts only bounded open source motion',async()=>{
 let pair={left:0,right:0};const host=await prepareD07SourceHost(read,()=>pair);
 const p=(north:number,height=-6)=>({east:256,north,height});
 const external=()=>undefined;
 assert.equal(host.step(p(296),p(296.6),external),null);
 assert.equal(host.step(p(290),p(291),external),undefined);
 pair={left:20,right:20};
 let f=p(294),steps=0,maxDifference=0;
 for(let n=294.15;n<=319.6;n+=.15){const h=d07ApproachFloor(256,n,f.height,.025,.28);assert(typeof h==='number');const next=host.step(f,p(n,h),external);assert(next,'actual source step failed '+n);maxDifference=Math.max(maxDifference,Math.abs(h-next.height));f=next;steps++;}
 assert(steps>=170);assert(maxDifference<1e-9);
 assert.equal(host.step(p(300),p(301),external),null,'do not widen original .7m step guard');
 assert.equal(host.step({east:257.97,north:305,height:-6},{east:257.97,north:305.2,height:-6},external),null,'wall preserved');
 assert.equal(host.step(p(319.6),p(320.05),external),null,'no support escape beyond selected approach');
 assert(!host.sweepClear({left:9,right:0},{left:10,right:0},[{east:255.6,north:296.9,height:-6,radius:.28,bodyHeight:1.8}]));
});