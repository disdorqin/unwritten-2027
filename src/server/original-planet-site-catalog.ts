import {createHash} from 'node:crypto';
import {readFileSync,realpathSync} from 'node:fs';
import {resolve,sep} from 'node:path';
import {exactPinnedJson} from './c-p01-pinned-json.mjs';

export const originalPlanetCatalogPin={
 path:'assets-source/world-v4/review-d6-pre/registry-candidate.json',
 sha256:'e4cbbc3a6c1b4cf805e57be6af94beec1ee812792894371fbb25fbf80c953a16',
 bytes:9271792,
} as const;
type Pin=Readonly<{path:string;sha256:string;bytes?:number}>;
type VisualPin=Pin&Readonly<{uri:string;externalDependencies?:readonly string[]}>;
type Sidecar=Readonly<{source:Pin;sourceReferences:readonly string[];v2Candidate:Pin|null;category:string;mountAllowed:false}>;
type Definition=Readonly<{visual:{lods:readonly {uri:string}[]};dependencies:readonly string[]}>;
type Manifest=Readonly<{chunks:readonly string[];index:string;indexSha256:string;frame:{candidateDomain:string;legacyReferenceOnly:string;approved:boolean}}>;
type Placement=Readonly<{package:string;sourceChunk:string;sourceInstanceId:string;assetId:string;compiledTransform:{position:readonly number[];rotation:readonly number[];scale:readonly number[]}}>;
type FrozenSource=Readonly<{candidateOnly:true;mountAllowed:false;packages:Record<string,Manifest>;placements:Record<string,Placement>;
 domainPartitions:Record<string,readonly string[]>;assetDefinitions:Record<string,Definition>;sidecarIndex:Record<string,Sidecar>;resourceIndex:Record<string,VisualPin>}>;
const sha=(b:Buffer)=>createHash('sha256').update(b).digest('hex');

/** Select exactly one frozen district's V/S closure on the server. Candidate
 * tokens are not wire domains, and verification is not permission to mount.
 * Do not load every planet into the starting game's registry or browser. */
