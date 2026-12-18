/** Read-only R30 gap audit: no output files, GPU, authority or support edits.
 * node --import tsx tools/asset-pipeline/import-source/legacy-mine-gallery-gap-audit.mts */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {Group} from 'three';
import {mountR30MainGallery} from '../../voxel-tavern/town-blockout/town-c-r30-main-gallery';
import {undergroundMineSpec} from '../../voxel-tavern/town-blockout/underground-domain-host';
import {createUndergroundMineLayout} from '../../../src/shared/underground-mine-layout';
import {createOriginalMineReturnLink,spec} from '../../../src/client/engine/physics/original-mine-return-link';
import {verifyOriginalReturnRoom} from '../../../src/client/engine/physics/original-return-room';
import {originalMineFrontier} from '../../../src/client/engine/physics/original-mine-frontier';
import {originalCrystalMouthMineSHA} from '../../../src/client/engine/world/original-crystal-mine-mouth';
import {workfaceVisual,waterlineVisual} from '../../../src/shared/original-workface-pins';

const release='dbd2c6e018a0fa989d333f3818a748050cdfc37b';
for(const p of ['tools/voxel-tavern/town-blockout/town-c-r30-main-gallery.ts',
 'tools/voxel-tavern/town-blockout/town-c-r30-camp-art.ts','src/shared/underground-mine-layout.ts']){
 const git=(args:string[])=>execFileSync('git',args,{encoding:'utf8'}).trim();
 assert.equal(git(['hash-object',p]),git(['rev-parse',release+':'+p]),'original gallery source drift: '+p);
}
assert.deepEqual(spec,undergroundMineSpec,'A and B original passage geometry still agree');
const sameLayout=createUndergroundMineLayout(spec),gallery=mountR30MainGallery(new Group(),sameLayout);
try{
 const ranges=[workfaceVisual,waterlineVisual].map(pin=>{
  const bytes=readFileSync('public'+pin.uri);
  assert.equal(createHash('sha256').update(bytes).digest('hex'),pin.sha256);
  const j=JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)));
  const galleryNodes=j.nodes.filter((n:any)=>n.name?.startsWith('r30-main-gallery/'));
  const bounds=galleryNodes.map((n:any)=>j.accessors[n.extensions.EXT_mesh_gpu_instancing.attributes.TRANSLATION]);
  assert(bounds.length>0&&bounds.every((a:any)=>a.type==='VEC3'&&a.min&&a.max));
  return {uri:pin.uri,sha256:pin.sha256,groups:galleryNodes.length,instances:bounds.reduce((sum:number,a:any)=>sum+a.count,0),
   minZ:Math.min(...bounds.map((a:any)=>a.min[2])),maxZ:Math.max(...bounds.map((a:any)=>a.max[2]))};
 });
 const firstPinnedZ=Math.min(...ranges.map(r=>r.minZ));
 assert(firstPinnedZ>30.4);
 const policy=await verifyOriginalReturnRoom(Uint8Array.from(readFileSync('assets-source/world-v4/legacy/runtime/c-original-return-room-policy-r1.json')).buffer);
 const link=createOriginalMineReturnLink(policy,'qa-gallery-gap',undefined,undefined,originalMineFrontier(originalCrystalMouthMineSHA));
 const scope=gallery.frames.filter(z=>z<firstPinnedZ);
 const samples=scope.map(z=>{
  let checked=0,bAllowed=0,originalBlocksAtBAllowed=0;
  const witnesses:{x:number;z:number;floor:number}[]=[];
  for(let i=-40;i<=40;i++)for(let k=-9;k<=9;k++){
   const x=i*.05,d=z+k*.05;checked++;
   const p=link.samplePassage(x,d,.27,1.8);if(!p)continue;
   bAllowed++;
   if(gallery.blocks(x,d,p.floor,.27,1.8)){
    originalBlocksAtBAllowed++;
    if(witnesses.length<4)witnesses.push({x,z:d,floor:p.floor});
   }
  }
  return {z,checked,bAllowed,originalBlocksAtBAllowed,witnesses};
 });
 console.log(JSON.stringify({kind:'source-only',release,ranges,firstMissingFrames:scope,samples,
  caveat:'No live game or collider admission. A zero-contact scan does not certify a visible path through an unowned B section.'}));
}finally{gallery.dispose();}
