/** C's read-only compilation of the frozen Q1 crater V and original R30 S.
 * Never re-pin donor V, never infer S from baked V/AABBs. Emit JSON to stdout;
 * caller persists exact bytes through the project file tool. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {gzipSync} from 'node:zlib';
import {createTerrainGrid,worldBounds} from '../../voxel-tavern/town-blockout/terrain.ts';
import {mountWestCraterRoad} from '../../voxel-tavern/town-blockout/town-za22-crater-road.ts';
import {createTownRailway} from '../../voxel-tavern/town-blockout/town-railway.ts';
import {buildCraterRailExtension} from '../../voxel-tavern/town-blockout/town-crater-rail-extension.ts';
import {mountCraterWorkstations} from '../../voxel-tavern/town-blockout/town-b-r30-crater-workstations.ts';
const sha=b=>createHash('sha256').update(b).digest('hex');
const encoded=v=>JSON.stringify(v)+'\n';
const base='/models/world-v4/legacy/q1/crater/';
const target='/models/world-v4/legacy/c/crater-r1/';
const get=uri=>readFileSync('public'+uri);
// Frozen Git source text is LF, independent of Windows checkout conversion.
const canonical=uri=>Buffer.from(get(uri).toString('utf8').replaceAll('\r\n','\n'));
const envelopeBytes=canonical(base+'q1-crater.envelope.json');
// Q1 re-exported the crater V (15 GLBs changed bytes), so the donor pin follows it.
assert.equal(sha(envelopeBytes),'2e205406e2fd42e51459bda56c6e27eac65e2dc78087f84d035864c83ef29a93');
const old=JSON.parse(envelopeBytes),oldRegistryBytes=canonical(old.registryUri);
assert.equal(sha(oldRegistryBytes),old.registrySha256);
const registry=JSON.parse(oldRegistryBytes);
const grid=createTerrainGrid(),road=mountWestCraterRoad(worldBounds.depth,n=>grid.groundHeightAt(0,n));
const rail=buildCraterRailExtension(grid,road,createTownRailway(grid,()=>0).route.points);
mountCraterWorkstations(road.group,road,rail);
road.group.updateMatrixWorld(true);
const anchor=road.anchor,c=Math.cos(anchor.yaw),s=Math.sin(anchor.yaw);
const cells=new Map(registry.chunks.map(ch=>[ch.chunkId,{ch,floors:[],colliders:[],vertices:[],triangles:[],keys:new Map()}]));
const resolveCell=(e,n)=>{
 const x=c*(e-anchor.east)-s*(n-anchor.north),y=s*(e-anchor.east)+c*(n-anchor.north);
 const id='q1-crater/'+Math.floor(x/64)+':'+Math.floor(y/64);
 const cell=cells.get(id);
 if(!cell)throw Error('source S has no matching Q1 V cell '+id);
 return cell;
};
const expand=(cell,p)=>{for(let k=0;k<3;k++){cell.ch.bounds.min[k]=Math.min(cell.ch.bounds.min[k],p[k]);cell.ch.bounds.max[k]=Math.max(cell.ch.bounds.max[k],p[k]);}};
const round=x=>Math.round(x*1e5)/1e5;
const total={triangles:0,bowl:0,west:0,floors:0,colliders:0,oriented:0};
road.group.traverse(mesh=>{
 if(!mesh.isMesh||!(mesh.name==='meteor-crater-walk-mesh'||mesh.name==='meteor-crater-west-ground'||/^west-north-support-\d+$/.test(mesh.name)))return;
 const p=mesh.geometry.getAttribute('position'),idx=mesh.geometry.index,m=mesh.matrixWorld.elements;
 const vertices=Array.from({length:p.count},(_,i)=>{
  const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
  return [round(m[0]*x+m[4]*y+m[8]*z+m[12]),round(-(m[2]*x+m[6]*y+m[10]*z+m[14])),round(m[1]*x+m[5]*y+m[9]*z+m[13])];
 });
 for(let j=0;j<(idx?.count??p.count);j+=3){
  const vs=[0,1,2].map(k=>vertices[idx?idx.getX(j+k):j+k]);
  const cell=resolveCell(vs.reduce((n,v)=>n+v[0],0)/3,vs.reduce((n,v)=>n+v[1],0)/3);
  const ids=vs.map(v=>{const key=v.join(',');let id=cell.keys.get(key);if(id===undefined){id=cell.vertices.length;cell.keys.set(key,id);cell.vertices.push(v);expand(cell,v);}return id;});
  cell.triangles.push(ids);total.triangles++;total[mesh.name==='meteor-crater-walk-mesh'?'bowl':'west']++;
 }
});
for(const group of [road.group,rail.group])for(const kind of ['floors','colliders'])for(const b of group.userData[kind]){
 const e=(b.min[0]+b.max[0])/2,n=-(b.min[2]+b.max[2])/2;
 const cell=resolveCell(e,n);
 let box={min:[b.min[0],-b.max[2],b.min[1]],max:[b.max[0],-b.min[2],b.max[1]]};
 expand(cell,box.min);expand(cell,box.max);
 if(b.footprint){
  const {yaw,halfX,halfZ}=b.footprint;
  box={min:[e-halfX,n-halfZ,b.min[1]],max:[e+halfX,n+halfZ,b.max[1]],yawRadians:yaw};
  total.oriented++;
 }
 cell[kind].push(box);total[kind]++;
}
const resources=[],sidecars={};
registry.sharedAssetDigests={};
for(const [id,cell] of cells){
 const a=registry.sharedAssets[cell.ch.assetIds[0]];
 // Donor encodes geometry in anchor-local ENH, not standard glTF Y-up.
 // The runtime basis adapter applies a proper -90 degree X rotation once.
 a.visual.basis='ENH';
 const bytes=get(a.visual.lods[0].uri),len=bytes.readUInt32LE(12),doc=JSON.parse(bytes.subarray(20,20+len));
 const pos=doc.accessors[doc.meshes[0].primitives[0].attributes.POSITION];
 a.visual.bounds={min:pos.min,max:pos.max};
 for(const lod of a.visual.lods){const b=get(lod.uri);assert.equal(sha(b),lod.sha256);assert.equal(b.length,lod.byteLength);resources.push({uri:lod.uri,kind:'V',sha256:lod.sha256,bytes:b.length});}
 const side={schemaVersion:2,assetId:a.assetId,source:'Exact original R30 world terrain triangles and builder support boxes (not Q1 inverse-corner boxes)',frame:{space:'world',axes:'ENH'},floors:cell.floors,colliders:cell.colliders,surfaces:cell.triangles.length?[{id:'canonical-ground',vertices:cell.vertices,triangles:cell.triangles}]:[]};
 const uri=target+id.slice('q1-crater/'.length).replace(':','.')+'.collision.json';
 const decoded=encoded(side);
 // Keep the network and working-set charge on real encoded bytes. Every
 // gzip envelope is pinned before decompression; expanded size is bounded.
 const raw=encoded({encoding:'gzip-json-base64-v1',decodedBytes:Buffer.byteLength(decoded),data:gzipSync(decoded,{level:9}).toString('base64')});sidecars[uri]=raw;
 a.collision={uri,sha256:sha(raw),byteLength:Buffer.byteLength(raw),supportRequired:cell.triangles.length>0||cell.floors.length>0};
 a.revision=sha(encoded([a.visual,a.collision])).slice(0,16);
 registry.sharedAssetDigests[a.assetId]=sha(encoded(a));
 resources.push({uri,kind:'S',sha256:a.collision.sha256,bytes:a.collision.byteLength});
}
const registryUri=target+'registry.json',registryText=encoded(registry);
const envelope={...old,selectionId:'c-crater-r1',registryUri,registrySha256:sha(registryText),registryBytes:Buffer.byteLength(registryText),resources:resources.sort((a,b)=>a.uri.localeCompare(b.uri)),counts:{...old.counts,resources:resources.length}};
const envText=encoded(envelope);
const summary={counts:total,chunks:cells.size,sourceEnvelopeSha256:sha(envelopeBytes),registrySha256:envelope.registrySha256,envelopeSha256:sha(envText),files:Object.entries(sidecars).map(([uri,raw])=>({uri,bytes:Buffer.byteLength(raw)}))};
if(process.argv[2]==='manifest')console.log(JSON.stringify({summary,registryText,envText}));
else if(process.argv[2]==='all')for(const [uri,raw] of [...Object.entries(sidecars),[registryUri,registryText],[target+'envelope.json',envText]])console.log(JSON.stringify({uri,raw}));
else if(process.argv[2]==='sidecar'){const uri=process.argv[3];assert(sidecars[uri],uri);console.log(sidecars[uri].trimEnd());}
else if(process.argv[2]==='verify'){for(const [uri,raw] of [...Object.entries(sidecars),[registryUri,registryText],[target+'envelope.json',envText]])assert.equal(sha(get(uri)),sha(raw),uri);console.log(JSON.stringify({verified:52,counts:total,registrySha256:summary.registrySha256,envelopeSha256:summary.envelopeSha256}));}
else console.log(JSON.stringify(summary));