export function createOriginalPlanetSiteCatalog(projectRoot:string){
 const root=realpathSync(projectRoot);
 const read=(p:Pin,providedCatalog=false)=>{
  if(!/^[a-zA-Z0-9/_.-]+$/.test(p.path)||p.path.split('/').some(s=>!s||s==='.'||s==='..')||
   !/^[a-f0-9]{64}$/.test(p.sha256)||(!providedCatalog&&!/^(assets-source\/(world-v4\/(alien|sky|space|review-d6-pre)\/|goal-world\/alien-world\/)|public\/models\/)/.test(p.path)))throw Error('unreviewed planet resource');
  const file=realpathSync(resolve(root,p.path));
  if(!file.startsWith(root+sep))throw Error('planet resource escaped project root');
  const raw=readFileSync(file);
  if(p.path==='assets-source/goal-world/alien-world/floating-garden/EZ-TREE-NOTICE.md'){
   // The archival catalog pinned LF text with a single final CRLF. Restore
   // that exact byte shape or fail closed; never substitute attribution.
   const lf=raw.toString('utf8').replaceAll('\r\n','\n');
   const mixed=Buffer.from(lf.replace(/\n$/,'\r\n'));
   if(mixed.length===p.bytes&&sha(mixed)===p.sha256)return mixed;
  }
  if(/\.(json|md)$/.test(p.path))return exactPinnedJson(raw,p.sha256,p.bytes);
  if(raw.length!==p.bytes||sha(raw)!==p.sha256)throw Error('original planet asset pin mismatch: '+p.path);
  return raw;
 };
 let frozen:FrozenSource|undefined;
 function select(site:string){
  if(!/^candidate-x0[1-6]$/.test(site))return;
  const c=frozen??=JSON.parse(read(originalPlanetCatalogPin,true).toString('utf8')) as FrozenSource;
  if(c.candidateOnly!==true||c.mountAllowed!==false)throw Error('original planet selection is not a closed candidate');
  const matches=Object.entries(c.packages).filter(([id,p])=>p.frame.candidateDomain===site&&!/\/x0[1-6]-parent-r\d+$/.test(id));
  if(matches.length!==1)throw Error('original planet package is not unique');
  const [packageId,p]=matches[0]!,chunks=new Set(p.chunks);
  if(p.frame.approved||chunks.size!==64||p.chunks.length!==64||p.chunks.some(k=>!c.domainPartitions[site]?.includes(k)))
   throw Error('original planet chunk partition mismatch');
  const placements=Object.values(c.placements).filter(x=>x.package===packageId);
  if(!placements.length||placements.some(x=>!chunks.has(x.sourceChunk)))throw Error('unreviewed planet placement');
  const assets=new Set(placements.map(x=>x.assetId)),visual=new Map<string,VisualPin>(),notices=new Map<string,Pin>(),support=new Map<string,Sidecar>();
  function include(uri:string){
   if(uri.startsWith('assets-source/goal-world/alien-world/')){
    const n=c.resourceIndex[uri];
    if(!n||n.path!==uri||!uri.endsWith('.md'))throw Error('unreviewed planet attribution '+uri);
    notices.set(uri,n);return;
   }
   if(visual.has(uri))return;
   const x=c.resourceIndex[uri];
   if(!x||x.uri!==uri||!uri.startsWith('/models/')||x.path!=='public'+uri)throw Error('unreviewed planet dependency '+uri);
   visual.set(uri,x);for(const dependency of x.externalDependencies??[])include(dependency);
  }
  for(const id of assets){
   const def=c.assetDefinitions[id],s=c.sidecarIndex[id];
   if(!def||!s||s.mountAllowed!==false)throw Error('planet asset has no reviewed provider');
   for(const dependency of def.dependencies)assets.add(dependency);
   for(const x of def.visual.lods)include(x.uri);
   for(const uri of s.sourceReferences)include(uri);
   support.set(id,s);
  }
  const index={path:p.index,sha256:p.indexSha256};
  return {site,packageId,legacyReferenceOnly:p.frame.legacyReferenceOnly,
   chunks:p.chunks,placements,visual: [...visual.values()],notices:[...notices.values()],support:[...support],index,
   authority:'none',mountAllowed:false,entryAllowed:false} as const;
 }
 /** Resolve the exported pad top, not a guessed level or legacy anchor.
  * Only return source geometry; the gameplay host has not accepted a landing. */
 function readAuthoredPad(site:string){
  const district=select(site);if(!district)return;
  const placed=district.placements.filter(r=>r.sourceInstanceId==='landing-pad');
  const landmark=JSON.parse(read(district.index).toString('utf8'));
  const pad=placed[0],support=district.support.find(([id])=>id===pad?.assetId)?.[1];
  const triplet=(x:unknown):x is [number,number,number]=>Array.isArray(x)&&x.length===3&&x.every(Number.isFinite);
  const t=pad?.compiledTransform;
  if(placed.length!==1||!t||!support||landmark.domainId!==site||!triplet(t.position)||
   t.rotation.join()!=='0,0,0,1'||t.scale.join()!=='1,1,1')throw Error('original landing pad placement mismatch');
  const s=JSON.parse(read(support.source).toString('utf8'));
  const top=s.polygon;
  if(s.kind!=='pad'||!Array.isArray(top)||top.length!==4||!top.every(triplet)||top.some(p=>p[2]!==top[0]![2]))
   throw Error('original landing pad support mismatch');
  const source=t.position;
  const world=top.map(p=>[source[0]+p[0],source[1]+p[1],source[2]+p[2]] as const);
  const edges=world.map((p,i)=>{
   const q=world[(i+1)%world.length]!;
   return {e:p[0],n:p[1],dx:q[0]-p[0],dy:q[1]-p[1],length:Math.hypot(q[0]-p[0],q[1]-p[1])};
  });
  if(edges.some((x,i)=>{const y=edges[(i+1)%edges.length]!;return x.length<=0||x.dx*y.dy-x.dy*y.dx<=0;}))
   throw Error('original landing pad perimeter is not positively wound convex support');
  type Fixture={centerENH:[number,number,number];sizeENH:[number,number,number];yawRadians:number};
  const raw=s.obstacles;
  if(!Array.isArray(raw)||raw.length!==4||!raw.every(x=>triplet(x.centerENH)&&triplet(x.sizeENH)&&
   x.sizeENH.every((v:number)=>v>0)&&Number.isFinite(x.yawRadians)))throw Error('original landing pad fixtures are incomplete');
  const fixtures=(raw as Fixture[]).map(x=>({center:x.centerENH.map((v,i)=>v+source[i]!),size:x.sizeENH,
   co:Math.cos(x.yawRadians),si:Math.sin(x.yawRadians)}));
  const topHeight=world[0]![2];
  /** Only this pad and its four physical posts; never a full route/host grant. */
  function hasPadClearance(e:number,n:number,radius:number,bodyHeight:number){
   if(![e,n,radius,bodyHeight].every(Number.isFinite)||radius<=0||bodyHeight<=0||
    edges.some(x=>(x.dx*(n-x.n)-x.dy*(e-x.e))/x.length<radius))return false;
   return !fixtures.some(({center,size,co,si})=>{
    if(center[2]!+size[2]/2<=topHeight||center[2]!-size[2]/2>=topHeight+bodyHeight)return false;
    const de=e-center[0]!,dn=n-center[1]!;
    return Math.hypot(Math.max(0,Math.abs(de*co+dn*si)-size[0]/2),
     Math.max(0,Math.abs(dn*co-de*si)-size[1]/2))<=radius;
   });
  }
  const a=landmark.landingCandidateENH,b=landmark.returnCandidateENH;
  if(!triplet(a)||!triplet(b)||[a,b].some(p=>Math.abs(p[2]-topHeight)>1e-6||!hasPadClearance(p[0],p[1],.27,1.65)))
   throw Error('original landing/return anchor has no authored pad clearance');
  return {site,assetId:pad!.assetId,arrive:a,returnFrom:b,world,hasPadClearance,authority:'none',mountAllowed:false} as const;
 }
 /** Read only the authored terrain triangles. Pads/obstacles/capsule checks
  * belong to the eventual joint host, not this closed source reader. */
 function readTerrainSurface(site:string){
  const district=select(site);if(!district)return;
  const byAsset=new Map(district.support),near=new Map(district.visual.map(x=>[x.uri.split('/').at(-1),x.sha256]));
  const heights=new Map<string,number[][]>();
  for(const p of district.placements){
   const side=byAsset.get(p.assetId);
   if(side?.category!=='heightfield-provider-required')continue;
   const key=p.sourceInstanceId,m=/^terrain-([0-7])-([0-7])$/.exec(key),t=p.compiledTransform;
   if(!m||heights.has(key)||t.position.join()!==[Number(m[1])*64,Number(m[2])*64,0].join()||
    t.rotation.join()!=='0,0,0,1'||t.scale.join()!=='1,1,1')throw Error('original planet terrain placement mismatch');
   const x=JSON.parse(read(side.source).toString('utf8')),ys=x.heightsEN;
   const nearSha=near.get(key+'-lod0.glb');
   if(!nearSha||x.nearSha256!==nearSha||x.kind!=='exact-triangulated-heightfield'||x.supports!==true||
    x.spacingMetres!==2||x.resolution!==33||x.diagonal!=='(e,n)->(e+1,n+1)'||
    !Array.isArray(ys)||ys.length!==33||ys.some(row=>!Array.isArray(row)||row.length!==33||!row.every(Number.isFinite)))
    throw Error('original planet terrain grid does not match its near mesh');
   heights.set(key,ys);
  }
  if(heights.size!==64)throw Error('original planet terrain partition is incomplete');
  const tile=(e:number,n:number)=>heights.get('terrain-'+e+'-'+n)!;
  for(let e=0;e<8;e++)for(let n=0;n<8;n++)for(let k=0;k<=32;k++){
   const own=tile(e,n);
   if((e<7&&own[32]![k]!==tile(e+1,n)[0]![k])||(n<7&&own[k]![32]!==tile(e,n+1)[k]![0]))
    throw Error('original planet terrain seam mismatch');
  }
  function sample(east:number,north:number){
   if(!Number.isFinite(east)||!Number.isFinite(north)||east<0||north<0||east>512||north>512)return;
   const te=Math.min(7,Math.floor(east/64)),tn=Math.min(7,Math.floor(north/64)),g=tile(te,tn);
   const x=(east-te*64)/2,y=(north-tn*64)/2,i=Math.min(31,Math.floor(x)),j=Math.min(31,Math.floor(y));
   const u=x-i,v=y-j,a=g[i]![j]!,d=g[i+1]![j+1]!;
   // Match the exact two indexed GLB triangles; bilinear interpolation is
   // wrong in nonplanar cells and can disagree at player feet.
   return u>=v?a+(g[i+1]![j]!-a)*(u-v)+(d-a)*v:a+(g[i]![j+1]!-a)*(v-u)+(d-a)*u;
  }
  return {sample,tiles:heights.size,authority:'none',mountAllowed:false} as const;
 }
 /** Survey the four midpoint crossings from the original pad to the
  * authored terrain. This is only pad/terrain source evidence: each district
  * must still pass a real dismount and return with all nearby S installed. */
 function surveyPadExits(site:string){
  const pad=readAuthoredPad(site),terrain=readTerrainSurface(site);
  if(!pad||!terrain)return;
  const [e,n,h]=pad.arrive,r=.27,body=1.65;
  const routes=pad.world.map((a,i)=>{
   const b=pad.world[(i+1)%pad.world.length]!,edgeE=(a[0]+b[0])/2,edgeN=(a[1]+b[1])/2;
   const de=edgeE-e,dn=edgeN-n,span=Math.hypot(de,dn),ue=de/span,un=dn/span;
   const feet=[];
   for(let d=-1;d<=2;d+=.125){
    const east=edgeE+ue*d,north=edgeN+un*d,soil=terrain.sample(east,north);
    if(soil===undefined||!Number.isFinite(soil)||soil>h+.001)
     throw Error('original pad edge is outside terrain or buried by it');
    const clearOnPad=d<=-r?pad.hasPadClearance(east,north,r,body):undefined;
    if(clearOnPad===false)throw Error('original post obstructs a pad exit midpoint');
    feet.push({east,north,height:d<=0?h:soil,soil,clearOnPad});
   }
   const largestStep=feet.reduce((max,p,i)=>i?Math.max(max,Math.abs(p.height-feet[i-1]!.height)):max,0);
   if(largestStep>.43)throw Error('authored pad cannot meet ordinary player step height at edge');
   return {edge:[edgeE,edgeN] as const,feet,largestStep};
  });
  return {site,routes,authority:'none',mountAllowed:false,entryAllowed:false} as const;
 }
 return {select,read,readAuthoredPad,readTerrainSurface,surveyPadExits} as const;
}
