/** Explicit isolated review in the real candidate host. Uses C's selected
 * owner, partition, companion lease and existing loader; no avatar admission. */
import type {Application} from 'playcanvas';
import type {ContainerRegistry} from '../assets/registry';
import type {SupportIndex} from '../physics/support';
import {LocalWalkSim,WALK_METRES_PER_SECOND} from '../player/walk-sim';
import type {CompiledRegistry,DomainLoader} from './domain-loader';
import {loadJoinedUndergroundSelection,prepareJoinedApertureSource} from './joined-underground-selection';
import {loadJoinedUndergroundPartition} from './joined-underground-partition';
const townPin='9238db70072e14d448b38842cbf8a111426ec4514f0396089e0cde0fee28aee5';
const check=(v:unknown,m:string)=>{if(!v)throw Error(m)};
const foot=(p:readonly number[])=>({east:p[0],north:p[1],height:p[2]});
export async function loadJoinedHostIntake(signal:AbortSignal){
 const response=await fetch('/__uw4/prepare/legacy-town-budget',{signal,cache:'no-store'});
 if(!response.ok)throw Error('isolated pinned town budget unavailable');
 const bytes=await response.arrayBuffer();
 const sha=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
 check(bytes.byteLength===24368&&sha===townPin,'isolated pinned town budget identity mismatch');
 const town=JSON.parse(new TextDecoder().decode(bytes)) as CompiledRegistry;
 const selection=await loadJoinedUndergroundSelection(['mine','river','city','palace'],{signal});
 const partition=await loadJoinedUndergroundPartition(selection,{signal});
 const originalVisualBytes=49432840,originalSupportBytes=4186180;
 // Sum the verified source upper bound and C's original review target budget.
 // This is encoded accounting, not a claim of GPU VRAM or device performance.
 const budget={visualBytes:originalVisualBytes+32*1024*1024,supportBytes:originalSupportBytes+8*1024*1024,predictedBytes:0,predictedChunks:0};
 return {town,selection,partition,budget};
}
type Intake=Awaited<ReturnType<typeof loadJoinedHostIntake>>;
export async function prepareJoinedHost(o:{app:Application;loader:DomainLoader;containers:ContainerRegistry;support:SupportIndex;intake:Intake;signal:AbortSignal}){
 const {loader,containers,support,intake,signal}=o,{selection,partition}=intake;
 const ids=selection.oldSources.map(s=>s.ownerChunk);
 loader.index(selection.registry);loader.indexPartition(partition);
 const baseline=loader.worksetBudgetDiagnostics!;
 check(!!baseline&&baseline.visualBytes>0&&baseline.supportBytes>0,'actual town reservation missing');
 const staged:Awaited<ReturnType<typeof prepareJoinedApertureSource>>[]=[];
 const rows:{group:string;frames:number;metres:number;samples:number}[]=[];
 let active:typeof baseline|undefined,colliders=0,blockers=0,instances=0;
 try{
  for(const source of selection.oldSources)staged.push(await prepareJoinedApertureSource({...o,source}));
  check(staged.every(s=>!s.entity.parent),'detached source published early');
  const lease=await loader.stageWorkset(ids,signal);
  try{
   check(lease.ready(),'selected owner workset not ready');
   for(const s of staged)s.activateIsolatedReview(lease);
   active=loader.worksetBudgetDiagnostics!;
   check(active.reservations===baseline.reservations+8,'shared town and selected owner ledger mismatch');
   const mounted=loader.report().chunks.filter(c=>ids.includes(c.chunkId)&&c.state==='mounted');
   check(mounted.length===4,'selected owner count mismatch');
   colliders=mounted.reduce((n,c)=>n+c.runtime.colliders,0);blockers=mounted.reduce((n,c)=>n+c.runtime.blockers,0);instances=mounted.reduce((n,c)=>n+c.runtime.sceneEntities,0);
   for(const s of selection.oldSources){
    const path=s.worldRoute,sim=new LocalWalkSim(foot(path[0]),support);sim.setDomainId(s.domainId);
    let frames=0,metres=0,samples=0;
    for(let k=1;k<path.length;k++){
     const a=path[k-1],b=path[k],d=Math.hypot(b[0]-a[0],b[1]-a[1]),n=Math.ceil(d/.1);
     for(let j=0;j<=n;j++){
      const p=foot(a.map((v,i)=>v+(b[i]-v)*j/n));
      check(support.query({...p,heightH:p.height+.02,maxDrop:.04,domainId:s.domainId})&&!support.bodyBlocked({...p,standH:p.height,radius:.27,bodyHeight:1.8,domainId:s.domainId}),'joined host route sample '+s.group);samples++;
     }
     for(let j=0;j<Math.ceil(d/(WALK_METRES_PER_SECOND/60))+80;j++){
      signal.throwIfAborted();const p=sim.pose,dx=b[0]-p.east,dn=b[1]-p.north,dist=Math.hypot(dx,dn);if(dist<.005)break;
      const m=Math.sqrt(Math.min(1,dist/(WALK_METRES_PER_SECOND/60))),q=sim.update(1/60,{forward:dn/dist*m,right:dx/dist*m,lookDx:0,lookDy:0,jumpPressed:false,sprintHeld:false});
      frames++;metres+=Math.hypot(q.east-p.east,q.north-p.north);
      check(q.grounded&&sim.blockedCount===0&&Math.abs(q.height-b[2])<.07,'joined host route blocked '+s.group);
     }
     check(Math.hypot(sim.pose.east-b[0],sim.pose.north-b[1])<.005,'joined host route endpoint '+s.group);
    }
    rows.push({group:s.group,frames,metres,samples});
   }
  }finally{lease.release();}
  check(staged.every(s=>!s.entity.parent),'companion survived workset retirement');
 }finally{for(const s of staged.reverse())s.release();}
 const after=loader.worksetBudgetDiagnostics!;
 check(after.visualBytes===baseline.visualBytes&&after.supportBytes===baseline.supportBytes&&after.reservations===baseline.reservations,'joined host retirement changed town reservation');
 const residual=loader.report().chunks.filter(c=>ids.includes(c.chunkId)&&c.runtime.lod>=0).length;
 check(residual===0,'joined host retained selected owners');
 return {id:'c-joined-host' as const,chunks:4,instances,colliders,blockers,probes:[],entryAllowed:false as const,authority:'none' as const,diagnostic:{rows,baseline,active,after,residual,indexed:selection.counts,partitionRooms:partition.rooms.length,partitionPortals:partition.portals.length,unresolved:partition.unresolved.length,texturePool:containers.textureSharingDiagnostics}};
}
