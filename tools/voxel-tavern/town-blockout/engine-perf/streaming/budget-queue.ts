import type {Clock,FrameBudget} from '../core/contracts';
export type BudgetJob=Readonly<{id:string;priority:number;bytes:number;estimatedMs:number;run:()=>void;cancel?:()=>void}>;
/** Cooperative synchronous slices only. A running JS function cannot be
 * preempted; actual overshoot is reported, never hidden. */
export class BudgetQueue{
 private jobs=new Map<string,BudgetJob>();
 private ordered:BudgetJob[]|undefined;
 private draining=false;
 constructor(private clock:Clock){}
 enqueue(job:BudgetJob){if(!job.id||![job.priority,job.bytes,job.estimatedMs].every(Number.isFinite)||job.bytes<0||job.estimatedMs<0)throw RangeError('invalid job');if(this.jobs.has(job.id))return false;this.jobs.set(job.id,job);this.ordered=undefined;return true;}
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
    if(bytes+job.bytes>budget.bytes||this.clock.now()-start+job.estimatedMs>budget.ms)continue;
    this.jobs.delete(job.id);bytes+=job.bytes;
    try{job.run();completed++;}catch{failures.push(job.id);}
   }
   if(this.ordered===ordered&&(completed||failures.length))this.ordered=ordered.filter(j=>this.jobs.get(j.id)===j);
  }finally{this.draining=false;}
  const elapsedMs=this.clock.now()-start;
  return {completed,bytes,elapsedMs,overshootMs:Math.max(0,elapsedMs-budget.ms),pending:this.jobs.size,failures};
 }
}
