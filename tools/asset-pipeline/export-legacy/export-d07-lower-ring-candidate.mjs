// Candidate V-only aperture. Keep the original canonical lower ring intact.
// The exact reviewed joint V/S and its server authority must mount atomically;
// this derived GLB is not an admission, a support lease or a release flag.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../../..');
const source='public/models/world-v4/weiyang/original-ring-v1/lower.glb';
const review='assets-source/world-v4/review-d6-pre/d07-canonical-joint-v2.json';
const target='public/models/world-v4/weiyang/original-ring-d07-candidate-r1/lower.glb';
const manifest='assets-source/world-v4/space/d07-joint-leaves/native-lower-ring-candidate.json';
const read=p=>readFileSync(resolve(root,p)),hash=b=>createHash('sha256').update(b).digest('hex');
const input=read(source),spec=read(review);
assert.equal(input.length,254164);assert.equal(hash(input),'2e24951f097bec7f1bcefad3752bf1e5b0a1ee024325006be21292d47d80ea59');
assert.equal(hash(spec),'2e52036e3633544bf00d04033a41b2944cf339d58cd8171db853438c8f77e8b5');
const r=JSON.parse(spec);assert.equal(r.mountAllowed,false);assert.equal(r.oldWallSelector,'weiyang-lower-sealed-outer-bulkhead');
assert.equal(input.readUInt32LE(0),0x46546c67);assert.equal(input.readUInt32LE(4),2);assert.equal(input.readUInt32LE(8),input.length);assert.equal(input.readUInt32LE(16),0x4e4f534a);
const oldLength=input.readUInt32LE(12),doc=JSON.parse(input.toString('utf8',20,20+oldLength)),rest=input.subarray(20+oldLength);
const reachable=d=>{const seen=new Set();function visit(i){assert(Number.isSafeInteger(i)&&d.nodes[i]);if(seen.has(i))return;seen.add(i);for(const k of d.nodes[i].children??[])visit(k);}
 for(const k of d.scenes[d.scene??0].nodes)visit(k);return seen;};
const before=reachable(doc),remove=[...before].filter(i=>doc.nodes[i].name===r.oldWallSelector);
assert.deepEqual(remove,[10,81],'only the two duplicated references to the exact original sealed north bulkhead');
for(const i of remove){const n=doc.nodes[i];assert.deepEqual(n.translation,[2.4492935982947065e-15,-4.4,-40]);assert.deepEqual(n.rotation,[0,1,0,6.123233995736766e-17]);assert.equal(n.mesh,8);assert.equal(n.children,undefined);}
assert.deepEqual(doc.nodes[1].children.filter(i=>remove.includes(i)),[10]);
assert.deepEqual(doc.nodes[0].children.filter(i=>remove.includes(i)),[81]);
for(const i of [0,1])doc.nodes[i].children=doc.nodes[i].children.filter(k=>!remove.includes(k));
const after=reachable(doc);assert.deepEqual([...before].filter(i=>!after.has(i)),remove);
assert([...after].some(i=>doc.nodes[i].name==='weiyang-lower-sealed-bulkhead-stile'));
const json=Buffer.from(JSON.stringify(doc)),len=(json.length+3)&~3,padded=Buffer.alloc(len,0x20);json.copy(padded);
const header=Buffer.alloc(20);header.writeUInt32LE(0x46546c67,0);header.writeUInt32LE(2,4);header.writeUInt32LE(20+len+rest.length,8);header.writeUInt32LE(len,12);header.writeUInt32LE(0x4e4f534a,16);
const output=Buffer.concat([header,padded,rest]);assert.equal(hash(output.subarray(20+len)),hash(rest),'preserve all source buffer bytes');
const receipt={schemaVersion:1,candidateOnly:true,mountAllowed:false,source:{uri:'/models/world-v4/weiyang/original-ring-v1/lower.glb',bytes:input.length,sha256:hash(input)},review:{path:review,sha256:hash(spec)},derived:{uri:'/models/world-v4/weiyang/original-ring-d07-candidate-r1/lower.glb',bytes:output.length,sha256:hash(output)},excludedNodeRefs:remove,excludedName:r.oldWallSelector,unchangedBinSha256:hash(rest),sourceReachableNodes:before.size,derivedReachableNodes:after.size,scope:'canonical lower ring V only; original stiles and all other reachable geometry retained; no service cap removal, support, pressure, occupancy, mount or travel permission'};
const meta=Buffer.from(JSON.stringify(receipt,null,2)+'\n');
if(process.argv.includes('--check')){assert.deepEqual(read(target),output);assert.deepEqual(read(manifest),meta);}
else{mkdirSync(dirname(resolve(root,target)),{recursive:true});writeFileSync(resolve(root,target),output);writeFileSync(resolve(root,manifest),meta);}
console.log(JSON.stringify(receipt));