/** Opt-in diagnostic: run the exact mounted service in its own process so
 * synthetic clients do not contribute to measured server CPU or event loop. */
import {fork} from 'node:child_process';
import {monitorEventLoopDelay} from 'node:perf_hooks';
import {fileURLToPath} from 'node:url';
import type {startPresence} from '../../../src/presence/start';

type Service=Awaited<ReturnType<typeof startPresence>>;
type Stats=ReturnType<Service['stats']>;
type Metrics={durationMs:number;cpuOneCorePercent:number;loopDelayP95Ms:number};
type Op='address'|'stats'|'begin'|'end'|'close';
type Request={id:number;op:Op};
type Reply={id:number;value?:number|Stats|Metrics|null;error?:string};

export function isolatedAuthority(){
 const child=fork(fileURLToPath(import.meta.url),['--serve-d-a05'],{execArgv:['--import','tsx']});
 const pending=new Map<number,{resolve:(v:Reply['value'])=>void;reject:(e:Error)=>void}>();let id=0;
 const fail=(e:Error)=>{for(const p of pending.values())p.reject(e);pending.clear();};
 child.on('error',fail);child.on('exit',(code)=>fail(Error('isolated presence exited: '+code)));
 child.on('message',(m:Reply)=>{const p=pending.get(m.id);if(!p)return;pending.delete(m.id);if(m.error)p.reject(Error(m.error));else p.resolve(m.value);});
 const request=(op:Op)=>new Promise<Reply['value']>((resolve,reject)=>{
  if(!child.connected){reject(Error('isolated presence disconnected'));return;}
  const n=++id;pending.set(n,{resolve,reject});child.send({id:n,op} satisfies Request,(e)=>{if(e){pending.delete(n);reject(e);}});
 });
 return {port:()=>request('address') as Promise<number>,stats:()=>request('stats') as Promise<Stats>,
  begin:()=>request('begin'),end:()=>request('end') as Promise<Metrics>,
  close:async()=>{try{if(child.connected)await request('close');}finally{if(child.connected)child.disconnect();}}};
}

if(process.argv[2]==='--serve-d-a05'&&process.send){
 const ready=(async()=>{
  const {startPresence}=await import('../../../src/presence/start');
  const {createGoalBMountedPolicy}=await import('../../../tools/voxel-tavern/town-blockout/goal-b-mounted-policy');
  return startPresence(undefined,0,{createCablePolicy:c=>createGoalBMountedPolicy(c)});
 })();
 const loop=monitorEventLoopDelay({resolution:10});let at=0,cpu=process.cpuUsage();
 // An interrupted harness must not leave an orphan listening or holding the ledger.
 process.once('disconnect',()=>{void ready.then(s=>s.close()).finally(()=>process.exit());});
 process.on('message',async({id,op}:Request)=>{
  try{const server=await ready;let value:Reply['value']=null;
   if(op==='address')value=server.address().port;
   else if(op==='stats')value=server.stats();
   else if(op==='begin'){loop.reset();loop.enable();at=performance.now();cpu=process.cpuUsage();}
   else if(op==='end'){loop.disable();const durationMs=performance.now()-at,used=process.cpuUsage(cpu);
    value={durationMs,cpuOneCorePercent:(used.user+used.system)/(durationMs*10),loopDelayP95Ms:loop.percentile(95)/1e6};}
   else if(op==='close')await server.close();
   process.send?.({id,value} satisfies Reply);
  }catch(e){process.send?.({id,error:String(e)} satisfies Reply);}
 });
}
