import {createHash} from 'node:crypto';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';

const root=process.cwd();
const source='assets-source/world-v4/sky/functional-islands-v1';
const index=JSON.parse(await readFile(join(source,'index.json'),'utf8'));
const baseAnnex=JSON.parse(await readFile('assets-source/world-v4/sky/annex-neighbourhood-intake-v1/mount-pins-r1.json','utf8'));
const baseAcademy=JSON.parse(await readFile('assets-source/world-v4/sky/academy-full-v1/mount-pins-r1.json','utf8'));
const baseIds=new Set([...baseAnnex.assets.map(row=>row.id),...baseAcademy.academy.visual.map(row=>row.assetId),
 ...baseAcademy.terrain.filter(row=>row.cell!=='0-0').map(row=>row.assetId)]);
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const assets=new Map(),chunks=[];
const supportDir=join(source,'runtime-support-r1');
await mkdir(supportDir,{recursive:true});
function boxFromCenter(box){
 const [e,n,h]=box.centerENH,[se,sn,sh]=box.sizeENH;
 return {min:[e-se/2,n-sn/2,h-sh/2],max:[e+se/2,n+sn/2,h+sh/2],...(box.yaw!==undefined?{yawRadians:box.yaw}:{})};
}
function convertSupport(raw,assetId){
 const colliders=[],surfaces=[];
 const addPolygon=(id,polygon,height)=>{
  const vertices=polygon.map(p=>[p[0],p[1],height??p[2]]);
  surfaces.push({id,vertices,triangles:Array.from({length:vertices.length-2},(_,i)=>[0,i+1,i+2])});
 };
 if(raw.kind==='planar-polygon-support')addPolygon('walk-surface',raw.polygon,raw.height);
 else if(raw.kind==='physical-bridge')addPolygon('bridge-deck',raw.supportPolygon,raw.height);
 for(const b of raw.guardBoxes??[])colliders.push(boxFromCenter(b));
 if(raw.boundsENH)colliders.push({min:raw.boundsENH.min,max:raw.boundsENH.max});
 for(const b of raw.posts??[])colliders.push(boxFromCenter(b));
 for(const b of raw.obstacles??[])if(b.min&&b.max)colliders.push({min:b.min,max:b.max});
 if(raw.centerENH&&raw.sizeENH)colliders.push(boxFromCenter(raw));
 if(!['planar-polygon-support','physical-bridge','conservative trunk-foot envelope','conservative-occupied-object','open-canopy','box'].includes(raw.kind)&&!raw.obstacles)
  throw Error('unsupported functional-island support schema '+raw.kind+' for '+assetId);
 if(!surfaces.length&&!colliders.length)throw Error('empty functional-island S conversion '+assetId);
 return {schemaVersion:2,assetId,source:'functional-islands-v1 pinned static sidecar conversion',
  frame:{space:'instance-local',axes:'ENH'},floors:[],colliders,...(surfaces.length?{surfaces}:{})};
}
for(const file of index.chunks){
 const raw=JSON.parse(await readFile(join(source,file),'utf8'));
 if(raw.schemaVersion!==1||raw.domainId!=='sky'||!raw.chunkId.startsWith('sky-v4-'))throw Error('invalid island chunk '+file);
 const ids=[];
 for(const item of raw.assets){
  const lods=[];
  for(const lod of item.visual.lods){
   const bytes=await readFile(resolve(root,'public'+lod.uri));
   lods.push({level:lod.level,uri:lod.uri,byteLength:bytes.length,sha256:sha(bytes)});
  }
  const sourceSupport=await readFile(resolve(root,item.collision.uri));
  let collision;
  try{
   const converted=convertSupport(JSON.parse(sourceSupport.toString('utf8')),item.assetId);
   const supportFile=join(supportDir,item.assetId+'.json');
   const supportBytes=Buffer.from(JSON.stringify(converted,null,2)+'\n');
   await writeFile(supportFile,supportBytes);
   collision={uri:'/models/world-v4/sky/functional-islands-v1/support/'+item.assetId+'.json',
    file:'assets-source/world-v4/sky/functional-islands-v1/runtime-support-r1/'+item.assetId+'.json',
    sourceFile:item.collision.uri,sourceSha256:sha(sourceSupport),byteLength:supportBytes.length,sha256:sha(supportBytes),supportRequired:item.collision.supportRequired};
  }catch(error){
   if(!baseIds.has(item.assetId))throw error;
   // Shared source assemblies retain their already reviewed canonical S pin.
   collision={uri:'',file:item.collision.uri,sourceFile:item.collision.uri,sourceSha256:sha(sourceSupport),
    byteLength:sourceSupport.length,sha256:sha(sourceSupport),supportRequired:item.collision.supportRequired,reusedCanonicalSupport:true};
  }
  const row={assetId:item.assetId,kind:item.kind,revision:item.revision,
   visual:{materialFamily:item.visual.materialFamily,basis:'ENH',bounds:item.visual.bounds,lods},
   collision};
  const prior=assets.get(item.assetId);
  if(prior&&JSON.stringify(prior)!==JSON.stringify(row))throw Error('conflicting pinned asset '+item.assetId);
  assets.set(item.assetId,row);ids.push(item.assetId);
 }
 chunks.push({chunkId:raw.chunkId,domainId:raw.domainId,bounds:raw.bounds,assetIds:[...new Set(ids)],instances:raw.instances});
}
const out={format:1,source:'functional-islands-v1',state:index.state,chunks,assets:[...assets.values()]};
await writeFile(join(source,'mount-pins-r1.json'),JSON.stringify(out,null,2)+'\n');
console.log(JSON.stringify({chunks:chunks.length,placements:chunks.reduce((n,c)=>n+c.instances.length,0),assets:assets.size,lodPins:[...assets.values()].reduce((n,a)=>n+a.visual.lods.length,0),supportPins:assets.size,sha256:sha(Buffer.from(JSON.stringify(out,null,2)+'\n'))}));
