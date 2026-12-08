/** Exact D2 four-sector final ground and authored A/B road treads.
 * Export the actual installed cut geometry, not the uncut height raster or
 * skyline. Static review selection only; all other props/authority stay HOLD.
 * Re-run without --write to verify every output byte against the source. */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {createTownD2R30ProductionHost} from '../../voxel-tavern/town-blockout/town-d2-r30-production-host.ts';
import {createA32SouthSectorInstaller} from '../../voxel-tavern/town-blockout/town-a32-south-installer.ts';
import {installWestSectorAsync,createEastSectorInstaller} from '../../voxel-tavern/town-blockout/town-d2-r30-sector-installers.ts';
import {retireA31LegacySectorOverlays} from '../../voxel-tavern/town-blockout/town-a31-summit-visual-ownership.ts';
import {parseCollisionSidecar,toSupportColliders} from '../../../src/client/engine/physics/collision-sidecar.ts';
const root='/models/world-v4/legacy/original-rear-ground-r1',dir='public'+root;
const sha=b=>createHash('sha256').update(b).digest('hex'),write=process.argv.includes('--write');
const save=(name,b)=>{if(write){mkdirSync(dir,{recursive:true});writeFileSync(dir+'/'+name,b)}else assert.deepEqual(readFileSync(dir+'/'+name),b);return {uri:root+'/'+name,sha256:sha(b),bytes:b.length}};
const json=x=>Buffer.from(JSON.stringify(x)+'\n');
const h=createTownD2R30ProductionHost({arrivalHeight:347,includeRopeway:false,deferDetails:true});
const original=h.tiles.map(t=>t.geometry);
const anchor=[300,676,0],identity={position:anchor,rotation:[0,0,0,1],scale:[1,1,1]};
function pack(mesh,id,kind){
 const g=mesh.geometry,attrs={},accessors=[],views=[],parts=[];let offset=0;
 for(let n=mesh;n&&n!==h.group;n=n.parent){assert(n.position.lengthSq()===0&&n.quaternion.x===0&&n.quaternion.y===0&&n.quaternion.z===0&&n.quaternion.w===1&&n.scale.x===1&&n.scale.y===1&&n.scale.z===1,'unexpected source transform '+n.name)}
 const p=g.getAttribute('position'),v=[],triangles=[],bounds={min:[Infinity,Infinity,Infinity],max:[-Infinity,-Infinity,-Infinity]};
 for(let i=0;i<p.count;i++){
  const a=[p.getX(i),p.getY(i),p.getZ(i)];v.push(a);
  const enh=[a[0]+300,-a[2]+676,a[1]];
  for(let k=0;k<3;k++){bounds.min[k]=Math.min(bounds.min[k],enh[k]);bounds.max[k]=Math.max(bounds.max[k],enh[k])}
 }
 function push(data,target){
  const padding=(4-offset%4)%4;if(padding){parts.push(Buffer.alloc(padding));offset+=padding}
  const i=views.length;views.push({buffer:0,byteOffset:offset,byteLength:data.length,target});parts.push(data);offset+=data.length;return i;
 }
 for(const [name,semantic] of [['position','POSITION'],['normal','NORMAL'],['color','COLOR_0'],['uv','TEXCOORD_0']]){
  const a=g.getAttribute(name);if(!a)continue;
  assert(a.array instanceof Float32Array&&a.count===p.count&&a.itemSize>=2&&a.itemSize<=4);
  const b=Buffer.from(a.array.buffer,a.array.byteOffset,a.array.byteLength),min=Array(a.itemSize).fill(Infinity),max=Array(a.itemSize).fill(-Infinity);
  for(let i=0;i<a.array.length;i++){const k=i%a.itemSize;min[k]=Math.min(min[k],a.array[i]);max[k]=Math.max(max[k],a.array[i]);}
  attrs[semantic]=accessors.length;accessors.push({bufferView:push(b,34962),componentType:5126,count:a.count,type:'VEC'+a.itemSize,...(name==='position'?{min,max}:{})});
 }
 const indices=Array.from({length:g.index?.count??p.count},(_,i)=>g.index?g.index.getX(i):i);
 assert(indices.length%3===0&&indices.every(i=>Number.isInteger(i)&&i>=0&&i<p.count));
 const idx=p.count<=65536?Uint16Array.from(indices):Uint32Array.from(indices);
 const index=accessors.length;accessors.push({bufferView:push(Buffer.from(idx.buffer),34963),componentType:idx.BYTES_PER_ELEMENT===2?5123:5125,count:idx.length,type:'SCALAR'});
 for(let i=0;i<indices.length;i+=3)triangles.push(indices.slice(i,i+3));
 assert(!Array.isArray(mesh.material)&&mesh.material.type==='MeshLambertMaterial'&&!mesh.material.map,'unexpected material '+mesh.name);
 const m=mesh.material,material={pbrMetallicRoughness:{baseColorFactor:[m.color.r,m.color.g,m.color.b,m.opacity],metallicFactor:0,roughnessFactor:1},doubleSided:m.side===2};
 const data=Buffer.concat(parts),j=json({asset:{version:'2.0',generator:'UNWRITTEN D2 installed geometry capture'},scene:0,scenes:[{nodes:[0]}],nodes:[{name:mesh.name,mesh:0}],meshes:[{primitives:[{mode:4,attributes:attrs,indices:index,material:0}]}],materials:[material],accessors,bufferViews:views,buffers:[{byteLength:data.length}]});
 const jp=Buffer.concat([j,Buffer.alloc((4-j.length%4)%4,32)]),bp=Buffer.concat([data,Buffer.alloc((4-data.length%4)%4)]),out=Buffer.alloc(28+jp.length+bp.length);
 out.write('glTF');out.writeUInt32LE(2,4);out.writeUInt32LE(out.length,8);out.writeUInt32LE(jp.length,12);out.writeUInt32LE(0x4e4f534a,16);jp.copy(out,20);out.writeUInt32LE(bp.length,20+jp.length);out.writeUInt32LE(0x004e4942,24+jp.length);bp.copy(out,28+jp.length);
 const visual=save(id+'.glb',out);
 const assetId='uw.summit.original-rear-ground.'+id,chunkId='original-rear-ground/'+id;
 // Preserve every actual indexed face. Existing triangle provider excludes
 // vertical/degenerate faces from walking, not from the visual stream.
 const raw={schemaVersion:2,assetId,source:'installed D2 '+mesh.name,frame:{space:'instance-local',axes:'THREE'},floors:[],colliders:[],surfaces:[{id:'exact-'+kind,vertices:v,triangles}]};
 const collision=save(id+'.collision.json',json(raw));
 const asset={assetId,revision:visual.sha256.slice(0,16),kind:'fixed-static',visual:{materialFamily:'original-lambert-vertex-color',lods:[{level:0,uri:visual.uri,byteLength:visual.bytes,sha256:visual.sha256}]},collision:{uri:collision.uri,supportRequired:true,byteLength:collision.bytes,sha256:collision.sha256}};
 const chunk={chunkId,domainId:'summit',bounds,assets:[asset],instances:[{instanceId:assetId+'.i01',assetId,domainId:'summit',chunkId,transform:identity}]};
 const s=toSupportColliders(parseCollisionSidecar(raw,assetId),assetId+'.i01',identity,{domainId:'summit'}).surfaces[0];
 assert(s);
 let samples=0,maxSurfaceDrift=0,unsupported=0;
 for(let i=0;i<triangles.length;i+=13){
  const [a,b,c]=triangles[i].map(k=>v[k]),e=(a[0]+b[0]+c[0])/3,n=-(a[2]+b[2]+c[2])/3,y=(a[1]+b[1]+c[1])/3;
  const area=(b[0]-a[0])*(c[2]-a[2])-(c[0]-a[0])*(b[2]-a[2]);
  if(Math.abs(area)<1e-7)continue;
  const q=s.sample(e+300,n+676);assert(q&&Math.abs(q.heightH-y)<.005,'export triangle mismatch '+id);
  const old=kind==='terrain'?h.surfaceAt(e,n):h.supportAt(e,n);
  if(old===undefined)unsupported++;else maxSurfaceDrift=Math.max(maxSurfaceDrift,Math.abs(old-y));
  samples++;
 }
 return {chunk,pins:[visual,collision],row:{id,kind,name:mesh.name,vertices:p.count,triangles:triangles.length,samples,unsupported,maxSurfaceDrift}};
}
try{
 for(const name of h.pendingDetails())h.mountDetails(name);
 h.install('A',createA32SouthSectorInstaller());
 await h.installAsync('B',(p,valid)=>installWestSectorAsync(p,{valid,yieldTask:async()=>{}}));
 h.install('C2',createEastSectorInstaller());
 const pruning=retireA31LegacySectorOverlays(h.group),seam=h.certifySeamCrossing(),audit=h.sectorLiveCheck();
 assert(audit.ready&&seam.open);
 const selected=h.tiles.map((m,i)=>({m,id:'tile-'+String(i).padStart(3,'0'),kind:'terrain',cut:m.geometry!==original[i]}));
 for(const sector of ['night-a-south-sector','night-b-west-sector']){
  const group=h.group.getObjectByName(sector);assert(group);
  let i=0;group.traverse(m=>{if(m.isMesh&&!m.isInstancedMesh&&(/south-earthworks:.*:tread$|west-road-.*-tread$/.test(m.name)))selected.push({m,id:(sector.includes('south')?'south-tread-':'west-tread-')+String(i++).padStart(3,'0'),kind:'tread',cut:false})});
  assert(i>0,'no original tread in '+sector);
 }
 const chunks=[],pins=[],rows=[];
 for(const s of selected){const a=pack(s.m,s.id,s.kind);chunks.push(a.chunk);pins.push(...a.pins);rows.push({...a.row,cut:s.cut});}
 const sharedAssets={},sharedAssetDigests={};
 const compiled=chunks.map(({assets,...c})=>{for(const a of assets){sharedAssets[a.assetId]=a;sharedAssetDigests[a.assetId]=sha(json(a));}return {...c,assetIds:assets.map(a=>a.assetId)}});
 const registry=save('registry.json',json({schemaVersion:1,domainId:'summit',chunks:compiled,sharedAssets,sharedAssetDigests}));
 const envelope=save('envelope.json',json({schemaVersion:1,selectionId:'original-rear-ground-r1',candidateOnly:true,authority:'none',scope:'indexed-review-only',entryAllowed:false,openApertures:false,registryUri:registry.uri,registrySha256:registry.sha256,registryBytes:registry.bytes,chunkIds:compiled.map(c=>c.chunkId),domains:['summit'],counts:{chunks:compiled.length,instances:compiled.length,assets:compiled.length,resources:pins.length},resources:pins.map(p=>({...p,kind:p.uri.endsWith('.glb')?'V':'S'}))}));
 const sourcePaths=['tools/voxel-tavern/town-blockout/town-d2-r30-production-host.ts','tools/voxel-tavern/town-blockout/town-d2-r30-assembly.ts','tools/voxel-tavern/town-blockout/town-a32-south-installer.ts','tools/voxel-tavern/town-blockout/town-d2-r30-sector-installers.ts','tools/voxel-tavern/town-blockout/town-night-a-summit-production.ts','tools/voxel-tavern/town-blockout/town-night-b-summit-west-production.ts','tools/voxel-tavern/town-blockout/town-a31-summit-visual-ownership.ts','LICENSE'];
 const sources=sourcePaths.map(path=>({path,gitBlob:execFileSync('git',['hash-object',path],{encoding:'utf8'}).trim()}));
 const totals=rows.reduce((a,r)=>({vertices:a.vertices+r.vertices,triangles:a.triangles+r.triangles,samples:a.samples+r.samples,unsupported:a.unsupported+r.unsupported,maxSurfaceDrift:Math.max(a.maxSurfaceDrift,r.maxSurfaceDrift)}),{vertices:0,triangles:0,samples:0,unsupported:0,maxSurfaceDrift:0});
 const manifest=save('review.json',json({schemaVersion:1,selectionId:'original-rear-ground-r1',candidateOnly:true,mountAllowed:false,entryAllowed:false,authority:'none',license:'MIT',q1:'0e69b0b8facb5d2d04aa2f31f3e94d663804b82e',sourceTree:execFileSync('git',['rev-parse','0ffd146e6'],{encoding:'utf8'}).trim(),sources,anchor,registry,envelope,pins,rows,totals,seam,pruning:{roadTriangles:pruning.removedTrailTriangles,forestInstances:pruning.removedForestInstances},pending:['all remaining sector decks and original obstacles/props','front terrace/station/fence and full seam V/S','GPU pixel and Host traversal']}));
 console.log(JSON.stringify({manifest,registry,envelope,tiles:h.tiles.length,cut:rows.filter(r=>r.cut).length,treads:rows.filter(r=>r.kind==='tread').length,totals,seam:seam.band,visualBytes:pins.filter(p=>p.uri.endsWith('.glb')).reduce((n,p)=>n+p.bytes,0),supportBytes:pins.filter(p=>p.uri.endsWith('.json')).reduce((n,p)=>n+p.bytes,0)}));
}finally{h.dispose()}
