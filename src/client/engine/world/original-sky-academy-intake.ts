/** Closed academy and original annex ground only. This provides verified
 * geometry metadata, not a door, checkpoint, story permission or release
 * switch. Package host must pin and serve its support bytes before use. */
import pack from '../../../../assets-source/world-v4/sky/academy-full-v1/mount-pins-r1.json';
import neighbours from '../../../../assets-source/world-v4/sky/annex-neighbourhood-intake-v1/mount-pins-r1.json';
import functionalIslands from '../../../../assets-source/world-v4/sky/functional-islands-v1/mount-pins-r1.json';
import type {Bounds,Transform,Vec3} from '../../../shared/world-v4/schema';
import type {VerifiedVisualPin} from '../assets/verified-texture-pool';
import type {CompiledAsset,CompiledRegistry} from './domain-loader';

const supportRoot='/models/world-v4/sky/academy-intake-v1/support/';
const sky='sky';
const tuple3=(v:number[]):Vec3=>{
 if(v.length!==3||!v.every(Number.isFinite))throw Error('original academy coordinates');
 return [v[0]!,v[1]!,v[2]!];
};
const bounds=(v:{min:number[];max:number[]}):Bounds=>{
 const min=tuple3(v.min),max=tuple3(v.max);
 if(min.some((m,i)=>m>=max[i]!))throw Error('original academy bounds');
 return {min,max};
};
const placement=(v:{position:number[];rotation:number[];scale:number[]}):Transform=>{
 const {rotation:q}=v;
 const scale=tuple3(v.scale);
 if(q.length!==4||!q.every(Number.isFinite)||Math.abs(Math.hypot(...q)-1)>.001||scale.some(n=>n<=0))throw Error('original academy placed transform');
 return {position:tuple3(v.position),rotation:[q[0]!,q[1]!,q[2]!,q[3]!],scale};
};
/** Existing player-requested receiving terrain already owns 0-0. No duplicate
 * geometry or support owner is created by this selection. The original shell
 * (with both closed leaves) and each terrain tile remain separate leases. */
export function originalSkyAcademySelection(){
 if(pack.format!==1||pack.academy.instances.length!==63||pack.academy.visual.length!==12||pack.terrain.length!==4||
  new Set(pack.pins.map(p=>p.id)).size!==16)throw Error('original academy pin manifest identity');
 const support=new Map(pack.pins.map(p=>[p.id,p.support]));
 const visualDependencies=new Map<string,VerifiedVisualPin[]>();
 const digest=/^[0-9a-f]{64}$/;
 const asset=(id:string,v:{uri:string;bytes:number;sha:string}):CompiledAsset=>{
  const s=support.get(id);
  if(!s||s.file!==id+'.json'||!digest.test(s.sha256)||!digest.test(v.sha)||!v.uri.startsWith('/models/world-v4/sky/')||
   v.uri.includes('..')||!Number.isSafeInteger(s.bytes)||s.bytes<=0||!Number.isSafeInteger(v.bytes)||v.bytes<=0)
   throw Error('invalid original academy resource pin '+id);
  visualDependencies.set(v.uri,[{uri:v.uri,bytes:v.bytes,sha256:v.sha}]);
  return {assetId:id,kind:'fixed-static',revision:v.sha,visual:{materialFamily:'sky',lods:[{level:0,uri:v.uri,byteLength:v.bytes,sha256:v.sha}]},
   collision:{uri:supportRoot+s.file,sha256:s.sha256,byteLength:s.bytes,
    supportRequired:id==='uw.sky.academy.decks'||id.startsWith('uw.sky.annex.terrain-')}};
 };
 const chunks:CompiledRegistry['chunks']=[];
 for(const row of pack.terrain){
  if(row.cell==='0-0')continue;
  const chunkId='original-sky-academy-approach-'+row.cell;
  chunks.push({chunkId,domainId:sky,bounds:bounds(row.bounds),assets:[asset(row.assetId,row.v)],
   instances:[{instanceId:row.instanceId,assetId:row.assetId,domainId:sky,chunkId,transform:placement(row.transform)}]});
 }
 const chunkId='original-sky-academy-closed-r1',assets=pack.academy.visual.map(v=>asset(v.assetId,v));
 const ids=new Set(assets.map(x=>x.assetId));
 if(!ids.has('uw.sky.academy.door-left')||!ids.has('uw.sky.academy.door-right')||!ids.has('uw.sky.academy.shell'))throw Error('original academy shell/leaf gate missing');
 const keys=new Set<string>();
 const instances=pack.academy.instances.map(row=>{
  if(!ids.has(row.assetId)||row.domainId!==sky||keys.has(row.instanceId))throw Error('original academy instance ownership');
  keys.add(row.instanceId);
  return {instanceId:row.instanceId,assetId:row.assetId,domainId:sky,chunkId,transform:placement(row.transform)};
 });
 chunks.push({chunkId,domainId:sky,bounds:bounds(pack.academy.bounds),assets,instances});
 return {registry:{schemaVersion:1,domainId:sky,chunks} satisfies CompiledRegistry,visualDependencies};
}

