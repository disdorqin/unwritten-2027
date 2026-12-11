import type {Clock,FrameBudget} from '../core/contracts';
export type BudgetJob=Readonly<{id:string;priority:number;bytes:number;estimatedMs:number;run:()=>void;cancel?:()=>void;maxAtomicBytes?:number}>;
/** Cooperative synchronous slices only. A running JS function cannot be
 * preempted; actual overshoot is reported, never hidden. */
export class BudgetQueue{
 private jobs=new Map<string,BudgetJob>();
 private ordered:BudgetJob[]|undefined;
 private draining=false;
 constructor(private clock:Clock){}
 enqueue(job:BudgetJob){if(!job.id||![job.priority,job.bytes,job.estimatedMs].every(Number.isFinite)||job.bytes<0||job.estimatedMs<0||(job.maxAtomicBytes!==undefined&&(!Number.isSafeInteger(job.maxAtomicBytes)||job.maxAtomicBytes<0)))throw RangeError('invalid job');if(this.jobs.has(job.id))return false;this.jobs.set(job.id,job);this.ordered=undefined;return true;}
 cancel(id:string){const job=this.jobs.get(id);if(!job)return false;this.jobs.delete(id);this.ordered=undefined;job.cancel?.();return true;}
 get pending(){return this.jobs.size;}
 /** Cancels every queued job and releases their resources; never runs them. */
 clear(){const jobs=[...this.jobs.values()];this.jobs.clear();this.ordered=undefined;for(const job of jobs)job.cancel?.();}
 drain(budget:FrameBudget){
  if(!Number.isFinite(budget.ms)||!Number.isFinite(budget.bytes)||budget.ms<0||budget.bytes<0)throw RangeError('invalid budget');
    const start=this.clock.now();let bytes=0,completed=0;
  const failures:string[]=[];
  if(this.draining)throw Error('recursive budget drain');
  this.draining=true;
  try{
   // No new submissions: reuse the stable priority order across ticks.
   const ordered=this.ordered??(this.ordered=[...this.jobs.values()].sort((a,b)=>b.priority-a.priority));
   for(const job of ordered){
    if(this.clock.now()-start>=budget.ms)break;
    // A previous synchronous job may cancel or replace this exact id.
    if(this.jobs.get(job.id)!==job)continue;
    // A single indivisible scene-publication job may exceed the frame's byte
    // target, but only when it is the first completed job in that frame. This
    // avoids permanent starvation while keeping byte overshoot measurable and
    // preventing a second allocation from joining the same over-budget frame.
    const oversizeAtomic=job.maxAtomicBytes!==undefined&&job.bytes<=job.maxAtomicBytes&&completed===0&&job.bytes>budget.bytes;
    if((bytes+job.bytes>budget.bytes&&!oversizeAtomic)||this.clock.now()-start+job.estimatedMs>budget.ms)continue;
    this.jobs.delete(job.id);bytes+=job.bytes;
    try{job.run();completed++;}catch{failures.push(job.id);}
   }
   if(this.ordered===ordered&&(completed||failures.length))this.ordered=ordered.filter(j=>this.jobs.get(j.id)===j);
  }finally{this.draining=false;}
  const elapsedMs=this.clock.now()-start;
    return {completed,bytes,byteOvershoot:Math.max(0,bytes-budget.bytes),elapsedMs,overshootMs:Math.max(0,elapsedMs-budget.ms),pending:this.jobs.size,failures};
 }
}
