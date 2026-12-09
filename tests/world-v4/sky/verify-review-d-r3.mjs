import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
const root=process.cwd(),base='assets-source/world-v4/review-d-r3';
const selection=JSON.parse(fs.readFileSync(base+'/selection.json','utf8'));
const integrity=JSON.parse(fs.readFileSync(base+'/integrity.json','utf8'));
const cache=path.join(root,'.evidence/v4-sources/a-contract');
fs.mkdirSync(cache,{recursive:true});
for(const file of ['schema.ts','coordinates.ts','validate.ts']){
 fs.writeFileSync(path.join(cache,file),execFileSync('git',['show',selection.assetContractReadOnly+':src/shared/world-v4/'+file]));
}
const {validateChunk}=await import(pathToFileURL(path.join(cache,'validate.ts')).href);
const ids=new Set(),chunks=new Set();let count=0;
for(const [pack,entries] of Object.entries(selection.packages)){
 assert.ok(!pack.includes('hangar-lift-r3')&&!pack.endsWith('/residential-island-v1'));
 for(const entry of entries){
  const bytes=fs.readFileSync(entry.path);assert.equal(createHash('sha256').update(bytes).digest('hex'),entry.sha256);
  const c=JSON.parse(bytes.toString('utf8'));const report=validateChunk(c);
  assert.ok(report.ok&&report.warnings.length===0,JSON.stringify({path:entry.path,report}));
  assert.ok(!chunks.has(c.chunkId));chunks.add(c.chunkId);
  const list=entry.includedInstances==='all'?c.instances:c.instances.filter(i=>entry.includedInstances.includes(i.instanceId));
  if(entry.includedInstances!=='all')assert.equal(list.length,entry.includedInstances.length);
  for(const i of list){const k=i.domainId+'|'+i.instanceId;assert.ok(!ids.has(k),k);ids.add(k);count++;}
 }
}
assert.equal(chunks.size,integrity.selectedChunkCount);assert.equal(count,integrity.selectedInstances);
const variants=JSON.parse(fs.readFileSync(selection.stateVariants,'utf8'));
assert.ok(variants.sameGeometry&&variants.sameCollision&&variants.sameInstanceIds&&variants.noPermissionChange);
assert.equal(variants.default,'ruin');
console.log('PASS frozen A schema '+chunks.size+'/'+chunks.size+'; '+count+' selected unique instances; shared presentation state only. No loader/authority claims.');
