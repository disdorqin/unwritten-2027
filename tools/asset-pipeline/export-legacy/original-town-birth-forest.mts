/** CPU-only extraction of the original forest banks in the birth north camera. */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {gzipSync} from 'node:zlib';
import {Color,Group,InstancedMesh,Matrix4} from 'three';
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js';
import './b-legacy-common.mjs'; // shared headless binary FileReader
import {createTerrainGrid} from '../../voxel-tavern/town-blockout/terrain';
import {createTownRailway} from '../../voxel-tavern/town-blockout/town-railway';
import {buildPineCamp} from '../../voxel-tavern/town-blockout/town-pine-camp';
import {addScenery} from '../../voxel-tavern/town-blockout/scenery';
import {addDistrictHousing} from '../../voxel-tavern/town-blockout/district-layout';
import {addStreetscape} from '../../voxel-tavern/town-blockout/streetscape';
import {addForestDensity,originalTavernForecourtReserve} from '../../voxel-tavern/town-blockout/forest-density';
import {extensionRoadClearance,extensionStreetClearance} from '../../voxel-tavern/town-blockout/town-extension';
import {mascotPatrolKeepClear} from '../../voxel-tavern/town-blockout/mascot-patrol-sites';

const sha=(data:Buffer)=>createHash('sha256').update(data).digest('hex');
const cells={west:new Set(['1,2','1,3']),east:new Set(['3,2','3,3'])};
type Side=keyof typeof cells;
function authoredForest(canonical:boolean,forecourt=canonical){
  const grid=createTerrainGrid(),rail=createTownRailway(grid,()=>0),landscape=new Group();
  const pine=buildPineCamp(grid);
  const old=Object.getOwnPropertyDescriptor(globalThis,'document');
  Object.defineProperty(globalThis,'document',{configurable:true,value:{
    createElement:()=>({getContext:()=>({createRadialGradient:()=>({addColorStop(){}}),
      fillRect(){},strokeRect(){},fillText(){},drawImage(){}})}),
  }});
  let scenery:ReturnType<typeof addScenery>;
  try{scenery=addScenery(landscape,grid,pine.keepClear);}
  finally{if(old)Object.defineProperty(globalThis,'document',old);else Reflect.deleteProperty(globalThis,'document');}
  // Counterfactual uses A's original lot and removes B's added mascot reserve.
  // All called seed/terrain/rail/pine/scenery/streetscape algorithms are A-identical.
  const relocations=canonical?undefined:new Map([['70:229',[70,229] as const]]);
  const districts=addDistrictHousing(landscape,grid,scenery.placementBlocked,rail.keepClear,undefined,relocations);
  const streets=addStreetscape(landscape,grid,(e,n,r)=>districts.keepClear(e,n,r)||extensionRoadClearance(e,n,r)||pine.keepClear(e,n,r));
  const forest=addForestDensity(landscape,grid,(e,n,r)=>districts.keepClear(e,n,r)||streets.occupied(e,n,r)||pine.keepClear(e,n,r),
    (e,n,r)=>extensionRoadClearance(e,n,r)||rail.keepClear(e,n,r)||extensionStreetClearance(e,n,r)||canonical&&mascotPatrolKeepClear(e,n,r)||forecourt&&originalTavernForecourtReserve(e,n));
  forest.setPanoramaAt(223,180);
  const wide=landscape.getObjectByName('Snow forest panorama');
  if(!wide?.visible)throw Error('expected authored birth panorama');
  return {wide,landscape,count:forest.count};
}

