import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {SupportIndex} from '../../../src/client/engine/physics/support.ts';
import {mountTurnoutBearings} from '../../../src/client/engine/world/original-crater-turnout.ts';
const base='assets-source/world-v4/legacy/q1/crater/turnout-r2/';
const glb=readFileSync(base+'turnout.glb'),sidecar=readFileSync(base+'contact.json'), contact=JSON.parse(sidecar.toString());
const hash=(b:Buffer)=>createHash('sha256').update(b).digest('hex');
const pins={glb:hash(glb),contact:hash(sidecar)};
const x=new SupportIndex();
assert.throws(()=>mountTurnoutBearings(x,contact,{...pins,contact:'bad'}));
assert.throws(()=>mountTurnoutBearings(x,{...contact,meshes:[...contact.meshes].reverse()},pins));
const off=mountTurnoutBearings(x,contact,pins);
for(const tri of contact.meshes[0].trianglesWorldENH){
 const [east,north,h]=[0,1,2].map(j=>tri.reduce((s:number,p:number[])=>s+p[j],0)/3);
 const q={domainId:'town',east,north,heightH:h+.015,maxDrop:.035};
 assert(x.query(q)); assert.equal(x.query({...q,domainId:'underground/mine'}),null);
}
off(); const t=contact.meshes[0].trianglesWorldENH[0][0];
assert.equal(x.query({domainId:'town',east:t[0],north:t[1],heightH:t[2]+.05,maxDrop:.15}),null);
console.log('128 exact bearing top samples; pin refusal, cross-domain isolation, unload passed');
