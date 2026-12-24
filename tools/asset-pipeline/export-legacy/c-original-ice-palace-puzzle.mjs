// The old forecourt GLB already includes original pressure plate, snow blocks,
// key and gate. Split only the exact three authored GPU instances into three
// separately addressable nodes; original meshes/materials and BIN untouched.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {icePalaceForecourtGrotto} from '../../voxel-tavern/town-blockout/ice-palace-forecourt.ts';
import {icePalaceInteriorAnchors,icePalaceDoorBounds} from '../../voxel-tavern/town-blockout/ice-palace-expansion.ts';
import {icePalaceOriginENH} from '../../../src/shared/ice-palace-rites.ts';
import {palaceBlockPushScale} from '../../voxel-tavern/town-blockout/ice-palace-puzzles.ts';
const sha=b=>createHash('sha256').update(b).digest('hex');
const original='assets-source/world-v4/legacy/glb/uw.mirror-lake.ice-palace.forecourt.01.glb';
const b=readFileSync(original);assert.equal(sha(b),'8791904ee328b94e4fb21d3f64626ba4b0c47a765fc656e3e0af6374dc09d08d');
const n=b.readUInt32LE(12),j=JSON.parse(b.subarray(20,20+n)),bin=b.subarray(20+n+8);
assert.equal(b.readUInt32LE(20+n+4),0x004e4942);
const index=j.nodes.findIndex(x=>x.name==='迷宫雪块'),node=j.nodes[index],a=node.extensions.EXT_mesh_gpu_instancing.attributes;
function accessor(i,width){
 const v=j.accessors[i],view=j.bufferViews[v.bufferView];assert.equal(v.componentType,5126);assert.equal(v.count,3);
 assert.equal(view.buffer,0);assert.equal(view.byteStride??width*4,width*4);
 const off=(v.byteOffset??0)+(view.byteOffset??0);
 return Array.from({length:3},(_,r)=>Array.from({length:width},(_,c)=>bin.readFloatLE(off+(r*width+c)*4)));
}
const t=accessor(a.TRANSLATION,3),r=accessor(a.ROTATION,4),s=accessor(a.SCALE,3);
const [E,N,H]=icePalaceOriginENH,world=([x,y,z])=>({east:E+x,north:N-z,height:H+y});
const box=b=>({min:[E+b.min[0],N-b.max[2],H+b.min[1]],max:[E+b.max[0],N-b.min[2],H+b.max[1]]});
const blocks=icePalaceForecourtGrotto.blocks.map((q,i)=>{
 assert(Math.abs(t[i][0]-q.home[0])<1e-5&&Math.abs(t[i][1]-.6)<1e-6&&Math.abs(t[i][2]-(q.home[2]-19))<1e-5);
 assert(s[i].every(x=>Math.abs(x-1.2)<1e-6));
 const name='original-ice-palace-block-'+i;return {name,home:world(q.home),target:world(q.target),sourceTranslation:t[i],sourceRotation:r[i],sourceScale:s[i]};
});
const children=blocks.map((block,i)=>{const k=j.nodes.length;j.nodes.push({name:block.name,mesh:node.mesh,translation:t[i],rotation:r[i],scale:s[i]});return k;});
j.nodes[index]={name:node.name,children};
const json0=Buffer.from(JSON.stringify(j)),padded=Buffer.concat([json0,Buffer.alloc((4-json0.length%4)%4,0x20)]);
const head=Buffer.alloc(20);head.writeUInt32LE(0x46546c67,0);head.writeUInt32LE(2,4);head.writeUInt32LE(20+padded.length+8+bin.length,8);head.writeUInt32LE(padded.length,12);head.writeUInt32LE(0x4e4f534a,16);
const out=Buffer.concat([head,padded,b.subarray(20+n,20+n+8),bin]);
const root='public/models/world-v4/legacy/original-ice-palace-core-r1/',uri='/models/world-v4/legacy/original-ice-palace-core-r1/forecourt-dynamic.glb';
const manifest={schemaVersion:1,originalForecourtSha256:sha(b),originalBinSha256:sha(bin),visual:{uri,sha256:sha(out),bytes:out.length},plate:world(icePalaceForecourtGrotto.plate),key:world(icePalaceForecourtGrotto.key),throne:world(icePalaceInteriorAnchors.throneDoor),blocks,doors:{grotto:box(icePalaceForecourtGrotto.door),...Object.fromEntries(Object.entries(icePalaceDoorBounds).map(([k,v])=>[k,box(v)]))},pressureRadius:.55,plateReleaseMs:1500,pushSpeed:7.5*palaceBlockPushScale,blockHalfWidth:.6,bodyRadius:.27,scope:'exact original 3.6 source positions and existing forecourt V BIN. No state or gameplay grant.'};
const text=Buffer.from(JSON.stringify(manifest,null,2)+'\n');
mkdirSync(root,{recursive:true});
for(const [path,v] of [[root+'forecourt-dynamic.glb',out],['src/shared/original-ice-palace-puzzle-pin.json',text]]){if(process.argv.includes('--check'))assert.deepEqual(readFileSync(path),v);else writeFileSync(path,v);}
console.log(JSON.stringify({visual:manifest.visual,plate:manifest.plate,key:manifest.key,throne:manifest.throne,blocks:blocks.map(x=>({home:x.home,target:x.target})),binUnchanged:true}));
