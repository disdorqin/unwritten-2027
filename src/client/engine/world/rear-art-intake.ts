/** Q1 f49990a58: exact decorative scopes, never a physical or authority grant.
 * The frozen donor stores scale in THREE XYZ; convert once to compiled ENH.
 * A near/far pair has one chunk identity and one visible tier. */
import {loadCandidateRegistry} from './candidate-registry';
import type {CompiledRegistry,CompiledChunk,CompiledInstance,CompiledAsset} from './domain-loader';
import type {VerifiedVisualPin} from '../assets/verified-texture-pool';
import type {Vec3} from '../../../shared/world-v4/schema';

const hashes=[
 ['south','6748b7d5b6a7a14eae43de93277a08e1568fac29455008ce8fad1dcfa87db83a','5239c91fadcb8a25332c33b7f7ba7ee6c5cb33e015aad4b39d68c43d07b27283'],
 ['west','f318e2b1eb35b6a7989b927a7952e896aa7d3d8da758b40aaa06f9e3f76b6dfa','f138d08003b56d5e349cc3e92361019908b7a40b7cf622968292a620249e0e7a'],
 ['east','af56bf4887570454c1b1651ee84a67d1132e09714e66b1e8636d968bdd3b63c3','2b8559a5b7c157539edd1a31f26155e0a5b8b301c3b0f7615e6d6666eec746fd'],
 ['central','a49ca2e731f95e24ca4567882a85b9481443c8cf91b26b23f508e5d0bb26582c','f2580de0759bc2e450356143bbe8256eea32ccde58c8dffb53c8b295aa394f4c']
] as const;

export async function loadQ1RearArt(options:{signal?:AbortSignal;fetchBytes?:(uri:string,signal?:AbortSignal)=>Promise<ArrayBuffer>}={}){
 const registry:CompiledRegistry={schemaVersion:1,domainId:'summit',chunks:[],sharedAssets:{},sharedAssetDigests:{}};
 const variants=new Map<string,{near:CompiledInstance[];far:CompiledInstance[]}>();
 const chunks=new Map<string,CompiledChunk>();
 const visualDependencies=new Map<string,readonly VerifiedVisualPin[]>();
 const assets=new Map<string,CompiledAsset>();
 for(const [sector,n,f] of hashes){
  // Fetch the two pinned tiers together, without flooding all four sectors.
  const pair=await Promise.all(([['near',n],['far',f]] as const).map(async ([scope,sha])=>{
   const suffix=scope==='near'?'':'.far';
   return {scope,...await loadCandidateRegistry({selectionId:'q1-rear-art-'+sector+(scope==='far'?'-far':''),envelopeUri:'/models/world-v4/legacy/q1/rear-art/'+sector+suffix+'.envelope.json',envelopeSha256:sha},options)};
  }));
  for(const {scope,registry:r,envelope} of pair){
   if(envelope.domains.length!==1||envelope.domains[0]!=='summit')throw Error('unexpected rear art domain');
   for(const [id,a] of Object.entries(r.sharedAssets!)){
    const old=assets.get(id),digest=r.sharedAssetDigests![id];
    if(old&&(JSON.stringify(old)!==JSON.stringify(a)||registry.sharedAssetDigests![id]!==digest))throw Error('conflicting rear art asset '+id);
    assets.set(id,a);registry.sharedAssets![id]=a;registry.sharedAssetDigests![id]=digest;
    for(const lod of a.visual.lods){
     const pin=envelope.resources.find(p=>p.kind==='V'&&p.uri===lod.uri)!;
     // These vertex-colour prototypes are self-contained GLBs.
     visualDependencies.set(lod.uri,[{uri:pin.uri,sha256:pin.sha256,bytes:pin.bytes}]);
    }
   }
   for(const c of r.chunks){
    const rows=c.instances.map(i=>({...i,transform:{...i.transform,scale:[i.transform.scale[0],i.transform.scale[2],i.transform.scale[1]] as Vec3}}));
    let v=variants.get(c.chunkId);
    if(!v){v={near:[],far:[]};variants.set(c.chunkId,v);}
    if(v[scope].length)throw Error('duplicate rear art scope '+c.chunkId);
    v[scope]=rows;
    const prior=chunks.get(c.chunkId);
    if(!prior){chunks.set(c.chunkId,{...c,instances:rows});continue;}
    if(prior.domainId!==c.domainId||prior.frameId!==c.frameId||prior.roomId!==c.roomId||prior.layerId!==c.layerId)throw Error('rear art scope mismatch');
    const unique=new Map(prior.instances.map(i=>[i.instanceId,i]));
    for(const i of rows){const old=unique.get(i.instanceId);if(old&&JSON.stringify(old)!==JSON.stringify(i))throw Error('rear art placement mismatch '+i.instanceId);unique.set(i.instanceId,i);}
    chunks.set(c.chunkId,{...prior,assetIds:[...new Set([...(prior.assetIds??[]),...(c.assetIds??[])])],instances:[...unique.values()],bounds:{min:prior.bounds.min.map((x,j)=>Math.min(x,c.bounds.min[j]!)) as Vec3,max:prior.bounds.max.map((x,j)=>Math.max(x,c.bounds.max[j]!)) as Vec3}});
   }
  }
 }
 registry.chunks=[...chunks.values()];
 return {registry,visualDependencies,variants};
}
