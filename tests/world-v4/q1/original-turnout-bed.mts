import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {prepareTurnoutBed} from '../../../src/client/engine/world/original-crater-turnout-deck.ts';
import {SupportIndex} from '../../../src/client/engine/physics/support.ts';
const raw=readFileSync('assets-source/world-v4/legacy/q1/crater/turnout-r2/turnout.glb');
const invalid=Uint8Array.from(raw);invalid[100]^=1;
await assert.rejects(prepareTurnoutBed(invalid).next(),/mismatch/);
const job=prepareTurnoutBed(raw);let slices=0,state=await job.next();while(!state.done){slices++;state=await job.next();}
const idx=new SupportIndex(),remove=idx.registerSurface(state.value);
const buf=raw.readUInt32LE(12),doc=JSON.parse(raw.toString('utf8',20,20+buf));
const mesh=doc.meshes[doc.nodes.find((x:any)=>x.name==='original-shared-turnout-ballast').mesh];
const a=doc.accessors[mesh.primitives[0].attributes.POSITION],v=doc.bufferViews[a.bufferView],base=28+buf+(v.byteOffset??0)+(a.byteOffset??0);
let tested=0,last;
for(let i=0;i<a.count;i+=3){
 const [p,q,r]=[i,i+1,i+2].map(n=>{const k=base+n*(v.byteStride??12);return [raw.readFloatLE(k),raw.readFloatLE(k+4),raw.readFloatLE(k+8)];});
 if((q[2]-p[2])*(r[0]-p[0])-(q[0]-p[0])*(r[2]-p[2])<=1e-5)continue;
 const h=(p[1]+q[1]+r[1])/3;
 last={domainId:'town',east:(p[0]+q[0]+r[0])/3,north:-(p[2]+q[2]+r[2])/3,heightH:h+.001,maxDrop:.003};
 const hit=idx.query(last);assert(hit&&Math.abs(hit.topH-h)<.002);tested++;
}
assert(last);assert.equal(tested,464);assert(slices>10);remove();assert(!idx.query(last));
console.log(tested+' rendered ballast face-centres, '+slices+' preparation slices, invalid bytes rejected and unload clean');
