/** Admission accounting for the existing loader, not a cache or scheduler.
 * Units are known encoded GLB/S bytes (NOT CPU heap or GPU VRAM).
 * A reservation covers staging until rollback or final visual retirement. */
export interface WorksetBudgetLimits { visualBytes:number;supportBytes:number;predictedBytes:number;predictedChunks:number }
export interface WorksetResource {kind:'V'|'S';key:string;bytes:number|undefined}
export interface WorksetReservation {release():void;setPredicted(value:boolean):boolean}
type RecordEntry={resources:WorksetResource[];predicted:boolean;chunkId:string};
export class WorksetBudget {
 private readonly entries=new Map<symbol,RecordEntry>();
 private denied=0;
 constructor(readonly limits:WorksetBudgetLimits){
  if(Object.values(limits).some(n=>!Number.isSafeInteger(n)||n<0))throw Error('invalid workset budget');
  this.limits=Object.freeze({...limits});
 }
 private measure(entries:Iterable<RecordEntry>){
  const v=new Map<string,number>(),s=new Map<string,number>(),p=new Map<string,number>(),chunks=new Set<string>();
  for(const e of entries){
   if(e.predicted)chunks.add(e.chunkId);
   for(const r of e.resources){
    if(!r.key||!Number.isSafeInteger(r.bytes)||r.bytes!<=0)throw Error('unknown workset resource bytes');
    const target=r.kind==='V'?v:s,prior=target.get(r.key);
    if(prior!==undefined&&prior!==r.bytes)throw Error('workset resource byte identity conflict');
    target.set(r.key,r.bytes!);
    if(e.predicted)p.set(JSON.stringify([r.kind,r.key]),r.bytes!);
   }
  }
  const sum=(m:Map<string,number>)=>[...m.values()].reduce((a,b)=>a+b,0);
  return {visualBytes:sum(v),supportBytes:sum(s),predictedBytes:sum(p),predictedChunks:chunks.size,reservations:[...entries].length};
 }
 private fits(m:ReturnType<WorksetBudget['measure']>){return m.visualBytes<=this.limits.visualBytes&&m.supportBytes<=this.limits.supportBytes&&m.predictedBytes<=this.limits.predictedBytes&&m.predictedChunks<=this.limits.predictedChunks}
 canReserve(chunkId:string,resources:WorksetResource[],predicted=false){try{return this.fits(this.measure([...this.entries.values(),{chunkId,resources,predicted}]))}catch{return false}}
 reserve(chunkId:string,resources:WorksetResource[],predicted=false):WorksetReservation|undefined{
  if(!this.canReserve(chunkId,resources,predicted)){this.denied++;return}
  const id=Symbol(chunkId),e={chunkId,resources:resources.map(r=>({...r})),predicted};
  this.entries.set(id,e);
  return {release:()=>{this.entries.delete(id)},setPredicted:value=>{
   if(!this.entries.has(id))return false;
   const old=e.predicted;e.predicted=value;
   if(!this.fits(this.measure([...this.entries.values()]))){e.predicted=old;return false}
   return true;
  }};
 }
 get diagnostics(){return {...this.measure([...this.entries.values()]),denied:this.denied,limits:{...this.limits}}}
}
