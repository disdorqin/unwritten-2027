/** D12 six source-reviewed facility hinges. Pure per-tick proposal only:
 * AB owns the clock, complete accepted occupancy, leases, animation/physics
 * atomic commit and CAS. No local state or permission is stored here. */
export type V=readonly [number,number,number];
type Q=readonly [number,number,number,number];
type Box=Readonly<{min:V;max:V}>;
type Transform=Readonly<{position:V;rotation:Q;scale:V}>;
const freezeV=(v:V)=>Object.freeze([...v]) as V;
const freezeQ=(q:Q)=>Object.freeze([...q]) as Q;
const transform=(p:V,q:Q):Transform=>Object.freeze({position:freezeV(p),rotation:freezeQ(q),scale:freezeV([1,1,1])});
const finite=(p:unknown):p is V=>Array.isArray(p)&&p.length===3&&p.every(Number.isFinite);
const near=(a:V,b:V,eps=1e-7)=>Math.hypot(...a.map((x,i)=>x-b[i]))<=eps;
const hash=(s:unknown)=>typeof s==='string'&&/^[0-9a-f]{64}$/.test(s);
const id=(s:unknown)=>typeof s==='string'&&/^[A-Za-z0-9_.:-]{1,180}$/.test(s);
export const FACILITY_DOOR_SOURCE=Object.freeze({
 variantSha256:'636ddf7b3f1f244fdb4b437eaeed4db6c5022a4fcdc2cfe1df73c16ebf115ad2',
 leafSidecarSha256:'269d5abb2fc2ef9758042a14ca468a8fe9acd066eee00dcdfbec0e968581cd87',
 movingSidecarSha256:'5a1d9e79f2de4eb61830f04259170b3be57e6bd96a34b886e14400146962a431',
 fixedSidecarSha256:'d3918bcc6e8b7c872678daed9a1f8c42f1b73d440b9d68fe98e60e566c5e72a4',
 sweepReceiptSha256:'f0e43bf7c9d19ad8c3b3d3a3417647ee13f7496cf38f7c8ff2f5455b1f0e8e07'
});
const siteRows={
 'candidate-x01':['alien/x01-red-canyon-mining:facility-15-entry-leaf',[382,321.2,22]],
 'candidate-x02':['alien/x02-red-plateau-power:facility-15-entry-leaf',[382,341.2,31]],
 'candidate-x03':['alien/x03-garden-lakeside-ecology:facility-14-entry-leaf',[406,397.2,21]],
 'candidate-x04':['alien/x04-garden-pillar-sanctuary:facility-15-entry-leaf',[390,385.2,28]],
 'candidate-x05':['alien/x05-silent-rift-antenna:facility-14-entry-leaf',[408,399.2,26]],
 'candidate-x06':['alien/x06-silent-crater-archive:facility-14-entry-leaf',[392,385.2,25]]
} as const;
export type FacilitySite=keyof typeof siteRows;
const validSite=(s:string):s is FacilitySite=>Object.prototype.hasOwnProperty.call(siteRows,s);
// Exact 3 original solid leaf boxes + 10 V2 moving hinge boxes. Tests
// compare all coordinates against the hash-locked actual V/S sources.
const rawBoxes:Box[]=[{"min":[-1.2000000476837158,-0.05999999865889549,0.07000000029802322],"max":[1.2000000476837158,0.05999999865889549,2.3299999237060547]},{"min":[-1.0800000429153442,-0.08749999850988388,0.23000000417232513],"max":[1.0800000429153442,-0.05249999836087227,2.1700000762939453]},{"min":[-1.024999976158142,-0.10499999672174454,1.1399999856948853],"max":[1.024999976158142,-0.08500000089406967,1.2599999904632568]},{"min":[-1.338,-0.038,0.32399999999999995],"max":[-1.318,0.038,0.376]},{"min":[-1.282,-0.038,0.32399999999999995],"max":[-1.262,0.038,0.376]},{"min":[-1.318,-0.038,0.32399999999999995],"max":[-1.282,-0.018,0.376]},{"min":[-1.318,0.018,0.32399999999999995],"max":[-1.282,0.038,0.376]},{"min":[-1.275,-0.018,0.32399999999999995],"max":[-1.11,0.018,0.376]},{"min":[-1.338,-0.038,1.924],"max":[-1.318,0.038,1.976]},{"min":[-1.282,-0.038,1.924],"max":[-1.262,0.038,1.976]},{"min":[-1.318,-0.038,1.924],"max":[-1.282,-0.018,1.976]},{"min":[-1.318,0.018,1.924],"max":[-1.282,0.038,1.976]},{"min":[-1.275,-0.018,1.924],"max":[-1.11,0.018,1.976]}];
export const FACILITY_MOVING_BOXES=Object.freeze(rawBoxes.map(b=>Object.freeze({min:freezeV(b.min),max:freezeV(b.max)})));
export interface FacilityDoorCatalogInput {
 readonly site:FacilitySite; readonly leafPlacementId:string;readonly originalClosedENH:V;
 readonly selectionDigest:string;readonly source:typeof FACILITY_DOOR_SOURCE;
}
export function createFacilityDoorCatalog(c:FacilityDoorCatalogInput){
 if(!validSite(c.site)||c.leafPlacementId!==siteRows[c.site][0]||!finite(c.originalClosedENH)||!near(c.originalClosedENH,siteRows[c.site][1],1e-9)||
 !hash(c.selectionDigest)||!c.source||Object.keys(FACILITY_DOOR_SOURCE).some(k=>c.source[k as keyof typeof FACILITY_DOOR_SOURCE]!==FACILITY_DOOR_SOURCE[k as keyof typeof FACILITY_DOOR_SOURCE]))throw Error('unverified facility source');
 return Object.freeze({site:c.site,leafPlacementId:c.leafPlacementId,originalClosedENH:freezeV(c.originalClosedENH),selectionDigest:c.selectionDigest,source:FACILITY_DOOR_SOURCE});
}
export type FacilityDoorCatalog=ReturnType<typeof createFacilityDoorCatalog>;
export function facilityDoorPose(c:FacilityDoorCatalog,fraction:number){
 if(!Number.isFinite(fraction)||fraction<0||fraction>1)throw Error('invalid door fraction');
 const t=-Math.PI/2*fraction,cs=Math.cos(t),sn=Math.sin(t),[e,n,h]=c.originalClosedENH;
 const pivot:V=[e-1.3,n-.18,h],p:V=[pivot[0]+1.3*cs,pivot[1]+1.3*sn,h],q:Q=[0,0,Math.sin(t/2),Math.cos(t/2)];
 const shared=transform(p,q);
 return Object.freeze({fraction,leaf:shared,movingHinge:shared,fixedHinge:transform(c.originalClosedENH,[0,0,0,1]),pivotENH:freezeV(pivot),mountAllowed:false as const});
}
const radiusOf=(b:Box)=>Math.max(...[b.min[0],b.max[0]].flatMap(e=>[b.min[1],b.max[1]].map(n=>Math.hypot(e+1.3,n))));
const intervalGap=(v:number,lo:number,hi:number)=>Math.max(0,lo-v,v-hi);
/** Conservative continuous overlap check on every angular subinterval.
 * Transform player centre into midpoint local ENH, inflate radius by
 * r*half-angle. This is a true bound on any rotating point, not endpoint
 * sampling. Vertical bounds are invariant. 1deg max interval. */
