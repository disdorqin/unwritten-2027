import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {DoubleSide,Mesh,Raycaster,Vector3} from 'three';
function geometryOnly(bytes){
 const n=bytes.readUInt32LE(12),doc=JSON.parse(bytes.toString('utf8',20,20+n));
 const strip=o=>{if(o&&typeof o==='object')for(const k of Object.keys(o)){if(/texture$/i.test(k))delete o[k];else strip(o[k]);}};
 strip(doc.materials);delete doc.images;delete doc.textures;
 const text=Buffer.from(JSON.stringify(doc)),len=(text.length+3)&~3,buf=Buffer.alloc(len,32);text.copy(buf);
 const rest=bytes.subarray(20+n),h=Buffer.alloc(20);h.writeUInt32LE(0x46546c67,0);h.writeUInt32LE(2,4);h.writeUInt32LE(20+len+rest.length,8);h.writeUInt32LE(len,12);h.writeUInt32LE(0x4e4f534a,16);
 return Uint8Array.from(Buffer.concat([h,buf,rest])).buffer;
}
const load=async p=>{const root=(await new GLTFLoader().parseAsync(geometryOnly(readFileSync(p)),'' )).scene;root.traverse(o=>{if(o instanceof Mesh)for(const m of Array.isArray(o.material)?o.material:[o.material])m.side=DoubleSide;});root.updateMatrixWorld(true);return root;};
const ray=(root,x)=>new Raycaster(new Vector3(x,-4.4,-39.5),new Vector3(0,0,-1),0,1.25).intersectObject(root,true);
test('native ring candidate retains source binary, opens only reviewed north aperture and keeps original source closed',async()=>{
 execFileSync(process.execPath,['tools/asset-pipeline/export-legacy/export-d07-lower-ring-candidate.mjs','--check']);
 const orig=await load('public/models/world-v4/weiyang/original-ring-v1/lower.glb'),candidate=await load('public/models/world-v4/weiyang/original-ring-d07-candidate-r1/lower.glb');
 for(const x of [-.3,0,.3]){
  const hit=ray(orig,x);assert(hit.some(p=>p.object.name==='weiyang-lower-sealed-outer-bulkhead'),'source must retain real named obstructing wall');
  assert.equal(ray(candidate,x).length,0,'exact candidate north opening must not retain hidden wall');
 }
 let stile=0;candidate.traverse(o=>{if(o.name==='weiyang-lower-sealed-bulkhead-stile')stile++;});
 assert(stile>0,'retain original stiles');
});