function select(parent:Group,wide:ReturnType<typeof authoredForest>['wide'],side:Side,wanted=cells[side]){
  const m=new Matrix4(),rgb=new Color();
  const counts:Record<string,number>={},matrices=createHash('sha256'),colors=createHash('sha256');
  for(const child of wide.children){
    const node=child as InstancedMesh;
    if(!node.isInstancedMesh)throw Error('expected source forest instancing');
    const keep:number[]=[];
    for(let i=0;i<node.count;i++){
      node.getMatrixAt(i,m);
      if(m.elements[0]===0&&m.elements[1]===0&&m.elements[2]===0)continue; // source hidden tier
      const cell=Math.floor(m.elements[12]!/96)+','+Math.floor(-m.elements[14]!/96);
      if(wanted.has(cell))keep.push(i);
    }
    if(!keep.length)continue;
    const out=new InstancedMesh(node.geometry,node.material,keep.length);out.name=side+' '+node.name;
    keep.forEach((idx,i)=>{
      node.getMatrixAt(idx,m);node.getColorAt(idx,rgb);
      out.setMatrixAt(i,m);out.setColorAt(i,rgb);
      matrices.update(Buffer.from(Float32Array.from(m.elements).buffer));
      colors.update(Buffer.from(Float32Array.of(rgb.r,rgb.g,rgb.b).buffer));
    });
    counts[node.name]=out.count;
    out.computeBoundingSphere();parent.add(out);
  }
  return {counts,matrices:matrices.digest('hex'),colors:colors.digest('hex')};
}

