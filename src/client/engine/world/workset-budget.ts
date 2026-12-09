/** Admission accounting for the existing loader, not a cache or scheduler.
 * Units are known encoded GLB/S bytes (NOT CPU heap or GPU VRAM).
 * A reservation covers staging until rollback or final visual retirement. */
export interface WorksetBudgetLimits { visualBytes:number;supportBytes:number;predictedBytes:number;predictedChunks:number }
export interface WorksetResource {kind:'V'|'S';key:string;bytes:number|undefined}
export interface WorksetReservation {release():void;setPredicted(value:boolean):boolean}
type Resource={kind:'V'|'S';key:string;bytes:number};
type Ref={bytes:number;count:number};
type RefMap=Map<string,Ref>;
type RecordEntry={resources:Resource[];predicted:boolean;chunkId:string};
export class WorksetBudget {
 private readonly entries=new Map<symbol,RecordEntry>();
 private readonly visual:RefMap=new Map();
 private readonly support:RefMap=new Map();
 private readonly predictedVisual:RefMap=new Map();
 private readonly predictedSupport:RefMap=new Map();
 private readonly predictedChunkRefs=new Map<string,number>();
 private visualBytes=0;
 private supportBytes=0;
 private predictedBytes=0;
 private denied=0;
 constructor(readonly limits:WorksetBudgetLimits){
  if(Object.values(limits).some(n=>!Number.isSafeInteger(n)||n<0))throw Error('invalid workset budget');
  this.limits=Object.freeze({...limits});
 }
 // Normalize only the proposed reservation; duplicate uses within a lease
 // count once, and exact V/S keys remain independent namespaces.
 private normalize(resources:WorksetResource[]):Resource[]{
  const v=new Map<string,Resource>(),s=new Map<string,Resource>();
  for(const r of resources){
   if((r.kind!=='V'&&r.kind!=='S')||!r.key||!Number.isSafeInteger(r.bytes)||r.bytes!<=0)throw Error('unknown workset resource bytes');
   const m=r.kind==='V'?v:s,prior=m.get(r.key);
   if(prior&&prior.bytes!==r.bytes)throw Error('workset resource byte identity conflict');
   m.set(r.key,{kind:r.kind,key:r.key,bytes:r.bytes!});
  }
  return [...v.values(),...s.values()];
 }
 private totalMap(r:Resource){return r.kind==='V'?this.visual:this.support}
 private predictedMap(r:Resource){return r.kind==='V'?this.predictedVisual:this.predictedSupport}
 private additional(resources:readonly Resource[],predicted:boolean){
  let v=0,s=0,p=0;
  for(const r of resources){
   const prior=this.totalMap(r).get(r.key);
   if(prior&&prior.bytes!==r.bytes)throw Error('workset resource byte identity conflict');
   if(!prior){if(r.kind==='V')v+=r.bytes;else s+=r.bytes}
   if(predicted&&!this.predictedMap(r).has(r.key))p+=r.bytes;
  }
  return {v,s,p};
 }
 private fits(chunkId:string,resources:readonly Resource[],predicted:boolean){
  const {v,s,p}=this.additional(resources,predicted);
  return this.visualBytes+v<=this.limits.visualBytes&&this.supportBytes+s<=this.limits.supportBytes
   &&this.predictedBytes+p<=this.limits.predictedBytes
   &&this.predictedChunkRefs.size+(predicted&&!this.predictedChunkRefs.has(chunkId)?1:0)<=this.limits.predictedChunks;
 }
 private update(map:RefMap,r:Resource,add:boolean):number{
  const prior=map.get(r.key);
  if(add){if(prior){prior.count++;return 0}map.set(r.key,{bytes:r.bytes,count:1});return r.bytes}
  if(!prior)throw Error('workset resource lease invariant');
  if(--prior.count>0)return 0;
  map.delete(r.key);return -prior.bytes;
 }
 private updatePredicted(e:RecordEntry,add:boolean){
  for(const r of e.resources)this.predictedBytes+=this.update(this.predictedMap(r),r,add);
  const count=(this.predictedChunkRefs.get(e.chunkId)??0)+(add?1:-1);
  if(count>0)this.predictedChunkRefs.set(e.chunkId,count);else this.predictedChunkRefs.delete(e.chunkId);
 }
 canReserve(chunkId:string,resources:WorksetResource[],predicted=false){try{return this.fits(chunkId,this.normalize(resources),predicted)}catch{return false}}
 reserve(chunkId:string,resources:WorksetResource[],predicted=false):WorksetReservation|undefined{
  let normalized:Resource[];
  try{normalized=this.normalize(resources);if(!this.fits(chunkId,normalized,predicted))throw Error('budget denied')}
  catch{this.denied++;return}
  const id=Symbol(chunkId),e={chunkId,resources:normalized,predicted};
  for(const r of normalized){const delta=this.update(this.totalMap(r),r,true);if(r.kind==='V')this.visualBytes+=delta;else this.supportBytes+=delta}
  if(predicted)this.updatePredicted(e,true);
  this.entries.set(id,e);
  return {release:()=>{
   if(!this.entries.delete(id))return;
   if(e.predicted)this.updatePredicted(e,false);
   for(const r of e.resources){const delta=this.update(this.totalMap(r),r,false);if(r.kind==='V')this.visualBytes+=delta;else this.supportBytes+=delta}
  },setPredicted:value=>{
   if(!this.entries.has(id))return false;
   if(e.predicted===value)return true;
   if(value&&!this.fits(e.chunkId,e.resources,true))return false;
   this.updatePredicted(e,value);e.predicted=value;
   return true;
  }};
 }
 get diagnostics(){return {visualBytes:this.visualBytes,supportBytes:this.supportBytes,predictedBytes:this.predictedBytes,predictedChunks:this.predictedChunkRefs.size,reservations:this.entries.size,denied:this.denied,limits:{...this.limits}}}
}
