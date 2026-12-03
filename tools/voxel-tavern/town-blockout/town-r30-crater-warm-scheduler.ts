/** One advisory absolute CPU budget for all post-render crater warming. */
export type CraterWarmTask = {
  id: string;
  pending(): number;
  maxSliceMs: number;
  atomic?: boolean;
  run(sliceMs:number,deadline:number): {work?:number;finished?:number}|void;
};
export type CraterWarmTrace = {
  deadline:number; elapsedMs:number; overrunMs:number; checked:number;
  lanes: {id:string;state:'ran'|'held-atomic';ms:number; pendingBefore:number;pendingAfter:number;
    work:number;finished:number}[];
};
export function createCraterWarmScheduler(now:()=>number=()=>performance.now(), maxStarts=2) {
  if(!Number.isSafeInteger(maxStarts)||maxStarts<1)throw new RangeError('invalid warm scheduler start cap');
  let cursor=0;
  const observed=new Map<string,number>();
  /** Call after renderer restoration. Each cooperative lane sees only time left on the same deadline. */
  function run(deadline:number,tasks:readonly CraterWarmTask[],traceEnabled=false):CraterWarmTrace|undefined{
    const start=now(),len=tasks.length;
    const trace:CraterWarmTrace|undefined=traceEnabled?{deadline,elapsedMs:0,overrunMs:0,checked:0,lanes:[]}:undefined;
    if(!Number.isFinite(deadline)||!len)return trace;
    let starts=0;
    for(let checked=0;checked<len&&starts<maxStarts;checked++){
      if(deadline-now()<.12)break;
      const i=cursor%len;cursor=(i+1)%len;
      const t=tasks[i];if(trace)trace.checked++;
      const before=t.pending();
      // pending() can itself cost CPU; recalculate immediately before running.
      const remaining=deadline-now();
      if(remaining<.12)break;
      if(!(before>0))continue;
      const slice=Math.min(t.maxSliceMs,remaining);
      if(!(slice>=.12))continue;
      if(t.atomic && remaining < Math.max(slice,observed.get(t.id)??.40)){
        trace?.lanes.push({id:t.id,state:'held-atomic',ms:0,pendingBefore:before,pendingAfter:before,work:0,finished:0});
        continue;
      }
      starts++;
      const began=now();
      const result=t.run(slice,deadline);
      const ms=now()-began;
      if(t.atomic){
        // An unsliceable merge may overrun once. Do not repeatedly launch it
        // into a smaller grant; other lanes can still make progress.
        const previous=observed.get(t.id)??0;
        observed.set(t.id,Math.max(ms,previous*.95));
      }
      if(trace){
        const after=t.pending();
        trace.lanes.push({id:t.id,state:'ran',ms,pendingBefore:before,pendingAfter:after,
          work:result?.work??0,finished:result?.finished??Math.max(0,before-after)});
      }
    }
    if(trace){const end=now();trace.elapsedMs=end-start;trace.overrunMs=Math.max(0,end-deadline);}
    return trace;
  }
  return {run};
}