async function buildCellAssets(write:boolean,repairTavern=false){
  const b=authoredForest(true),pack=[];
  const path='public/models/world-v4/legacy/original-town-birth-forest-cells';
  const encode=async(owner:Group,name:string)=>{
    const bytes=Buffer.from(await new GLTFExporter().parseAsync(owner,{binary:true}) as ArrayBuffer);
    const doc=JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)).toString());
    const instances:number[]=doc.nodes.filter((n:any)=>n.mesh!==undefined).map((n:any)=>{
      const attrs=n.extensions?.EXT_mesh_gpu_instancing?.attributes;
      if(!attrs||attrs._COLOR_0===undefined)throw Error('cell lost original forest instance colors');
      return doc.accessors[attrs._COLOR_0].count;
    });
    const entry={uri:path.slice(6)+'/'+name+'.glb',bytes:bytes.length,sha256:sha(bytes),gzip:gzipSync(bytes).length,instances};
    pack.push({file:path+'/'+name+'.glb',bytes});
    return entry;
  };
  const compiled=[];
  for(const side of ['west','east'] as const)for(const id of cells[side]){
    const [x,n]=id.split(',').map(Number);
    const name=side+'-'+x+'-'+n;
    const detail=b.landscape.getObjectByName('Forest detailed cell ['+id+']') as Group|undefined;
    if(!detail?.isGroup||!detail.children.length)throw Error('original detailed forest cell missing: '+id);
    const wide=new Group(),near=new Group();
    wide.name='Original wide bank cell '+id;near.name='Original detailed bank cell '+id;
    select(wide,b.wide,side,new Set([id]));
    const copy=detail.clone(true);copy.visible=true;near.add(copy);
    const farPin=await encode(wide,name+'-wide'),nearPin=await encode(near,name+'-detail');
    assert.deepEqual(farPin.instances,nearPin.instances);
    compiled.push({id,side,x,n,far:farPin,near:nearPin});
  }
  const manifest={cellSizeM:96,nearBelowM:14,wideAboveM:26,sourceRevision:'f070aa92b357ef4ce3db797404ece5d27d3f6815',
    sourceA:'dbd2c6e018a0fa989d333f3818a748050cdfc37b',sourceBuilder:'tools/voxel-tavern/town-blockout/forest-density.ts',
    authorityInput:'tools/voxel-tavern/town-blockout/mounted-presence-cable-policy.ts',cells:compiled};
  if(write){
    mkdirSync(path,{recursive:true});
    for(const asset of pack)writeFileSync(asset.file,asset.bytes,{flag:'wx'});
    writeFileSync('src/client/engine/world/original-town-birth-forest-cells-pin.json',JSON.stringify(manifest,null,2)+'\n',{flag:'wx'});
  }
  if(repairTavern){
    const meta='src/client/engine/world/original-town-birth-forest-cells-pin.json';
    const before=JSON.parse(readFileSync(meta,'utf8')) as typeof manifest;
    const files=new Map(pack.map(p=>['/'+p.file.slice(7),p]));
    const updates=[];
    for(const cell of manifest.cells){
      const previous=before.cells.find(c=>c.id===cell.id)!;
      for(const tier of ['near','far'] as const){
        const next=cell[tier],old=previous[tier],stored=files.get(old.uri)!;
        assert.equal(next.uri,old.uri);
        assert.equal(sha(readFileSync(stored.file)),old.sha256);
        if(cell.id!=='1,2'){assert.deepEqual(next,old);continue;}
        assert.deepEqual(next.instances,[...old.instances.slice(0,-1),old.instances.at(-1)!-2]);
        assert.notEqual(next.sha256,old.sha256);
        updates.push(stored);
      }
    }
    assert.equal(updates.length,2);
    for(const p of updates)writeFileSync(p.file,p.bytes);
    writeFileSync(meta,JSON.stringify(manifest,null,2)+'\n');
  }
  console.log(JSON.stringify(manifest));
}
if(process.argv.includes('--tavern-stone-attribution')){
 const matrix=new Matrix4();
 const expected=[159.83944702148438,-244.00747680664062];
 for(const [canonical,corrected] of [[false,false],[true,false],[true,true]]){
  const f=authoredForest(canonical,corrected),detail=f.landscape.getObjectByName('Forest detailed cell [1,2]')!;
  const nearby=[];
  for(const child of detail.children){
   const mesh=child as InstancedMesh;
   for(let i=0;i<mesh.count;i++){
    mesh.getMatrixAt(i,matrix);
    const p=matrix.elements;
    if(Math.hypot(p[12]!-expected[0]!,p[14]!-expected[1]!)>3)continue;
    nearby.push({name:mesh.name,index:i,position:[p[12],p[13],p[14]],radius:Math.hypot(p[0]!,p[1]!,p[2]!)});
   }
  }
  console.log(JSON.stringify({canonical,corrected,nearby}));
 }
}else if(process.argv.includes('--inspect-cells')||process.argv.includes('--write-cells')||process.argv.includes('--repair-tavern-cell')){
  await buildCellAssets(process.argv.includes('--write-cells'),process.argv.includes('--repair-tavern-cell'));
}else{
// This whole-panorama receipt is historical; per-cell output above includes the correction.
const a=authoredForest(false),b=authoredForest(true,false),candidate=new Group();
candidate.name='Original town birth forest banks';
const report={counterfactualA:{trees:a.count,west:select(new Group(),a.wide,'west'),east:select(new Group(),a.wide,'east')},
  canonicalB:{trees:b.count,west:select(candidate,b.wide,'west'),east:select(candidate,b.wide,'east')}};
const bytes=Buffer.from(await new GLTFExporter().parseAsync(candidate,{binary:true}) as ArrayBuffer);
const offset=bytes.readUInt32LE(12),doc=JSON.parse(bytes.subarray(20,20+offset).toString());
const nodes=doc.nodes.filter((node:Record<string,unknown>)=>node.mesh!==undefined);
if(nodes.length!==candidate.children.length||
   nodes.some((n:{extensions?:{EXT_mesh_gpu_instancing?:{attributes?:Record<string,number>}}})=>
     n.extensions?.EXT_mesh_gpu_instancing?.attributes?._COLOR_0===undefined))throw Error('forest lost original instanced colours');
const receipt={...report,candidate:{bytes:bytes.length,sha256:sha(bytes),nodes:nodes.length}};
if(process.argv.includes('--verify')){
  assert.deepEqual([a.count,b.count,nodes.length,bytes.length],[982,987,8,150668]);
  assert.equal(receipt.candidate.sha256,'3564950b359522b7f5eb2daaa29940da7c16ac8c230eb93e4a320a773a2f7f33');
  assert.equal(report.counterfactualA.west.matrices,'f0fcd22f429ec30faaa597a6e2f0d9cd1ad722b2bab2b2b7ee27fa2a9b37a104');
  assert.equal(report.counterfactualA.east.matrices,'6929fb9fa95bf509b2e9bb0c156a415141f165ed32468bee1ca729a0df57def0');
  assert.equal(report.canonicalB.west.matrices,'ffdfcc51ea7535730ba7034b4dc9aeafd5dd811164e55fd29b58e9ccee8e7907');
  assert.equal(report.canonicalB.east.matrices,'4fe4a50226f33d8ce9734a83adb3977ccdb936927d09448bd0c304828201dd00');
}
if(process.argv.includes('--emit-base64'))console.log(bytes.toString('base64'));
else console.log(JSON.stringify(receipt));
}
