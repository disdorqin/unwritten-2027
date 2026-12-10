/** Exact original mine triangle selectors, not a changed old passage owner. */
import fs from 'node:fs';import crypto from 'node:crypto';import assert from 'node:assert/strict';import {execFileSync} from 'node:child_process';
import {createUndergroundMineLayout} from '../../../src/shared/underground-mine-layout.ts';
import {undergroundMineSpec} from '../../voxel-tavern/town-blockout/underground-domain-host.ts';
const ref='053d5b81f6c99351cfb000e0696b443a1f879343',sha=(b:Buffer)=>crypto.createHash('sha256').update(b).digest('hex');
const paths=['src/shared/underground-mine-layout.ts','src/shared/underground-mine-expansion-shell.ts','src/shared/town-c-first-mine-deep-works.ts','src/shared/town-c-first-mine-shallow-works.ts','tools/voxel-tavern/town-blockout/underground-domain-host.ts'];
const sources=paths.map(p=>{
 const b=execFileSync('git',['show',ref+':'+p]),expected=b.toString().replace(/\r\n/g,'\n');
 let source=fs.readFileSync(p,'utf8').replace(/\r\n/g,'\n');
 if(p===paths.at(-1))source=source.replace(
  '  // The port needs the mounted crater group; an isolated survey/fake road has\n  // no group and must not be able to author the mouth seam.\n  const firstShaft=road.group?createR30FirstShaftPort(road,registration):undefined;',
  '  const firstShaft=createR30FirstShaftPort(road,registration);');
 assert.equal(source,expected,'unexpected drift in the mine geometry source '+p);
 return {path:p,sha256:sha(b)};
});
const mine=createUndergroundMineLayout(undergroundMineSpec);
type P=[number,number,number];
const wall=[],floors=[],other=[],meshHashes=[];
for(const [kind,coords] of Object.entries(mine.mesh)){meshHashes.push({kind,triangles:coords.length/9,sha256:sha(Buffer.from(coords.buffer,coords.byteOffset,coords.byteLength))});if(kind==='water')continue;
 for(let i=0;i<coords.length;i+=9){const p=[0,3,6].map(k=>[coords[i+k],-coords[i+k+2],coords[i+k+1]]) as P[],lo=[0,1,2].map(j=>Math.min(...p.map(v=>v[j]))),hi=[0,1,2].map(j=>Math.max(...p.map(v=>v[j])));if(hi[0]<-103.6||lo[0]>-97.5||hi[1]<-76||lo[1]>-69||hi[2]<-91.01||lo[2]>-87.5)continue;
  const rec={kind,triangleIndex:i/9,sourceFloatOffset:i,sourceSha256:sha(Buffer.from(coords.buffer,coords.byteOffset+i*4,36)),p,lo,hi};
  if(p.every(v=>v[0]===-100)&&hi[2]>lo[2])wall.push(rec);
  else if(p.every(v=>Math.abs(v[2]+91)<1e-6))floors.push(rec);
  else other.push(rec);
 }
}
const checks=[];for(const e of [-99.65,-99.35,-99,-98.5])for(const n of [-73.5,-72.5,-71.5]){const q=mine.queryPassage(e,-n,.27,1.8,'closed');assert(q&&q.floor===-91&&q.waterDepth===0);checks.push({local:[e,n,q.floor],clearance:q.clearance});}
const outside=[-100,-100.3,-101].map(e=>({local:[e,-72.5,-91],accepted:!!mine.queryPassage(e,72.5,.27,1.8,'closed')}));assert(outside.every(x=>!x.accepted));
console.log(JSON.stringify({candidateOnly:true,mountAllowed:false,referenceOld:ref,sources,meshHashes,wall,floors,other,checks,outside,cut:{min:[-103.6,-74.2,-91.025],max:[-98.9,-70.8,-87.5]},scope:'detached original full mine mesh arrays and passage contract; exact float-offset selectors, no old-wall/permission changes'}));