const neighbourhoodSupportRoot='/models/world-v4/sky/annex-neighbourhood-intake-v1/support/';
/** Same compiled engine ownership rules for the original closed residences.
 * The academy assembly stays separate so either near group can stream out. */
export function originalSkyAnnexNeighbourhoodSelection(){
 const academy=originalSkyAcademySelection();
 const visualDependencies=new Map(academy.visualDependencies);
 const assets=new Map<string,CompiledAsset>();
 const digest=/^[0-9a-f]{64}$/;
 for(const row of neighbours.assets){
  const {id,visual:v,support:s}=row;
  if(assets.has(id)||s.file!==id+'.json'||!digest.test(s.sha256)||!digest.test(v.sha256)||
   !v.uri.startsWith('/models/world-v4/sky/')||v.uri.includes('..')||!Number.isSafeInteger(v.bytes)||v.bytes<=0||
   !Number.isSafeInteger(s.bytes)||s.bytes<=0)throw Error('invalid original annex resource '+id);
  visualDependencies.set(v.uri,[v]);
  assets.set(id,{assetId:id,kind:'fixed-static',revision:v.sha256,
   visual:{materialFamily:'sky',lods:[{level:0,uri:v.uri,sha256:v.sha256,byteLength:v.bytes}]},
   // Sidecar is still mandatory and verified for every door, shell and prop.
   // Only the original aligned house assemblies own walkable floors.
   collision:{uri:neighbourhoodSupportRoot+s.file,sha256:s.sha256,byteLength:s.bytes,supportRequired:id.endsWith('.d-r5-aligned')}});
 }
 if(assets.size!==62||neighbours.chunks.length!==4)throw Error('wrong original annex closure');
 const sharedProps=new Set(['uw.sky.vki.form_150','uw.sky.vki.table_small']);
 const chunks:CompiledRegistry['chunks']=academy.registry.chunks.map(c=>{
  for(const a of c.assets??[])if(sharedProps.has(a.assetId))assets.set(a.assetId,a);
  // The academy-only witness carried the two shared furnishings in the
  // same tile. In the full selection their home, not the academy, owns them.
  return {...c,instances:c.instances.filter(i=>!i.instanceId.startsWith('annex-house-'))};
 });
 if([...assets.keys()].length!==64)throw Error('original shared annex furnishings missing');
 const globalKeys=new Set(chunks.flatMap(c=>c.instances.map(i=>i.instanceId)));
 for(const row of neighbours.chunks){
  const chunkId='original-sky-residential-'+row.chunkId.replace('sky-v4-annex-','');
  if(row.domainId!==sky||!/^(original-sky-residential-[01]-[01])$/.test(chunkId))throw Error('original annex area identity');
  const selected=row.instances.map(i=>{
   if(i.domainId!==sky||!assets.has(i.assetId)||!row.assetIds.includes(i.assetId)||globalKeys.has(i.instanceId))
    throw Error('original annex instance ownership '+i.instanceId);
   globalKeys.add(i.instanceId);
   return {instanceId:i.instanceId,assetId:i.assetId,domainId:sky,chunkId,transform:placement(i.transform)};
  });
  chunks.push({chunkId,domainId:sky,bounds:bounds(row.bounds),assetIds:row.assetIds,instances:selected});
 }
 // The two modeled annex islands and their residential ports are an atomic
 // extension of this same closed neighborhood selection. Use the existing
 // residential S owner for repeated prototypes, while admitting their pinned
 // alternate V tiers; new island/bridge assets retain their own exact S pins.
 if(functionalIslands.format!==1||functionalIslands.chunks.length!==10||functionalIslands.chunks.reduce((n,c)=>n+c.instances.length,0)!==159)
  throw Error('functional sky annex pin manifest identity');
 const candidateAssets=new Map(functionalIslands.assets.map(row=>[row.assetId,row]));
 for(const row of functionalIslands.assets){
  const prior=assets.get(row.assetId);
  if(prior){
   const primary=prior.visual.lods.find(l=>l.level===0),candidate=row.visual.lods.find(l=>l.level===0);
   if(!primary||!candidate||primary.uri!==candidate.uri||primary.sha256!==candidate.sha256||primary.byteLength!==candidate.byteLength||
    prior.collision.supportRequired!==row.collision.supportRequired)throw Error('conflicting shared functional-island asset '+row.assetId);
   const lods=[...prior.visual.lods];
   for(const lod of row.visual.lods){
    const existing=lods.find(l=>l.level===lod.level);
    if(existing&&(existing.uri!==lod.uri||existing.sha256!==lod.sha256||existing.byteLength!==lod.byteLength))
     throw Error('conflicting shared functional-island LOD '+row.assetId);
    if(!existing)lods.push(lod);
    visualDependencies.set(lod.uri,[{uri:lod.uri,bytes:lod.byteLength!,sha256:lod.sha256!}]);
   }
   assets.set(row.assetId,{...prior,visual:{...prior.visual,lods:lods.sort((a,b)=>a.level-b.level)}});
  }else{
   const s=row.collision;
   if(!s.file.startsWith('assets-source/world-v4/sky/')||s.file.split('/').includes('..')||!digest.test(s.sha256)||!Number.isSafeInteger(s.byteLength)||s.byteLength<=0)
    throw Error('invalid functional-island support pin '+row.assetId);
   const lods=row.visual.lods;
   if(!lods.length||lods.some(l=>!digest.test(l.sha256)||!Number.isSafeInteger(l.byteLength)||l.byteLength!<=0||
     !l.uri.startsWith('/models/')||l.uri.split('/').includes('..')))throw Error('invalid functional-island visual pin '+row.assetId);
   for(const lod of lods)visualDependencies.set(lod.uri,[{uri:lod.uri,bytes:lod.byteLength!,sha256:lod.sha256!}]);
   assets.set(row.assetId,{assetId:row.assetId,kind:row.kind,revision:row.revision,
    // The authored bounds/S are ENH, but these pinned GLBs are already glTF Y-up.
    // Do not rotate their visuals a second time.
    visual:{materialFamily:row.visual.materialFamily,bounds:bounds(row.visual.bounds),lods},
    collision:{uri:s.uri,sha256:s.sha256,byteLength:s.byteLength,supportRequired:s.supportRequired}});
  }
 }
 for(const row of functionalIslands.chunks){
  const chunkId=row.chunkId;
  if(row.domainId!==sky||chunks.some(c=>c.chunkId===chunkId))throw Error('functional-island chunk ownership '+chunkId);
  const selected=row.instances.map(i=>{
   if(i.domainId!==sky||i.chunkId!==chunkId||!candidateAssets.has(i.assetId)||!assets.has(i.assetId)||globalKeys.has(i.instanceId))
    throw Error('functional-island instance ownership '+i.instanceId);
   globalKeys.add(i.instanceId);
   return {instanceId:i.instanceId,assetId:i.assetId,domainId:sky,chunkId,transform:placement(i.transform)};
  });
  chunks.push({chunkId,domainId:sky,bounds:bounds(row.bounds),assetIds:row.assetIds,instances:selected});
 }
 return {registry:{schemaVersion:1,domainId:sky,chunks,sharedAssets:Object.fromEntries(assets)} satisfies CompiledRegistry,visualDependencies};
}
