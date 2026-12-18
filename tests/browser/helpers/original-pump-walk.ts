import type {Page} from '@playwright/test';

export function planOriginalPumpWalk(page:Page,target:{east:number;north:number;height:number},reach=.65,step=.27,extent=21,limit=1600,maxSegment=1e6){
 return page.evaluate(({target,reach,step,extent,limit,maxSegment})=>{
   const s=(window as any).__uw4Slice,start=s.sim.pose,domainId=s.presence.currentDomain;
   type P={east:number;north:number;height:number};
   const distance=(a:P,b:Pick<P,'east'|'north'>)=>Math.hypot(a.east-b.east,a.north-b.north);
   const stepPose=(a:P,b:Pick<P,'east'|'north'>):P|undefined=>{
    // Use the same capsule sampling/slope/ledge rules as the real controller,
    // without touching its player pose or issuing any gameplay action.
    const probe=new s.sim.constructor(a,s.support);probe.setDomainId(domainId);
    for(let i=0;i<Math.ceil(distance(a,b)/.125)+5;i++){
     const p=probe.pose,d=distance(p,b);if(d<.005)return {...b,height:p.height};
     const amp=Math.sqrt(Math.min(1,d/.125));
     const q=probe.update(1/60,{right:(b.east-p.east)/d*amp,forward:(b.north-p.north)/d*amp,
      lookDx:0,lookDy:0,jumpPressed:false,sprintHeld:false});
     if(!q.grounded||probe.blockedCount)return;
    }
   };
   const seen=new Set(['0:0']),queue=[{a:0,b:0,p:start as P,route:[] as P[]}];
   for(let k=0;k<queue.length&&k<limit;k++){
    const item=queue[k]!,left=distance(item.p,target);
    // A precise survey bend needs a real incoming and outgoing path;
    // interaction sockets can keep their existing ordinary reach radius.
    const finish=reach<.2&&left<1.2?stepPose(item.p,target):undefined;
    if((left<reach||finish)&&Math.abs((finish??item.p).height-target.height)<.43){
     const full=[start,...item.route,...(finish?[finish]:[])],cut:P[]=[];
     for(let i=0;i<full.length-1;){
      let j=full.length-1;while(j>i+1&&(distance(full[i]!,full[j]!)>maxSegment||!stepPose(full[i]!,full[j]!)))j--;
      cut.push(full[j]!);i=j;
     }
     return cut;
    }
    for(const [a,b] of [[0,1],[1,0],[0,-1],[-1,0],[1,1],[-1,1],[1,-1],[-1,-1]] as const){
     const u=item.a+a,v=item.b+b,p={east:start.east+u*step,north:start.north+v*step},key=u+':'+v;
     if(seen.has(key)||Math.abs(u)>extent||Math.abs(v)>extent)continue;
     const next=stepPose(item.p,p);if(!next)continue;
     seen.add(key);queue.push({a:u,b:v,p:next,route:[...item.route,next]});
    }
   }
   return [];
  },{target,reach,step,extent,limit,maxSegment});
}