export function facilitySweepOccupied(c:FacilityDoorCatalog,from:number,to:number,foot:V){
 if(!finite(foot)||![from,to].every(x=>Number.isFinite(x)&&x>=0&&x<=1))throw Error('invalid sweep query');
 const lo=Math.min(from,to),hi=Math.max(from,to),steps=Math.max(1,Math.ceil((hi-lo)*90)),step=(hi-lo)/steps;
 for(const b of FACILITY_MOVING_BOXES){
  const h=foot[2]-c.originalClosedENH[2];
  if(h+1.8<=b.min[2]||h>=b.max[2])continue;
  const pad=radiusOf(b)*step*Math.PI/4+.002; // 2mm footprint margin
  for(let i=0;i<steps;i++){
   const mid=lo+(i+.5)*step,t=-Math.PI/2*mid,cs=Math.cos(t),sn=Math.sin(t),x=foot[0]-c.originalClosedENH[0]+1.3,y=foot[1]-c.originalClosedENH[1]+.18;
   const e=cs*x+sn*y-1.3,n=-sn*x+cs*y;
   if(Math.hypot(intervalGap(e,b.min[0],b.max[0]),intervalGap(n,b.min[1],b.max[1]))<=.27+pad)return true;
  }
 }
 return false;
}
export interface FacilityDoorStepBinding {
 readonly site:FacilitySite;readonly leafPlacementId:string;readonly actorId:string;readonly motionId:string;
 readonly tick:number;readonly startTick:number;readonly durationTicks:number;readonly direction:'open'|'close';
 readonly generation:number;readonly revision:number;readonly selectionDigest:string;
}
export interface FacilityDoorHostReadback extends FacilityDoorStepBinding {
 readonly acceptedFraction:number;readonly exactPoseVerified:boolean;
 readonly fixedLeaseReady:boolean;readonly leafLeaseReady:boolean;readonly movingLeaseReady:boolean;
 readonly occupancyComplete:boolean;
 readonly occupants:readonly {id:string;acceptedFootENH:V|null}[];
}
export function checkFacilityDoorStep(c:FacilityDoorCatalog,b:FacilityDoorStepBinding,readHost:(b:Readonly<FacilityDoorStepBinding>)=>FacilityDoorHostReadback|null){
 if(b.site!==c.site||b.leafPlacementId!==c.leafPlacementId||b.selectionDigest!==c.selectionDigest||!id(b.actorId)||!id(b.motionId)||
 ![b.tick,b.startTick,b.durationTicks,b.generation,b.revision].every(Number.isSafeInteger)||b.startTick<0||b.durationTicks<20||b.durationTicks>1200||
 b.generation<1||b.revision<0||b.tick<=b.startTick||b.tick-b.startTick>b.durationTicks||!['open','close'].includes(b.direction))throw Error('invalid motion binding');
 const binding=Object.freeze({site:b.site,leafPlacementId:b.leafPlacementId,actorId:b.actorId,motionId:b.motionId,tick:b.tick,startTick:b.startTick,durationTicks:b.durationTicks,direction:b.direction,generation:b.generation,revision:b.revision,selectionDigest:b.selectionDigest});
 const h=readHost(binding);
 const progress=(binding.tick-binding.startTick)/binding.durationTicks,previous=(binding.tick-binding.startTick-1)/binding.durationTicks;
 const from=binding.direction==='open'?previous:1-previous,to=binding.direction==='open'?progress:1-progress;
 if(!h||Object.keys(binding).some(k=>h[k as keyof FacilityDoorStepBinding]!==binding[k as keyof FacilityDoorStepBinding])||!Number.isFinite(h.acceptedFraction)||Math.abs(h.acceptedFraction-from)>1e-9||
 ![h.exactPoseVerified,h.fixedLeaseReady,h.leafLeaseReady,h.movingLeaseReady,h.occupancyComplete].every(x=>x===true)||
 !Array.isArray(h.occupants)||h.occupants.length<1||h.occupants.length>64||h.occupants.some(o=>!o||!id(o.id)||!finite(o.acceptedFootENH))||
 new Set(h.occupants.map(o=>o.id)).size!==h.occupants.length||!h.occupants.some(o=>o.id===binding.actorId))throw Error('invalid or stale host readback');
 // Initial admission checks the whole sweep. Later steps re-check the
 // actual next angular interval against fresh accepted occupancy.
 const end=previous===0?(binding.direction==='open'?1:0):to;
 if(h.occupants.some(o=>facilitySweepOccupied(c,from,end,o.acceptedFootENH!)))throw Error('occupied door sweep');
 const pose=facilityDoorPose(c,to);
 return Object.freeze({kind:'facility-door-step-intent-only' as const,...binding,...pose,complete:progress===1,
  walkableCandidate:progress===1&&to===1,requiresAuthority:true as const,mountAllowed:false as const});
}
