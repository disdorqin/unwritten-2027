import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
const root=new URL('../../../../',import.meta.url),base='public/models/world-v4/legacy/q1/rear-art/';
const read=p=>readFileSync(new URL(p,root));
const json=p=>JSON.parse(read(p));
const sha=b=>createHash('sha256').update(b).digest('hex');
const encoded=v=>Buffer.from(JSON.stringify(v)+'\n');
const digest=v=>sha(JSON.stringify(v));
const round=(v,digits=3)=>Math.round(v*10**digits)/10**digits||0;

/** Explicit detached 64m selection. Caller chooses the current clusters/scope;
 * no global installation, terrain replacement or admission is performed.
 * scope 'near' = individual detail (mesh LOD 0/1), 'far' = cluster canopy and
 * large relief silhouettes (mesh LOD 2). A cluster must be staged from exactly
 * one scope at a time; base decorations intentionally appear in both so the
 * scope swap never punches a hole in the far silhouette. */
export function compileRearArtScope({clusterIds,scope='near'}={}){
 const placements=json('assets-source/world-v4/legacy/q1/rear-art/placements.json');
 const library=json('assets-source/world-v4/legacy/q1/rear-art/prototypes.json');
 assert(Array.isArray(clusterIds)&&clusterIds.length>0&&new Set(clusterIds).size===clusterIds.length,'explicit unique clusterIds required');
 assert(scope==='near'||scope==='far','unknown scope');
 const all=new Map(placements.clusters.map(c=>[c.id,c]));
 for(const id of clusterIds)assert(all.has(id),'unknown cluster '+id);
 const selected=new Set(clusterIds);
 const rows=placements.placements.filter(p=>selected.has(p.cluster)&&(scope==='far'?p.far:p.near));
 const sharedAssets={},sharedAssetDigests={},resources=new Map(),sidecars=new Map();
 for(const kind of [...new Set(rows.map(p=>p.kind))].sort()){
  const p=library.assets[kind],assetId='uw.summit.q1-rear-art.'+kind;
  assert(p,'missing prototype '+kind);
  const collision={schemaVersion:2,assetId,source:'Original visual-only decorative prototype. No walkable or obstacle authority; canonical terrain remains independent.',frame:{space:'instance-local',axes:'THREE'},floors:[],colliders:[],surfaces:[]};
  const path=base+kind+'.visual-only.json',bytes=encoded(collision);sidecars.set(path,bytes);
  const uri='/'+path.slice('public/'.length);resources.set(uri,{uri,kind:'S',sha256:sha(bytes),bytes:bytes.length});
  const visualLods=p.lods.map((v,index)=>{
   const bytes=read(v.file);assert.equal(sha(bytes),v.sha256,'prototype changed '+v.file);
   const uri='/'+v.file.slice('public/'.length);resources.set(uri,{uri,kind:'V',sha256:v.sha256,bytes:bytes.length});
   return {level:index,uri,sha256:v.sha256,byteLength:bytes.length};
  });
  const asset={assetId,revision:p.lods[0].sha256.slice(0,16),kind:'repeated-static',
   visual:{materialFamily:'q1-rear-art-shared-vertex-color',lods:visualLods,bounds:{min:[p.bounds.min[0],-p.bounds.max[2],p.bounds.min[1]],max:[p.bounds.max[0],-p.bounds.min[2],p.bounds.max[1]]}},
   collision:{uri,supportRequired:false,byteLength:bytes.length,sha256:sha(bytes)}};
  sharedAssets[assetId]=asset;sharedAssetDigests[assetId]=digest(asset);
 }
 const groups=new Map();
 for(const p of rows){const list=groups.get(p.cluster)??[];list.push(p);groups.set(p.cluster,list);}
 const chunks=[...groups.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([id,list])=>{
  const chunkId='q1-rear-art/'+id,min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
  const instances=list.map(p=>{
   // THREE(X,Y,Z) -> E/N/H is (X,-Z,Y), a proper rigid basis change.
   const q=p.rotation??[0,Math.sin(p.yaw/2),0,Math.cos(p.yaw/2)],rotation=[round(q[0],5),round(-q[2],5),round(q[1],5),round(q[3],5)],position=[round(p.east+300),round(p.north+676),round(p.height)];
   const b=library.assets[p.kind].bounds;
   for(const x of[b.min[0],b.max[0]])for(const y of[b.min[1],b.max[1]])for(const z of[b.min[2],b.max[2]]){
    const v=[x*p.scale[0],y*p.scale[1],z*p.scale[2]],u=[q[0],q[1],q[2]],w=q[3];
    const cross=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
    const cross2=[u[1]*cross[2]-u[2]*cross[1],u[2]*cross[0]-u[0]*cross[2],u[0]*cross[1]-u[1]*cross[0]];
    const t=v.map((value,i)=>value+2*w*cross[i]+2*cross2[i]);const world=[t[0]+position[0],-t[2]+position[1],t[1]+position[2]];
    for(let axis=0;axis<3;axis++){min[axis]=Math.min(min[axis],world[axis]);max[axis]=Math.max(max[axis],world[axis]);}
   }
   return {instanceId:p.id,assetId:'uw.summit.q1-rear-art.'+p.kind,domainId:'summit',chunkId,transform:{position,rotation,scale:[round(p.scale[0],3),round(p.scale[1],3),round(p.scale[2],3)]}};
  });
  return {chunkId,domainId:'summit',bounds:{min:min.map(v=>round(v,3)),max:max.map(v=>round(v,3))},assetIds:[...new Set(instances.map(i=>i.assetId))],instances};
 });
 return {registry:{schemaVersion:1,domainId:'summit',chunks,sharedAssets,sharedAssetDigests},resources:[...resources.values()].sort((a,b)=>a.uri.localeCompare(b.uri)),sidecars,
  scope:{scope,requestedClusters:clusterIds,placementCount:rows.length,originalTerrainRequired:true,authority:'none',newSupport:0,newBlockers:0}};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 const placement=json('assets-source/world-v4/legacy/q1/rear-art/placements.json');
 const outputs=new Map(),sectors=[];
 for(const sector of ['south','west','east','central']){
  const ids=placement.clusters.filter(c=>c.sector===sector).map(c=>c.id);
  const scopes={};
  for(const scope of ['near','far']){
   const {registry,resources,sidecars}=compileRearArtScope({clusterIds:ids,scope});
   for(const [file,bytes]of sidecars)outputs.set(file,bytes);
   const suffix=scope==='near'?'':'.far';
   const registryPath=base+sector+suffix+'.registry.json',registryBytes=encoded(registry);outputs.set(registryPath,registryBytes);
   const envelope={schemaVersion:1,selectionId:'q1-rear-art-'+sector+(suffix?'-far':''),candidateOnly:true,authority:'none',scope:'indexed-review-only',entryAllowed:false,openApertures:false,artScope:scope,
    registryUri:'/'+registryPath.slice(7),registrySha256:sha(registryBytes),registryBytes:registryBytes.length,chunkIds:registry.chunks.map(c=>c.chunkId),domains:['summit'],
    counts:{chunks:registry.chunks.length,instances:registry.chunks.reduce((n,c)=>n+c.instances.length,0),assets:Object.keys(registry.sharedAssets).length,resources:resources.length},resources};
   const path=base+sector+suffix+'.envelope.json',bytes=encoded(envelope);outputs.set(path,bytes);
   scopes[scope]={selectionId:envelope.selectionId,envelopeUri:'/'+path.slice(7),envelopeSha256:sha(bytes),counts:envelope.counts};
  }
  sectors.push({sector,selectionId:scopes.near.selectionId,envelopeUri:scopes.near.envelopeUri,envelopeSha256:scopes.near.envelopeSha256,counts:scopes.near.counts,scopes});
 }
 const report={schemaVersion:2,sourceBaseline:'549bbfb82448dbc7f89fdea31d7fcb05a4656a58',scope:'Four detached decorative sectors compatible with existing candidate intake; exact original S stays separately owned by C. Scope compilation does not authorize entry.',sectors,
  controls:{clusterMetres:64,lod:[0,1,2],scopes:{near:'individual detail, mesh LOD 0/1',far:'merged grove canopy plus large relief, mesh LOD 2'},exclusive:'Exactly one decoration scope for any stable cluster at a time; base decorations appear in both scopes so a swap never punches a silhouette hole. Canonical S is unchanged.'},
  licenses:json('assets-source/world-v4/legacy/q1/rear-art/prototypes.json').licenses,
  inputs:['placements','prototypes'].map(name=>{const path='assets-source/world-v4/legacy/q1/rear-art/'+name+'.json';return{path,sha256:sha(read(path))};}),
  bytes:[...outputs.values()].reduce((n,b)=>n+b.length,0),pending:['C resource budget and actual streaming intake','D original Host and all-route visual/play acceptance','Hardware performance at the final Host']};
 outputs.set('assets-source/world-v4/legacy/q1/rear-art/package.json',Buffer.from(JSON.stringify(report,null,2)+'\n'));
 for(const [path,bytes]of outputs){if(process.argv.includes('--write')){mkdirSync(new URL(path.slice(0,path.lastIndexOf('/')+1),root),{recursive:true});writeFileSync(new URL(path,root),bytes);}else assert.deepEqual(read(path),bytes,path);}
 console.log(JSON.stringify({sectors:sectors.map(s=>[s.sector,s.counts.instances,s.counts.chunks,s.scopes.far.counts.instances]),files:outputs.size,bytes:report.bytes}));
}
