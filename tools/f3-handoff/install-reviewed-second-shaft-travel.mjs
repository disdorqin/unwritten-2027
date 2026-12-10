/** Import only exact reviewed native travel visuals; do not modify S or the old arrival resources. */
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
const hash=b=>createHash('sha256').update(b).digest('hex');
const root=resolve('.evidence/managed-temp/run-9db8b811d26148e9aa98d9072f964dc9'),raw=readFileSync(resolve(root,'0-travel-review.json'));
assert.equal(hash(raw),'6d56ea97b8e2c7c783a321a3c36ce98e4f213af21103dfa83e9b57adc5dd0866');
const m=JSON.parse(raw),dest=resolve('public/models/world-v4/legacy/original-second-shaft-arrival-r1');
assert.equal(m.depth,49);assert.equal(m.clockMs,25000);assert.equal(m.authority,'none');
const original=JSON.parse(readFileSync(resolve(dest,'support.json'),'utf8'));
for(const k of ['frame','upper','lower'])assert.deepEqual(m[k],original[k]);
const writes=m.pins.map((p,i)=>{
 assert.equal(p.id,['bore','travel-cage'][i]);assert.equal(p.uri,'/models/world-v4/legacy/original-second-shaft-arrival-r1/'+p.id+'.glb');
 const b=readFileSync(resolve(root,(i+1)+'-'+p.id+'.glb'));assert.equal(b.length,p.bytes);assert.equal(hash(b),p.sha256);return {b,path:resolve(dest,p.id+'.glb')};
});
assert.equal(writes.length,2);assert(writes.reduce((s,r)=>s+r.b.length,0)<300*1024);
for(const {b,path} of writes)if(existsSync(path))assert(readFileSync(path).equals(b));
for(const {b,path} of writes)if(!existsSync(path))writeFileSync(path,b,{flag:'wx'});
console.log(JSON.stringify({pins:m.pins,total:writes.reduce((s,r)=>s+r.b.length,0)}));
