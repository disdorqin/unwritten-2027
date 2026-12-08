/** Detached original entry dressing: actual source render geometry and
 * authored blockers. Audit the original north wall, but HOLD its invalid pier.
 * No traversal grant. */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {Matrix4,Vector3,Color} from 'three';
import {createTownD2R30ProductionHost} from '../../voxel-tavern/town-blockout/town-d2-r30-production-host.ts';
import {createA32SouthSectorInstaller} from '../../voxel-tavern/town-blockout/town-a32-south-installer.ts';
import {mountSouthEntry} from '../../voxel-tavern/town-blockout/town-night-a-summit-entry.ts';
import {parseCollisionSidecar,toSupportColliders} from '../../../src/client/engine/physics/collision-sidecar.ts';
import {SupportIndex} from '../../../src/client/engine/physics/support.ts';
const northWallR2=process.argv.includes('--north-wall-r2');
const selectionId=northWallR2?'original-rear-northwall-r2':'original-rear-entry-northwall-r1';
const root='/models/world-v4/legacy/'+selectionId,dir='public'+root;
const sha=b=>createHash('sha256').update(b).digest('hex'),write=process.argv.includes('--write'),json=x=>Buffer.from(JSON.stringify(x)+'\n');
const save=(name,b)=>{if(write){mkdirSync(dir,{recursive:true});writeFileSync(dir+'/'+name,b)}else assert.deepEqual(readFileSync(dir+'/'+name),b);return {uri:root+'/'+name,sha256:sha(b),bytes:b.length}};
const transform={position:[300,676,0],rotation:[0,0,0,1],scale:[1,1,1]};
function glb(group,id){
 const accessors=[],bufferViews=[],parts=[],materials=[],meshes=[],nodes=[],matKeys=new Map(),geometryCache=new Map();let offset=0,triangles=0,vertices=0,sourceMeshes=0;
 const bounds={min:[Infinity,Infinity,Infinity],max:[-Infinity,-Infinity,-Infinity]};
 function push(b,target){const pad=(4-offset%4)%4;if(pad){parts.push(Buffer.alloc(pad));offset+=pad}const i=bufferViews.length;bufferViews.push({buffer:0,byteOffset:offset,byteLength:b.length,target});parts.push(b);offset+=b.length;return i}
 function geom(g){
  if(geometryCache.has(g))return geometryCache.get(g);
  const attributes={},p=g.getAttribute('position');assert(p&&p.itemSize===3);
  for(const [name,semantic] of [['position','POSITION'],['normal','NORMAL'],['color','COLOR_0'],['uv','TEXCOORD_0']]){
   const a=g.getAttribute(name);if(!a)continue;assert(a.array instanceof Float32Array&&a.count===p.count&&!a.normalized);
   const min=Array(a.itemSize).fill(Infinity),max=Array(a.itemSize).fill(-Infinity);
   for(let i=0;i<a.array.length;i++){const k=i%a.itemSize;min[k]=Math.min(min[k],a.array[i]);max[k]=Math.max(max[k],a.array[i])}
   attributes[semantic]=accessors.length;accessors.push({bufferView:push(Buffer.from(a.array.buffer,a.array.byteOffset,a.array.byteLength),34962),componentType:5126,count:a.count,type:'VEC'+a.itemSize,...(name==='position'?{min,max}:{})});
  }
  const idx=Array.from({length:g.index?.count??p.count},(_,i)=>g.index?g.index.getX(i):i);assert(idx.length%3===0&&idx.every(i=>Number.isInteger(i)&&i>=0&&i<p.count));
  const a=p.count<=65536?Uint16Array.from(idx):Uint32Array.from(idx),indices=accessors.length;accessors.push({bufferView:push(Buffer.from(a.buffer),34963),componentType:a.BYTES_PER_ELEMENT===2?5123:5125,count:a.length,type:'SCALAR'});
  const out={attributes,indices,faces:idx.length/3,p,byMat:new Map()};geometryCache.set(g,out);return out;
 }
 function material(m,tint){
  assert(!Array.isArray(m)&&['MeshLambertMaterial','MeshStandardMaterial'].includes(m.type)&&!m.map&&!m.normalMap&&!m.alphaMap);
  const c=m.color.clone();if(tint)c.multiply(tint);
  const out={pbrMetallicRoughness:{baseColorFactor:[c.r,c.g,c.b,m.opacity],metallicFactor:m.metalness??0,roughnessFactor:m.roughness??1},doubleSided:m.side===2,...(m.emissive?{emissiveFactor:m.emissive.toArray().map(x=>x*m.emissiveIntensity)}:{}),...(m.transparent?{alphaMode:'BLEND'}:{})};
  const key=JSON.stringify(out);if(!matKeys.has(key)){matKeys.set(key,materials.length);materials.push(out)}return matKeys.get(key);
 }
 group.updateMatrixWorld(true);const inverse=new Matrix4().copy(group.matrixWorld).invert();
 group.traverse(m=>{
  if(!m.isMesh)return;sourceMeshes++;assert(m.visible&&!Array.isArray(m.material),'unexpected hidden/multimaterial mesh '+m.name);
  const g=geom(m.geometry),base=new Matrix4().multiplyMatrices(inverse,m.matrixWorld);
  for(let j=0;j<(m.isInstancedMesh?m.count:1);j++){
   const mat=base.clone();let tint;
   if(m.isInstancedMesh){const instance=new Matrix4();m.getMatrixAt(j,instance);mat.multiply(instance);if(m.instanceColor){tint=new Color();m.getColorAt(j,tint)}}
   const mi=material(m.material,tint);if(!g.byMat.has(mi)){g.byMat.set(mi,meshes.length);meshes.push({primitives:[{mode:4,attributes:g.attributes,indices:g.indices,material:mi}]})}
   nodes.push({name:id+'-'+sourceMeshes+'-'+j,mesh:g.byMat.get(mi),matrix:mat.toArray()});
   const p=new Vector3();for(let i=0;i<g.p.count;i++){p.fromBufferAttribute(g.p,i).applyMatrix4(mat);const enh=[p.x+300,-p.z+676,p.y];for(let k=0;k<3;k++){bounds.min[k]=Math.min(bounds.min[k],enh[k]);bounds.max[k]=Math.max(bounds.max[k],enh[k])}}
   triangles+=g.faces;vertices+=g.p.count;
  }
 });
 assert(nodes.length>0);
 const data=Buffer.concat(parts),j=json({asset:{version:'2.0',generator:'UNWRITTEN original rear static props'},scene:0,scenes:[{nodes:nodes.map((_,i)=>i)}],nodes,meshes,materials,accessors,bufferViews,buffers:[{byteLength:data.length}]});
 const jp=Buffer.concat([j,Buffer.alloc((4-j.length%4)%4,32)]),bp=Buffer.concat([data,Buffer.alloc((4-data.length%4)%4)]),out=Buffer.alloc(28+jp.length+bp.length);
 out.write('glTF');out.writeUInt32LE(2,4);out.writeUInt32LE(out.length,8);out.writeUInt32LE(jp.length,12);out.writeUInt32LE(0x4e4f534a,16);jp.copy(out,20);out.writeUInt32LE(bp.length,20+jp.length);out.writeUInt32LE(0x004e4942,24+jp.length);bp.copy(out,28+jp.length);
 return {out,bounds,triangles,vertices,sourceMeshes,nodes:nodes.length,uniqueGeometries:geometryCache.size};
}
const h=createTownD2R30ProductionHost({arrivalHeight:347,includeRopeway:false,deferDetails:true});
let entry;
try{
 for(const n of h.pendingDetails())h.mountDetails(n);
 h.install('A',createA32SouthSectorInstaller());
 const installed=h.group.getObjectByName('night-a-south-entry');assert(installed);
 entry=mountSouthEntry(h.surfaceAt);
 assert.deepEqual(entry.colliders,installed.userData.colliders);assert.deepEqual(entry.floors,installed.userData.floors);
 const wall=h.assembly.northWall;assert(wall);
 const invalidNorthWall=wall.collisionBoxes.map((box,index)=>({index,box})).filter(({box})=>box.min.some((v,i)=>!Number.isFinite(v)||v>box.max[i])||box.max.some(v=>!Number.isFinite(v)));
 assert.equal(invalidNorthWall.length,northWallR2?0:1,'north-wall source revision changed: use the matching pinned export mode');
 const sources=northWallR2?[{id:'north-wall',group:wall.group,colliders:wall.collisionBoxes,floors:[],blocked:wall.blocked}]:[{id:'south-entry',group:installed,colliders:entry.colliders,floors:entry.floors,blocked:entry.blocked}];
 const chunks=[],sharedAssets={},sharedAssetDigests={},resources=[],rows=[];
 for(const s of sources){
  const {out,bounds,...stats}=glb(s.group,s.id);
  if(s.id==='south-entry')assert.deepEqual(out,glb(entry.group,s.id).out);
  const assetId='uw.summit.original-rear-props.'+s.id,chunkId='original-rear-props/'+s.id;
  const raw={schemaVersion:2,assetId,source:'original '+s.group.name,frame:{space:'instance-local',axes:'THREE'},floors:s.floors,colliders:s.colliders};
  const resolved=toSupportColliders(parseCollisionSidecar(raw,assetId),assetId+'.i01',transform,{domainId:'summit'}),index=new SupportIndex();
  assert(!resolved.truncated&&resolved.blockers.length===s.colliders.length);
  for(const box of [...resolved.floors,...resolved.blockers])index.insert(box);
  let samples=0,blocked=0;
  for(const b of s.colliders){
   const [x,y,z]=b.min.map((v,i)=>(v+b.max[i])/2);
   for(const e of [x,b.min[0]-.31,b.max[0]+.31])for(const n of [-z,-b.min[2]+.31,-b.max[2]-.31])for(const feet of [y-.1,b.max[1]+.1,b.min[1]-1.9]){
    const original=s.blocked(e,n,feet,.27,1.8),actual=index.bodyBlocked({east:e+300,north:n+676,standH:feet,radius:.27,bodyHeight:1.8,domainId:'summit'});
    assert.equal(actual,original,s.id+' predicate drift '+[e,n,feet]);samples++;blocked+=Number(actual);
   }
  }
  if(s.id==='south-entry')for(let n=-10;n<=36;n+=.25)for(const e of [-1.25,0,1.25]){
   assert(!index.bodyBlocked({east:e+300,north:n+676,standH:347,radius:.27,domainId:'summit'}),'entry blocked');
  }
  const v=save(s.id+'.glb',out),c=save(s.id+'.collision.json',json(raw));
  const a={assetId,revision:v.sha256.slice(0,16),kind:'fixed-static',visual:{materialFamily:'original-lambert-standard',lods:[{level:0,uri:v.uri,byteLength:v.bytes,sha256:v.sha256}]},collision:{uri:c.uri,supportRequired:s.floors.length>0,byteLength:c.bytes,sha256:c.sha256}};
  sharedAssets[assetId]=a;sharedAssetDigests[assetId]=sha(json(a));chunks.push({chunkId,domainId:'summit',bounds,assetIds:[assetId],instances:[{instanceId:assetId+'.i01',assetId,domainId:'summit',chunkId,transform}]});resources.push({...v,kind:'V'},{...c,kind:'S'});rows.push({id:s.id,...stats,blockers:s.colliders.length,floors:s.floors.length,samples,blocked});
 }
 const registry=save('registry.json',json({schemaVersion:1,domainId:'summit',chunks,sharedAssets,sharedAssetDigests}));
 const envelope=save('envelope.json',json({schemaVersion:1,selectionId,candidateOnly:true,authority:'none',scope:'indexed-review-only',entryAllowed:false,openApertures:false,registryUri:registry.uri,registrySha256:registry.sha256,registryBytes:registry.bytes,chunkIds:chunks.map(c=>c.chunkId),domains:['summit'],counts:{chunks:1,instances:1,assets:1,resources:2},resources}));
 const paths=['tools/voxel-tavern/town-blockout/town-night-a-summit-entry.ts','tools/voxel-tavern/town-blockout/town-night-a-summit-sector.ts','tools/voxel-tavern/town-blockout/town-d2-r30-north-wall.ts','tools/voxel-tavern/town-blockout/town-d2-r30-assembly.ts','LICENSE'];
 const review=save('review.json',json({schemaVersion:1,selectionId,candidateOnly:true,mountAllowed:false,entryAllowed:false,authority:'none',license:'MIT',sources:paths.map(path=>({path,gitBlob:execFileSync('git',['hash-object',path],{encoding:'utf8'}).trim()})),registry,envelope,rows,...(northWallR2?{northWallRepair:{originalReview:'607cc810b053cc29aef5231f381d1802ead6a34effd964e43f0c7b5099d6047a',invalidNorthWall},pending:['climb action and walkable lookout support are not certified','GPU pixel and real host traversal']}:{northWallHold:{reason:'original lookout pier has negative cylinder height; do not normalize invalid source collision or certify north wall',invalidNorthWall},pending:['original base gate shell/station and remaining sector props','north wall source pier correction, climb actions and support ownership','GPU pixel and real host traversal']})}));
 console.log(JSON.stringify({review,envelope,registry,rows,invalidNorthWall}));
}finally{entry?.dispose();h.dispose()}
