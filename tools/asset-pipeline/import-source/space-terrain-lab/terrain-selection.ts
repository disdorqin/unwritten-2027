/** Candidate-only atomic terrain ownership. V and S read the SAME published
 * snapshot. No scene mutation, permission, or second height algorithm here.
 * AB stages actual resources and binds this transaction to the one frame commit. */
import {digestAsync,concatBytes} from './byte-hash.ts';
import {canReplaceParent,meshSurfaceAt,stitchEdges,type Edge,type Patch} from './patch.ts';
import {direction,type Region} from './cosmos-core.ts';
import {assertNewSphereScope} from './sphere-scope.ts';
import {nativeSeamProof,sharedNativeEdge} from './native-lod-seam.ts';
type V=[number,number,number];
export type MeshIdentity={key:string;meshHash:string;generation:number};
type Ready={visual:MeshIdentity;support:MeshIdentity|null};
export type NativeResource={patch:Patch;meshHash:string;generation:number;ready:Ready};
export type SiteResource={site:string;selectionKey:string;sourceDigest:string;meshHash:string;generation:number;mesh:{origin:Float64Array;positions:Float32Array;indices:Uint16Array;normals:Float32Array};coverage:{face:number;level:number;i0:number;i1:number;j0:number;j1:number;coveredRegions:Region[];borderRegions:Region[]};tileRefs:readonly {id:string;visualSha256:string;supportSha256:string}[]};
type SiteReady={transition:Ready;chart:readonly {id:string;visualSha256:string;supportSha256:string;generation:number}[];border:readonly {region:Region;identity:MeshIdentity}[]};
const key=(r:Region)=>[r.face,r.level,r.i,r.j].join('/'),validRegion=(r:Region)=>Number.isInteger(r.face)&&r.face>=0&&r.face<6&&Number.isInteger(r.level)&&r.level>=0&&r.level<=22&&[r.i,r.j].every(i=>Number.isInteger(i)&&i>=0&&i<2**r.level);
const contains=(a:Region,b:Region)=>a.face===b.face&&a.level<=b.level&&Math.floor(b.i/2**(b.level-a.level))===a.i&&Math.floor(b.j/2**(b.level-a.level))===a.j;
const overlaps=(a:Region,b:Region)=>contains(a,b)||contains(b,a);
const same=(a:MeshIdentity|null,b:MeshIdentity)=>!!a&&a.key===b.key&&a.meshHash===b.meshHash&&a.generation===b.generation;
const idOf=(n:NativeResource):MeshIdentity=>({key:n.patch.key,meshHash:n.meshHash,generation:n.generation});
const identity=(s:SiteResource):MeshIdentity=>({key:s.selectionKey,meshHash:s.meshHash,generation:s.generation});
const readyNative=(n:NativeResource,support:boolean)=>same(n.ready.visual,idOf(n))&&(!support||same(n.ready.support,idOf(n)));
const relation=(r:Region,s:SiteResource)=>s.coverage.coveredRegions.some(q=>contains(q,r))?'inside':s.coverage.coveredRegions.some(q=>contains(r,q))?(s.coverage.coveredRegions.filter(q=>contains(r,q)).length===4**(s.coverage.level-r.level)?'inside':'partial'):'outside';
const hashRE=/^[0-9a-f]{64}$/;
function assertSite(s:SiteResource){
 if(!/^candidate-x0[1-6]$/.test(s.site)||!hashRE.test(s.meshHash)||!hashRE.test(s.sourceDigest)||!Number.isSafeInteger(s.generation)||s.generation<0)throw Error('bad site identity');
 const c=s.coverage;if(c.level!==12||c.coveredRegions.length<1||c.coveredRegions.length>144||c.coveredRegions.length!==(c.i1-c.i0+1)*(c.j1-c.j0+1))throw Error('invalid site window');
 const cells=new Set(c.coveredRegions.map(key));if(cells.size!==c.coveredRegions.length||c.coveredRegions.some(r=>!validRegion(r)||r.face!==c.face||r.level!==12||r.i<c.i0||r.i>c.i1||r.j<c.j0||r.j>c.j1))throw Error('invalid covered cells');
 const required=new Set<string>();for(let i=c.i0;i<=c.i1;i++){required.add(key({face:c.face,level:12,i,j:c.j0-1}));required.add(key({face:c.face,level:12,i,j:c.j1+1}));}for(let j=c.j0;j<=c.j1;j++){required.add(key({face:c.face,level:12,i:c.i0-1,j}));required.add(key({face:c.face,level:12,i:c.i1+1,j}));}
 if(c.borderRegions.length!==required.size||c.borderRegions.some(r=>!validRegion(r)||!required.delete(key(r))))throw Error('invalid border cells');
 if(s.tileRefs.length!==64||new Set(s.tileRefs.map(t=>t.id)).size!==64||s.tileRefs.some(t=>!hashRE.test(t.visualSha256)||!hashRE.test(t.supportSha256)))throw Error('invalid chart resources');
 const parsed=JSON.parse(s.selectionKey);if(parsed[2]!==s.site||parsed[4]!==s.sourceDigest||parsed[6]!==c.face||parsed[7]!==c.level||parsed[8]!==c.i0||parsed[9]!==c.i1||parsed[10]!==c.j0||parsed[11]!==c.j1)throw Error('selection key mismatch');
}
export function createTerrainSelection(domainId:string,family:string){
 assertNewSphereScope(domainId);
 type SiteState={resource:SiteResource;oldNative:NativeResource[];status:'pending'|'active';covered:Set<string>};
 let revision=0,native=new Map<string,NativeResource>(),sites=new Map<string,SiteState>();const verifiedNative=new WeakSet<NativeResource>(),verifiedSite=new WeakSet<SiteResource>(),stitchDependencies=new WeakMap<NativeResource,NativeResource[]>();
 const assertNative=(n:NativeResource)=>{if(!verifiedNative.has(n)||n.patch.family!==family||!validRegion(n.patch.region)||!readyNative(n,false))throw Error('native not verified/prepared');};
 const commit=(n:Map<string,NativeResource>,s:Map<string,SiteState>)=>{native=n;sites=s;revision++;return snapshot();};
 const snapshot=()=>({revision,domainId,native:[...native.values()].map(n=>({resource:n,visual:true,support:readyNative(n,true)&&n.patch.region.level>=11&&!([...sites.values()].some(s=>s.status==='pending'&&relation(n.patch.region,s.resource)==='inside')),pendingSupportMasks:[...sites.values()].filter(s=>s.status==='pending'&&relation(n.patch.region,s.resource)==='partial').flatMap(s=>s.resource.coverage.coveredRegions)})),sites:[...sites.values()].map(s=>({resource:s.resource,visual:s.status==='active',support:s.status==='active',status:s.status})),mountAllowed:false as const});
 async function verifyNative(n:NativeResource){
  if(n.patch.family!==family||!validRegion(n.patch.region)||!readyNative(n,false)||!Number.isSafeInteger(n.generation)||n.generation<0)throw Error('wrong native family/readiness');
  const p=n.patch,expected=JSON.stringify([family,p.region.face,p.region.level,p.region.i,p.region.j,p.res]),d=direction(p.region,.5,.5);if(p.key!==expected||p.radius!==JSON.parse(family)[2].radius||p.origin.length!==3||[d.x,d.y,d.z].some((v,i)=>Math.abs(v*p.radius-p.origin[i])>1e-8)||p.heights.length!==p.res*p.res||p.positions.length!==p.heights.length*3||p.normals.length!==p.positions.length||p.indices.length!==(p.res-1)**2*6||!p.positions.every(Number.isFinite)||!p.indices.every(i=>i<p.heights.length))throw Error('native mesh frame/shape mismatch');
  if(await digestAsync(concatBytes([n.patch.heights,n.patch.positions,n.patch.indices,n.patch.normals]))!==n.meshHash)throw Error('native mesh hash mismatch');
  verifiedNative.add(n);return n;
 }
 /** Accept the exact existing stitchEdges output, not a second patch
  * generation function. The caller stages V and S for that returned hash. */
 type Neighbor={edge:Edge;coarse:NativeResource;coarseEdge:Edge};
 async function verifyStitchedNative(n:NativeResource,base:NativeResource,neighbors:readonly Neighbor[]){
  assertNative(base);if(stitchDependencies.has(base)||!neighbors.length||neighbors.length>4||n.patch.family!==family||!readyNative(n,true)||!Number.isSafeInteger(n.generation)||n.generation<base.generation||key(n.patch.region)!==key(base.patch.region))throw Error('invalid stitched native candidate');
  for(const x of neighbors){assertNative(x.coarse);const edge=sharedNativeEdge(base.patch,x.coarse.patch);if(!edge||edge.fine!==base.patch||edge.coarse!==x.coarse.patch||edge.edge!==x.edge||edge.coarseEdge!==x.coarseEdge)throw Error('not actual selected coarse edge');}
  const result=stitchEdges(base.patch,neighbors.map(x=>({edge:x.edge,coarse:x.coarse.patch,coarseEdge:x.coarseEdge})));
  const p=n.patch,q=result.patch,h=await digestAsync(concatBytes([p.heights,p.positions,p.indices,p.normals])),expected=await digestAsync(concatBytes([q.heights,q.positions,q.indices,q.normals]));
  if(result.maxGap>.002||result.cornerGap>.002||p.key!==q.key||p.res!==q.res||p.radius!==q.radius||p.origin.length!==3||!p.origin.every((v,i)=>v===q.origin[i])||h!==expected||h!==n.meshHash)throw Error('stitched V/S mesh identity mismatch');
  verifiedNative.add(n);stitchDependencies.set(n,neighbors.map(x=>x.coarse));return n;
 }
 function assertStitchDependencies(next:Map<string,NativeResource>){for(const n of next.values())for(const d of stitchDependencies.get(n)??[])if(next.get(key(d.patch.region))!==d)throw Error('stale coarse dependency; restitch in same transaction');}
 function assertSeams(next:Map<string,NativeResource>,changed:Iterable<NativeResource>){
  assertStitchDependencies(next);
  for(const a of changed)for(const b of next.values()){if(a===b)continue;const proof=nativeSeamProof(a.patch,b.patch);if(proof&&proof.maxGapM>.002)throw Error('native LOD seam exceeds 2mm; retain parent '+JSON.stringify(proof));}
 }
 async function verifySite(s:SiteResource){
  assertSite(s);if(JSON.parse(s.selectionKey)[1]!==family)throw Error('site native family mismatch');
  if(await digestAsync(concatBytes([s.mesh.positions,s.mesh.indices,s.mesh.normals]))!==s.meshHash||s.mesh.origin.length!==3||!s.mesh.origin.every((v,i)=>v===JSON.parse(s.selectionKey)[15][i])||s.mesh.positions.length%3||s.mesh.normals.length!==s.mesh.positions.length||s.mesh.indices.length%3||!s.mesh.positions.every(Number.isFinite)||!s.mesh.indices.every(i=>i<s.mesh.positions.length/3))throw Error('site mesh hash/shape mismatch');
  verifiedSite.add(s);return s;
 }
 function installNative(n:NativeResource){return installNativeBatch([n]);}
 // Initial complete neighboring selection can use the same strict gate.
 function installNativeBatch(resources:readonly NativeResource[]){
  if(!resources.length)throw Error('empty native batch');const next=new Map(native);
  for(const n of resources){assertNative(n);if([...sites.values()].some(s=>s.status==='active'&&relation(n.patch.region,s.resource)!=='outside')||[...next.values()].some(x=>overlaps(n.patch.region,x.patch.region)))throw Error('overlapping native owner');next.set(key(n.patch.region),n);}
  assertSeams(next,resources);return commit(next,new Map(sites));
 }
 function replaceParent(parent:Region,children:NativeResource[],restitch:NativeResource[]=[]){
  const p=native.get(key(parent));if(!p||children.some(c=>c.generation<=p.generation))throw Error('missing/stale parent');if([...sites.values()].some(s=>s.status==='active'&&s.resource.coverage.borderRegions.some(r=>key(r)===key(parent))))throw Error('active site requires fixed-level border lease');
  children.forEach(assertNative);
  if(!canReplaceParent(parent,children.map(c=>({region:c.patch.region,ready:readyNative(c,false),supportReady:readyNative(c,true)}))))throw Error('parent retained until four ready children');
  if(children.some(c=>[...sites.values()].some(s=>s.status==='active'&&relation(c.patch.region,s.resource)!=='outside')))throw Error('active site owns region');
  const next=new Map(native);next.delete(key(parent));for(const c of children)next.set(key(c.patch.region),c);
  const changed=new Map(children.map(c=>[key(c.patch.region),c]));for(const n of restitch){assertNative(n);const k=key(n.patch.region),old=native.get(k);if(!old||k===key(parent)||n.generation<=old.generation||!readyNative(n,true)||[...sites.values()].some(s=>s.status==='active'&&(relation(n.patch.region,s.resource)!=='outside'||s.resource.coverage.borderRegions.some(r=>key(r)===k))))throw Error('invalid neighbor restitch');if(changed.has(k))throw Error('duplicate replacement');next.set(k,n);changed.set(k,n);}
  // Validate real emitted geometry against final neighboring owners before
  // publishing any V/S changes. No missing seam is hidden by a skirt.
  assertSeams(next,changed.values());return commit(next,new Map(sites));
 }
 /** Reverse a split using a freshly staged parent and exact neighbor
  * replacements. Caller retains leases until this commit succeeds. */
 function restoreParent(parent:NativeResource,restitch:NativeResource[]=[],occupants:number){
  assertNative(parent);if(occupants!==0||!readyNative(parent,true))throw Error('occupied or unprepared parent rollback');
  const p=parent.patch.region,k=key(p),children=[0,1].flatMap(i=>[0,1].map(j=>native.get(key({face:p.face,level:p.level+1,i:p.i*2+i,j:p.j*2+j}))));
  if(children.some(c=>!c||c.generation>=parent.generation)||native.has(k))throw Error('missing or stale rollback children');
  if([...sites.values()].some(s=>s.status==='active'&&(relation(p,s.resource)!=='outside'||s.resource.coverage.borderRegions.some(r=>contains(p,r)))))throw Error('active site retains fixed coverage');
  const next=new Map(native);for(const c of children)next.delete(key(c!.patch.region));next.set(k,parent);
  const changed=new Map([[k,parent]]);for(const n of restitch){assertNative(n);const id=key(n.patch.region),old=next.get(id);if(!old||changed.has(id)||n.generation<=old.generation||!readyNative(n,true)||[...sites.values()].some(s=>s.status==='active'&&(relation(n.patch.region,s.resource)!=='outside'||s.resource.coverage.borderRegions.some(r=>key(r)===id))))throw Error('invalid rollback neighbor');next.set(id,n);changed.set(id,n);}
  assertSeams(next,changed.values());return commit(next,new Map(sites));
 }
 function stageSite(s:SiteResource,occupants:number){
  if(!verifiedSite.has(s)||occupants!==0||sites.has(s.site)||[...sites.values()].some(x=>x.resource.coverage.coveredRegions.some(r=>relation(r,s)!=='outside')))throw Error('site unavailable/overlapping/occupied');
  const next=new Map(sites);next.set(s.site,{resource:s,oldNative:[],status:'pending',covered:new Set(s.coverage.coveredRegions.map(key))});return commit(new Map(native),next);
 }
 function activateSite(site:string,generation:number,r:SiteReady){
  const s=sites.get(site);if(!s||s.status!=='pending'||s.resource.generation!==generation)throw Error('stale site');
  const x=s.resource,i=identity(x);if(!same(r.transition.visual,i)||!same(r.transition.support,i))throw Error('transition V/S identity mismatch');
  const chart=new Map(r.chart.map(t=>[t.id,t]));if(r.chart.length!==64||chart.size!==64||x.tileRefs.some(t=>{const a=chart.get(t.id);return !a||a.generation!==generation||a.visualSha256!==t.visualSha256||a.supportSha256!==t.supportSha256;}))throw Error('chart V/S missing');
  const border=new Map(r.border.map(t=>[key(t.region),t.identity]));if(r.border.length!==x.coverage.borderRegions.length||border.size!==r.border.length||x.coverage.borderRegions.some(q=>{const n=native.get(key(q));return !n||!readyNative(n,true)||!same(border.get(key(q))??null,idOf(n));}))throw Error('exact border not ready');
  const old=[...native.values()].filter(n=>relation(n.patch.region,x)!=='outside');if(old.some(n=>relation(n.patch.region,x)==='partial'))throw Error('retain partially overlapping parent; split first');
  if(x.coverage.coveredRegions.some(q=>old.filter(n=>contains(n.patch.region,q)).length!==1))throw Error('native parent coverage incomplete');
  const next=new Map(native);for(const n of old)next.delete(key(n.patch.region));const ss=new Map(sites);ss.set(site,{...s,oldNative:old,status:'active'});assertStitchDependencies(next);return commit(next,ss);
 }
 function deactivateSite(site:string,generation:number,occupants:number){
  const s=sites.get(site);if(!s||s.resource.generation!==generation||occupants!==0)throw Error('cannot remove occupied/stale site');
  const next=new Map(native),ss=new Map(sites);for(const n of s.oldNative){assertNative(n);if([...next.values()].some(q=>overlaps(q.patch.region,n.patch.region)))throw Error('rollback overlap');next.set(key(n.patch.region),n);}ss.delete(site);assertStitchDependencies(next);return commit(next,ss);
 }
 function supportOwner(region:Region){
  if(!validRegion(region))return;
  const parentAt=(l:number)=>{const d=2**(region.level-l);return {face:region.face,level:l,i:Math.floor(region.i/d),j:Math.floor(region.j/d)};};
  let owner:SiteState|undefined;for(const s of sites.values()){const rel=region.level>=s.resource.coverage.level?(s.covered.has(key(parentAt(s.resource.coverage.level)))?'inside':'outside'):relation(region,s.resource);if(rel==='outside')continue;if(rel!=='inside'||s.status!=='active'||owner)return;owner=s;}
  if(owner)return {kind:'site' as const,resource:owner.resource};
  // Native ownership is non-overlapping: lookup the exact cell and ancestors,
  // not a linear search over every resident terrain patch.
  for(let l=region.level;l>=11;l--){const q=native.get(key(parentAt(l)));if(q&&readyNative(q,true))return {kind:'native' as const,resource:q};}
  return undefined;
 }
 function siteQueryState(site:string){
  const s=sites.get(site);if(!s||s.status!=='active')return undefined;
  const x=s.resource;if(x.coverage.borderRegions.some(r=>{const n=native.get(key(r));return !n||!readyNative(n,true);}))return undefined;
  return {selectionKey:x.selectionKey,chartV:true,chartS:true,transitionV:true,transitionS:true,borderReady:x.coverage.borderRegions,generation:x.generation,expectedGeneration:x.generation};
 }
 function sampleNative(region:Region,u:number,v:number){
  if(!validRegion(region)||![u,v].every(x=>Number.isFinite(x)&&x>=0&&x<=1))return undefined;
  const owner=supportOwner(region);if(owner?.kind!=='native')return undefined;
  const p=owner.resource.patch,r=p.region,d=2**(region.level-r.level),a=(region.i+u)/d-r.i,b=(region.j+v)/d-r.j;
  return {key:p.key,...meshSurfaceAt(p,a,b)};
 }
 return {snapshot,currentRevision:()=>revision,isSiteActive:(s:SiteResource)=>sites.get(s.site)?.status==='active'&&sites.get(s.site)?.resource===s,verifyNative,verifyStitchedNative,verifySite,installNative,installNativeBatch,replaceParent,restoreParent,stageSite,activateSite,deactivateSite,supportOwner,siteQueryState,sampleNative};
}
