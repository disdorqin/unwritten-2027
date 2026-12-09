/** Consume C17's one synchronous selected terrain provider.
 * No generation, alternate height field, worker RPC, authority or host mutation.
 * The caller supplies an immutable binding for one committed selection epoch.
 * Never silently follow a native fallback after the authored site is retired. */
import type {BodyId,ENH} from './system.ts';
type V=[number,number,number];
type Identity={key:string;meshHash:string;generation:number};
type Hit={height:number;normal:V;bodyFixed:V;triangle:number;kind:'chart'|'transition'|'native';key:string;identity:Identity;selectionRevision:number;authority:'none';mountAllowed:false};
type Segment={samples:number;maxStepM:number;maxSlopeDegrees:number;selectionRevision:number;mountAllowed:false};
export interface SelectedSiteRef {site:string;selectionKey:string;meshHash:string;sourceDigest:string;generation:number}
export interface SelectedTerrainProvider<S extends SelectedSiteRef>{
 readonly version:1;readonly authority:'none';readonly mountAllowed:false;
 query(direction:V):Hit|undefined;
 probeSegment(site:S,from:V,to:V):Segment|undefined;
}
export interface SelectedTerrainBinding<S extends SelectedSiteRef>{
 readonly body:BodyId;readonly radiusM:number;readonly site:S;readonly selectionRevision:number;
 readonly anchor:V;readonly east:V;readonly north:V;readonly up:V;
}
export interface SelectedTerrainLease{
 /** Trusted host readback, not a client or visual-only flag. */
 readonly selectionRevision:number;readonly siteActive:boolean;
 readonly ownerReady:(identity:Readonly<Identity>)=>boolean;
}
const finite=(p:readonly number[])=>Array.isArray(p)&&p.length===3&&p.every(Number.isFinite);
const dot=(a:readonly number[],b:readonly number[])=>a.reduce((s,x,i)=>s+x*b[i]!,0);
const len=(p:readonly number[])=>Math.hypot(...p);
const unit=(p:V):V=>p.map(x=>x/len(p)) as V;
const hash=(s:string)=>typeof s==='string'&&/^[0-9a-f]{64}$/.test(s);
const bodyOf=(site:string):BodyId|undefined=>/^candidate-x0[1-6]$/.test(site)?(['red','garden','silent'] as const)[Math.floor((Number(site.slice(-2))-1)/2)]:undefined;
export function bindSelectedTerrain<S extends SelectedSiteRef>(provider:SelectedTerrainProvider<S>,b:SelectedTerrainBinding<S>,readLease:()=>SelectedTerrainLease|null){
 if(provider.version!==1||provider.authority!=='none'||provider.mountAllowed!==false||b.radiusM!==500000||bodyOf(b.site.site)!==b.body||
 !hash(b.site.meshHash)||!hash(b.site.sourceDigest)||!Number.isSafeInteger(b.site.generation)||b.site.generation<1||
 !Number.isSafeInteger(b.selectionRevision)||b.selectionRevision<1||![b.anchor,b.east,b.north,b.up].every(finite)||
 ![b.east,b.north,b.up].every(v=>Math.abs(len(v)-1)<1e-8)||Math.max(Math.abs(dot(b.east,b.north)),Math.abs(dot(b.east,b.up)),Math.abs(dot(b.north,b.up)))>1e-8)throw Error('invalid selected terrain binding');
 const key=JSON.parse(b.site.selectionKey),family=JSON.parse(key[1]);
 if(key[2]!==b.site.site||key[4]!==b.site.sourceDigest||family[0]!=='cosmos'||family[2].radius!==b.radiusM||family[2].id!==({red:'red-gravel',garden:'floating-garden',silent:'silent-signal'}[b.body])||
 JSON.stringify([key[15],key[16],key[17],key[18]])!==JSON.stringify([b.anchor,b.east,b.north,b.up]))throw Error('site frame/identity mismatch');
 const anchor=[...b.anchor] as V,east=[...b.east] as V,north=[...b.north] as V,up=[...b.up] as V;
 const epoch=b.selectionRevision,radius=b.radiusM,site=b.site,siteKey=site.selectionKey,siteHash=site.meshHash,siteGeneration=site.generation,siteId=site.site,siteSource=site.sourceDigest;
 // The C provider keys bindings by the original site object. Keep that
 // reference, but fail closed if its identity or the committed lease changes.
 const read=()=>{if(site.selectionKey!==siteKey||site.meshHash!==siteHash||site.generation!==siteGeneration||site.site!==siteId||site.sourceDigest!==siteSource)return;const l=readLease();return l&&l.siteActive===true&&l.selectionRevision===epoch?l:undefined;};
 const chartPoint=(p:ENH):V=>anchor.map((x,i)=>x+(p[0]-64)*east[i]+(p[1]-64)*north[i]+p[2]*up[i]) as V;
 function query(direction:V){
  if(!finite(direction)||len(direction)<=0||!Number.isFinite(len(direction))||!read())return;
  const d=unit(direction),h=provider.query(d),l=read();
  if(!h||!l||h.selectionRevision!==epoch||h.mountAllowed!==false||h.authority!=='none'||!['chart','transition','native'].includes(h.kind)||
  !finite(h.normal)||Math.abs(len(h.normal)-1)>1e-5||!finite(h.bodyFixed)||!Number.isFinite(h.height)||!Number.isSafeInteger(h.triangle)||h.triangle<0||
  Math.abs(len(h.bodyFixed)-radius-h.height)>1e-4||dot(unit(h.bodyFixed),d)<1-1e-10||
  !hash(h.identity.meshHash)||!Number.isSafeInteger(h.identity.generation)||h.identity.generation<0||!l.ownerReady(h.identity))return;
  if(h.kind!=='native'&&(h.identity.key!==siteKey||h.identity.meshHash!==siteHash||h.identity.generation!==siteGeneration))return;
  if(!read())return; // ownerReady is an external readback; recheck epoch after it.
  const rel=h.bodyFixed.map((v,i)=>v-anchor[i]),enh:ENH=[dot(rel,east)+64,dot(rel,north)+64,dot(rel,up)];
  return {kind:h.kind,bodyFixed:[...h.bodyFixed] as V,enh,normal:[...h.normal] as V,slopeDegrees:Math.acos(Math.max(-1,Math.min(1,dot(d,h.normal))))*180/Math.PI,
   radialHeightM:h.height,identity:{...h.identity},selectionRevision:epoch,mountAllowed:false as const};
 }
 return {query,
  queryChart(p:ENH){if(!finite(p))return;return query(chartPoint(p));},
  /** Exact local E/N support for an AB-style planar foot query. A radial
   *  ray from an approximate height generally lands at a different E/N.
   *  Iterate only the ray origin, never interpolate or regenerate terrain.
   *  At an owner discontinuity or failed convergence return no support. */
  queryLocal(e:number,n:number,heightHint=0){
   if(![e,n,heightHint].every(Number.isFinite))return;
   let height=heightHint;
   for(let i=0;i<5;i++){
    const h=query(chartPoint([e,n,height]));if(!h)return;
    if(Math.hypot(h.enh[0]-e,h.enh[1]-n)<=1e-6){
     const normal:V=[dot(h.normal,east),dot(h.normal,north),dot(h.normal,up)];
     return {...h,localNormal:normal};
    }
    height=h.enh[2];
   }
  },
  probeCorridor(from:V,to:V){
   const a=query(from),z=query(to);if(!a||!z)return;
   const r=provider.probeSegment(site,from,to),lease=read();
   // An endpoint V/S lease may have been withdrawn while a segment was
   // computed even when the selection revision is unchanged. Never return
   // a walkable corridor using those stale endpoint witnesses.
   if(!r||!lease||!lease.ownerReady(a.identity)||!lease.ownerReady(z.identity)||!read()||r.selectionRevision!==epoch||r.mountAllowed!==false||!Number.isSafeInteger(r.samples)||r.samples<2||!Number.isFinite(r.maxStepM)||r.maxStepM<0||r.maxStepM>.18||!Number.isFinite(r.maxSlopeDegrees)||r.maxSlopeDegrees<0||r.maxSlopeDegrees>30)return;
   return {from:a,to:z,...r,terrainOnly:true as const,requiresBodyClearance:true as const};
  },mountAllowed:false as const};
}
