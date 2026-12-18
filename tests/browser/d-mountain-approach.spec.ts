import {originalFrontRepairAnchors} from '../../src/shared/original-front-repair-anchors';
/** Normal entrance and original mountain station approach. Actual browser
 * input only; A* reads mounted S/body/grade to choose legal walking aims. */
import {test,expect} from '@playwright/test';
import {mkdir,writeFile} from 'node:fs/promises';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {resolve} from 'node:path';
import {candidateFootPrefix,readCandidateFoot} from '../../src/presence/candidate-motion-wire';
import {defaultPresenceWorldDomains,presenceLocalFootToWorld} from '../../src/presence/world-domain-registry';
test('ordinary visitor walks from spawn to the original front mountain station',async({page,context})=>{
 const seamCookie=process.env.UW4_MOUNTAIN_OVERHANG_TEST_COOKIE,dockCookie=process.env.UW4_MOUNTAIN_DOCK_TEST_COOKIE;
 const resumeCookie=process.env.UW4_MOUNTAIN_REPAIR_RESUME_COOKIE;
 const surveyWitness=process.env.UW4_CABLE_SURVEY_WITNESS==='1';
 const surveyNext=process.env.UW4_CABLE_SURVEY_NEXT==='1';
 const surveyReturn=process.env.UW4_CABLE_SURVEY_RETURN==='1';
 const surveyRoad=process.env.UW4_CABLE_SURVEY_ROAD==='1';
 const fixtureCookie=seamCookie??dockCookie??resumeCookie;
 let releaseDeck: (()=>void)|undefined;
 const weights=process.env.UW4_MOUNTAIN_WEIGHTS;
 const continueWeights=weights==='approach'||weights==='first'||weights==='all';
 const viaSurvey=continueWeights&&process.env.UW4_MOUNTAIN_WEIGHT_ROUTE==='survey';
 test.setTimeout(viaSurvey?1050000:continueWeights?540000:245000);
 const dir=resolve(process.env.JA02_EVIDENCE_DIR!);await mkdir(dir,{recursive:true});
 const staged=process.env.UW4_MOUNTAIN_STAGED==='1';
 if(continueWeights&&(!staged||process.env.UW4_MOUNTAIN_CABLE!=='1'))throw Error('weight continuation requires --mountain-staged --mountain-cable');
 const evidence:any={legs:[],routes:[],errors:[],http:[],hostFoot:[],motionStatus:[]};
 const town=defaultPresenceWorldDomains.find(d=>d.id==='town')!;
 const townFeet:{east:number;north:number;height:number}[]=[];
 const transfers:{domain:string;revision:number;landing?:{east:number;north:number;height:number}}[]=[];
 if(staged)page.on('websocket',ws=>ws.on('framereceived',({payload})=>{
  if(typeof payload==='string'){
   try{const m=JSON.parse(payload);if(m.type==='world-domain-transfer-result'&&m.kind==='accepted')transfers.push(m);if(m.type==='world-domain-foot')evidence.hostFoot.push(m);if(m.type==='world-domain-motion-status')evidence.motionStatus.push(m);}catch{}
   return;
  }
  if(payload[0]!==candidateFootPrefix)return;
  const a=readCandidateFoot(payload);
  if(!a||a.revision!==0||a.record.id!==evidence.start?.id)return;
  const foot=presenceLocalFootToWorld(town,{east:a.record.east/100,north:a.record.north/100,height:a.record.height/100});
  if(foot)townFeet.push(foot);
 }));
 page.on('pageerror',e=>evidence.errors.push(String(e)));
 page.on('response',r=>{if(r.status()>=400&&!r.url().endsWith('/favicon.ico'))evidence.http.push(r.status()+' '+r.url())});
 const read=()=>page.evaluate(()=>{const s=(window as any).__uw4Slice;if(!s)return null;const p=s.sim.pose,d=s.presence.currentDomain,saved=s.presence.restoredWorldFoot,scope=s.loader.getSpatialScopeAt(d,p.east,p.north,p.height);return {pose:{...p},domain:d,rev:s.presence.domainRevisionValue,id:s.presence.id,restoreJoin:s.restoreJoin,restoredWorldFoot:saved?{...saved}:null,groundTrace:s.groundTrace,worldGroundReady:s.worldGroundReady,groundingMode:s.groundingMode,streamedDomain:s.streamedDomain,pendingWorkset:s.pendingWorkset,ready:s.loader.hasTraversableChunkAt(d,p.east,p.north,p.height+.12),status:s.presence.currentStatus,cover:!document.getElementById('loading-cover')!.hidden,blocked:s.sim.blockedCount,log:s.log,restoreSupport:{scope,authored:s.support.queryAuthoredWalk({east:p.east,north:p.north,standH:p.height,radius:.27,maxStep:.43,domainId:d}),savedAuthored:saved?s.support.queryAuthoredWalk({east:saved.east,north:saved.north,standH:saved.height,radius:.27,maxStep:.43,domainId:d}):null,near:s.support.query({east:p.east,north:p.north,heightH:p.height+.43,maxDrop:.89,domainId:d}),savedExact:saved?s.support.query({east:saved.east,north:saved.north,heightH:saved.height+.12,maxDrop:.24,domainId:d}):null,savedScope:saved?s.loader.getSpatialScopeAt(d,saved.east,saved.north,saved.height):null,lower:s.support.query({east:p.east,north:p.north,heightH:p.height+.43,maxDrop:12,domainId:d}),chunks:s.loader.getChunkStatesAt(d,p.east,p.north,p.height).map((c:any)=>({id:c.chunkId,state:c.state,colliders:c.runtime.colliders,blockers:c.runtime.blockers}))},front:s.loader.report().chunks.filter((c:any)=>c.chunkId.startsWith('front-r2/')).map((c:any)=>({id:c.chunkId,state:c.state,blocked:c.blocked}))};});
 const motion=()=>page.evaluate(()=>{const s=(window as any).__uw4Slice;return {pose:{...s.sim.pose},domain:s.presence.currentDomain,blocked:s.sim.blockedCount};});
 const angle=(x:number)=>Math.atan2(Math.sin(x),Math.cos(x));
 async function face(yaw:number){
  await page.locator('#app-canvas').click({position:{x:640,y:400}});
  for(let i=0;i<12;i++){const d=angle(yaw-(await motion()).pose.yaw);if(Math.abs(d)<.004)return;const dx=Math.max(-490,Math.min(490,Math.round(-d/.002)));await page.mouse.move(640,400);await page.mouse.down();await page.mouse.move(640+dx,400,{steps:4});await page.mouse.up();await page.waitForTimeout(65);}
 }
 async function walk(east:number,north:number,tolerance=.22){
  for(let i=0;i<50;i++){const p=(await motion()).pose,d=Math.hypot(east-p.east,north-p.north);if(d<tolerance)return;
   await face(Math.atan2(east-p.east,north-p.north));
   if(tolerance<.18&&d<.44){
    // One trusted, short keypress near a precise original corner. Waiting
    // for a frame and then reading it in a second CDP round trip caused
    // .37m oscillations across the target, without a collision.
    await page.keyboard.press('w',{delay:12});
   }else{
    await page.keyboard.down('w');
    try{
     if(tolerance>=.18)await page.waitForTimeout(Math.max(20,Math.min(2600,d/7.5*850)));
     else{
      let best=d;const until=Date.now()+Math.max(90,d*150);
      do{
       const left=await page.evaluate(({east,north})=>new Promise<number>(r=>requestAnimationFrame(()=>{
        const p=(window as any).__uw4Slice.sim.pose;
        r(Math.hypot(east-p.east,north-p.north));
       })),{east,north});
       if(left<tolerance||left>best+.03)break;
       best=Math.min(best,left);
      }while(Date.now()<until);
     }
    }finally{await page.keyboard.up('w');}
   }
   await page.waitForTimeout(60);
   const q=await motion();evidence.legs.push({target:[east,north],...q});if(i>4&&Math.hypot(q.pose.east-p.east,q.pose.north-p.north)<.001){
    evidence.stuckDiagnostics=await page.evaluate(()=>{const s=(window as any).__uw4Slice,p=s.sim.pose,d=s.presence.currentDomain;return [0.05,.1,.15,.25,.4].map(distance=>{const east=p.east+Math.sin(p.yaw)*distance,north=p.north+Math.cos(p.yaw)*distance,authored=s.support.queryAuthoredWalk({east,north,standH:p.height,radius:.27,maxStep:.43,domainId:d}),hit=s.support.query({east,north,heightH:p.height+.43,maxDrop:.89,domainId:d}),surface=typeof authored==='number'?authored:hit?.topH;return {distance,east,north,authored,support:hit?{id:hit.canonicalId,topH:hit.topH}:null,slopeAllowed:surface===undefined?null:s.support.allowsGroundStep(d,p,{east,north,height:surface}),bodyOwners:s.support.bodyBlockingSurfaces({east,north,standH:surface??p.height,supportHeight:surface??p.height,radius:.27,domainId:d}).map((x:any)=>({id:x.id,instance:x.instanceId,chunk:x.chunkId})),bodyAtCurrent:s.support.bodyBlocked({east,north,standH:p.height,supportHeight:surface??p.height,radius:.27,domainId:d}),bodyAtLanding:surface===undefined?null:s.support.bodyBlocked({east,north,standH:surface,supportHeight:surface,radius:.27,domainId:d})};});});
    throw Error('real path stopped '+JSON.stringify({...q,probes:evidence.stuckDiagnostics}));}
  }throw Error('route timeout');
 }
 type PlanBounds={west:number;east:number;south:number;north:number};
 async function plan(goal:{east:number;north:number;height?:number},exact=false,bounds?:PlanBounds){
  const route=await page.evaluate(({goal,exact,bounds})=>{
   const s=(window as any).__uw4Slice,origin=s.sim.pose;
   type P={east:number;north:number;height:number};
   const dist=(a:P,b:{east:number;north:number})=>Math.hypot(a.east-b.east,a.north-b.north);
   const seg=(a:P,b:{east:number;north:number}):P|undefined=>{
    if(exact){
     const probe=new s.sim.constructor(a,s.support);probe.setDomainId('town');
     for(let i=0;i<Math.ceil(dist(a,b)/.125)+4;i++){
      const p=probe.pose,d=dist(p,b);if(d<.001)return {...b,height:p.height};
      const amp=Math.sqrt(Math.min(1,d/.125));
      const q=probe.update(1/60,{right:(b.east-p.east)/d*amp,forward:(b.north-p.north)/d*amp,lookDx:0,lookDy:0,jumpPressed:false,sprintHeld:false});
      if(!q.grounded||probe.blockedCount||s.support.bodyBlocked({east:q.east,north:q.north,standH:q.height,supportHeight:q.height,radius:.33,domainId:'town'}))return;
     }return;
    }
    let p=a;const n=Math.max(1,Math.ceil(dist(a,b)/.25));
    for(let i=1;i<=n;i++){
     const east=a.east+(b.east-a.east)*i/n,north=a.north+(b.north-a.north)*i/n;
     const hit=s.support.query({east,north,heightH:p.height+.43,maxDrop:.89,domainId:'town'});
     if(!hit||s.support.bodyBlocked({east,north,standH:hit.topH,supportHeight:hit.topH,radius:.40,domainId:'town'}))return;
     const next={east,north,height:hit.topH};
     if(!s.support.allowsGroundStep('town',p,next))return;
     p=next;
    }return p;
   };
   const step=exact?.5:3,key=(i:number,j:number)=>i+','+j,start={i:0,j:0,p:origin as P,g:0,f:dist(origin,goal),prev:null as string|null};
   const wheelLeg=exact&&goal.east===483&&goal.north===424.5;
   const nodes=new Map<string,typeof start>([['0,0',start]]),open=new Set(['0,0']),closed=new Set<string>();
   let end:string|undefined,finish:P|undefined;
   while(open.size&&closed.size<(wheelLeg?70000:20000)){
    let best='',cost=Infinity;for(const k of open){const q=nodes.get(k)!;if(q.f<cost){cost=q.f;best=k}}
    const cur=nodes.get(best)!;open.delete(best);closed.add(best);
    if(dist(cur.p,goal)<(exact?2:9)){const p=seg(cur.p,goal);if(p&&(goal.height===undefined||Math.abs(p.height-goal.height)<.08)){end=best;finish=p;break}}
    for(const [di,dj] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]]){
     const i=cur.i+di,j=cur.j+dj,k=key(i,j),east=origin.east+i*step,north=origin.north+j*step;
     if(closed.has(k)||(bounds?(east<bounds.west||east>bounds.east||north<bounds.south||north>bounds.north):exact?(wheelLeg?(east<470||east>540||north<315||north>440):(east<505||east>540||north<315||north>370)):(east<80||east>610||north<110||north>400)))continue;
     const g=cur.g+step*Math.hypot(di,dj);if(g>=(nodes.get(k)?.g??Infinity))continue;
     const p=seg(cur.p,{east,north});if(!p)continue;
     nodes.set(k,{i,j,p,g,f:g+dist(p,goal)*1.05,prev:best});open.add(k);
    }
   }
   if(!end||!finish)return [];
   const rev:P[]=[finish];for(let k:string|null=end;k!==null;k=nodes.get(k)!.prev)rev.push(nodes.get(k)!.p);
   const full=rev.reverse(),out:P[]=[full[0]!];let i=0;
   while(i<full.length-1){let j=Math.min(full.length-1,i+8);while(j>i+1&&!seg(full[i]!,full[j]!))j--;out.push(full[j]!);i=j}return out;
  },{goal,exact,bounds});
  evidence.routes.push({goal,route,from:await motion()});
  if(route.length<=1){
    evidence.frontier=await page.evaluate(goal=>{
      const s=(window as any).__uw4Slice,from=s.sim.pose;
      const probe=(east:number,north:number)=>{
        const hit=s.support.query({east,north,heightH:160,maxDrop:180,domainId:'town'});
        return {east,north,support:hit?.canonicalId??null,height:hit?.topH??null,
          chunks:s.loader.getChunkStatesAt('town',east,north,(hit?.topH??from.height)+.12).map((c:any)=>({id:c.chunkId,state:c.state})),
          blocked:!!hit&&s.support.bodyBlocked({east,north,standH:hit.topH,supportHeight:hit.topH,radius:.27,domainId:'town'})};
      };
      return Array.from({length:9},(_,i)=>probe(from.east+(goal.east-from.east)*i/8,from.north+(goal.north-from.north)*i/8));
    },goal);
  }
  if(route.length<=1&&exact&&goal.east===524.6&&goal.north===326.6){
    // The grounded planner can reject a steep descent even when normal
    // gravity/edge walking permits it. Probe the same destination with
    // actual trusted keyboard input instead of treating planner=[] as a
    // player-path verdict.
    evidence.brakePlannerRouteEmpty=true;
    await walk(goal.east,goal.north);
    return;
  }
  expect(route.length,'mounted source path '+JSON.stringify(goal)).toBeGreaterThan(1);
  for(const p of route.slice(1)){
   // Live corner witness showed a .166 m early stop made the next segment hit
   // a real blocker. Follow the verified centerline, without changing collision.
   const wheelBend=exact&&goal.east===483&&goal.north===424.5&&p.east>=507.5&&p.east<=510.5&&p.north>=350&&p.north<=364.5;
   await walk(p.east,p.north,wheelBend?.08:.22);
  }
 }
 async function walkSurveyToMiddle(){
  // Separate Node process provides native loader support for the original
  // survey; this is a read-only list of aims and original server predicates.
  const script="import('./tools/asset-pipeline/export-legacy/q1/q1-front-route-survey.ts').then(async m=>{const x=await m.surveyQ1FrontRoute('middle');console.log('WEIGHT_SURVEY '+JSON.stringify(x.route))}).catch(e=>{console.error(e);process.exitCode=1})";
  const {stdout}=await promisify(execFile)(process.execPath,['--import','tsx','-e',script],{timeout:240000,maxBuffer:1024*1024});
  const line=stdout.split(/\r?\n/).find(s=>s.startsWith('WEIGHT_SURVEY '));
  if(!line)throw Error('missing original middle route survey receipt');
  type P={east:number;north:number;height:number};
  const route=JSON.parse(line.slice(14)) as {waypoints:P[];rejected:number;transfers:{target:string;foot:P}[];metres:number};
  expect(route.rejected).toBe(0);
  expect(route.transfers.map(t=>t.target)).toEqual(['mountain','town','mountain','town']);
  evidence.weightApproach={scope:'original route, one continuous trusted-input journey',metres:route.metres,expectedTransfers:route.transfers,checkpoints:[]};
  let startIndex=0;
  if(surveyWitness){
   evidence.weightApproach.scope='resumed exact prior accepted foot and unchanged shared repair save; ordinary input thereafter';
   startIndex=route.waypoints.findIndex((q,i)=>surveyReturn?q.east===509.5&&q.north===534.5:surveyNext?q.east===478.5&&q.north===744.5:q.east===491.5&&q.north===751.5&&route.waypoints[i-1]?.east===490.5);
   expect(startIndex).toBeGreaterThan(0);
   const q=route.waypoints[startIndex]!;
   if(!surveyReturn)await walk(q.east,q.north,surveyNext?.09:.055);
  }else{
   // Retrace the genuine wheel approach before rejoining survey at base.
   for(const goal of [[483,424.5],[524.6,326.6]]){
    const completed=evidence.routes.findLast((v:any)=>v.goal.east===goal[0]&&v.goal.north===goal[1]);
    expect(completed,'prior ordinary route to retrace').toBeTruthy();
    const back=completed.route.length>1?completed.route.slice(0,-1).reverse():[completed.from.pose];
    for(const p of back)await walk(p.east,p.north);
   }
   const start=route.waypoints[0]!;
   await plan(start,true);
  }
  evidence.weightApproach.base=await read();
  const before=transfers.length,initialRevision=evidence.weightApproach.base.rev;
  const awaits=route.transfers.slice(surveyReturn?2:surveyWitness?1:0,2);
  let border=0,lastCheckpoint=startIndex;
  for(let i=startIndex+1;i<route.waypoints.length;i++){
   // Join only identical lattice directions (up to 4 steps), never cut
   // round a corner or combine across a wire-domain crossing.
   const previous=route.waypoints[i-1]!,initial=route.waypoints[i]!,expected=awaits[border];
   const de=initial.east-previous.east,dn=initial.north-previous.north;
   if(expected===undefined||Math.abs(initial.north-expected.foot.north)>6)
    for(let k=1;k<4&&i+1<route.waypoints.length;k++){
     const here=route.waypoints[i]!,next=route.waypoints[i+1]!;
     if(next.east-here.east!==de||next.north-here.north!==dn)break;
     i++;
    }
   const p=route.waypoints[i]!;
   const live=await motion();
   const ridge=(live.domain==='mountain'&&Math.min(p.north,live.pose.north)>660)||
     (live.domain==='town'&&Math.max(p.north,live.pose.north)<642&&Math.min(p.north,live.pose.north)>495);
   if(!ridge)await walk(p.east,p.north);
   else{
    // The real saved foot may be a fraction of a metre off the surveyed
    // center, enough to hit the face of a switchback. Prove each outgoing
    // leg with the mounted controller, taking a small local detour when a
    // straight line would be rejected. Never move the actual player here.
    const aims=await page.evaluate(goal=>{
     const s=(window as any).__uw4Slice,start=s.sim.pose,domain=s.presence.currentDomain;
     type Foot={east:number;north:number;height:number};
     const distance=(a:Foot,b:Pick<Foot,'east'|'north'>)=>Math.hypot(a.east-b.east,a.north-b.north);
     const segment=(from:Foot,to:Pick<Foot,'east'|'north'>):Foot|undefined=>{
      const motor=new s.sim.constructor({...from,yaw:0},s.support);motor.setDomainId(domain);
      for(let i=0;i<Math.ceil(distance(from,to)/.118)+12;i++){
       const p=motor.pose,e=to.east-p.east,n=to.north-p.north,d=Math.hypot(e,n);
       if(d<.005)return {...to,height:p.height};
       const amp=Math.sqrt(Math.min(1,d/.125));
       const q=motor.update(1/60,{right:e/d*amp,forward:n/d*amp,lookDx:0,lookDy:0,jumpPressed:false,sprintHeld:false});
       if(!q.grounded||motor.blockedCount)return;
      }
     };
     const direct=segment(start,goal);if(direct)return [direct];
     const bound=distance(start,goal)+1.5,step=.25;
     const origin={u:0,v:0,p:start as Foot,g:0,f:distance(start,goal),prior:-1};
     const queue=[origin],open=[0],visited=new Map<string,number>([['0:0',0]]);
     for(let k=0;open.length&&k<650;k++){
      let best=0;for(let i=1;i<open.length;i++)if(queue[open[i]!]!.f<queue[open[best]!]!.f)best=i;
      const idx=open.splice(best,1)[0]!,item=queue[idx]!;
      if(distance(item.p,goal)<1.2){
       const stop=segment(item.p,goal);
       if(stop){
        const path:Foot[]=[stop];for(let i=idx;i>=0;i=queue[i]!.prior)path.push(queue[i]!.p);path.reverse();
        const compact:Foot[]=[];for(let i=0;i<path.length-1;){let j=path.length-1;while(j>i+1&&!segment(path[i]!,path[j]!))j--;compact.push(path[j]!);i=j;}
        return compact;
       }
      }
      for(const [du,dv] of [[-1,0],[0,-1],[1,0],[0,1],[-1,-1],[1,-1],[1,1],[-1,1]] as const){
       const u=item.u+du,v=item.v+dv,key=u+':'+v;
       if(Math.hypot(u,v)*step>bound)continue;
       const g=item.g+Math.hypot(du,dv)*step;if(g>=(visited.get(key)??Infinity))continue;
       const po=segment(item.p,{east:start.east+u*step,north:start.north+v*step});if(!po)continue;
       visited.set(key,g);open.push(queue.length);queue.push({u,v,p:po,g,f:g+distance(po,goal)*1.05,prior:idx});
      }
     }
     return [];
    },p);
    expect(aims.length,'live mounted ridge route '+JSON.stringify({from:live.pose,goal:p})).toBeGreaterThan(0);
    if(aims.length>1)(evidence.weightApproach.detours??=[]).push({index:i,from:live.pose,goal:p,aims});
    for(const aim of aims)await walk(aim.east,aim.north,.09);
   }
   if(expected&&((expected.target==='mountain'&&p.north>expected.foot.north+.24)||(expected.target==='town'&&p.north<expected.foot.north-.24))){
    evidence.weightApproach.pendingBorder={index:i,foot:p,expected};
    await expect.poll(()=>transfers[before+border]?.domain,{timeout:15000,message:'Presence must accept ordinary '+expected.target+' crossing'}).toBe(expected.target);
    const landed=transfers[before+border]!.landing!;
    expect(Math.hypot(landed.east-expected.foot.east,landed.north-expected.foot.north)).toBeLessThan(1.25);
    expect(Math.abs(landed.height-expected.foot.height)).toBeLessThan(.5);
    await page.screenshot({path:resolve(dir,'middle-crossing-'+expected.target+'.png')});
    border++;
   }
   if(i-lastCheckpoint>=50||i+1===route.waypoints.length){
    lastCheckpoint=i;
    const at=await motion();
    evidence.weightApproach.checkpoints.push({index:i,at,transfers:transfers.slice(before)});
    console.log('D_MOUNTAIN_SURVEY '+JSON.stringify(evidence.weightApproach.checkpoints.at(-1)));
   }
  }
  const arrived=(await read())!,end=route.waypoints.at(-1)!;
  expect(arrived.pose.grounded).toBe(true);expect(arrived.ready).toBe(true);
  expect(arrived.domain).toBe('town');expect(arrived.rev).toBe(initialRevision+awaits.length);
  expect(Math.abs(arrived.pose.height-end.height)).toBeLessThan(.17);
  expect(transfers.slice(before).map(t=>[t.domain,t.revision])).toEqual(awaits.map((t,i)=>[t.target,initialRevision+i+1]));
  evidence.weightApproach.actualTransfers=transfers.slice(before);
  return arrived;
 }
 async function finishWeights(){
  const state=()=>page.evaluate(()=>(window as any).__uw4Slice.presence.getCableLineState(1));
  // Authored second control in middleSouthRoadControls (town-d-r30-upper-roadbed.ts).
  const upperRoad={east:440,north:510};
  // The A source calls this a separate south exit section, not a certified
  // connection to the base. Reuse the existing mounted-support planner to
  // find a legal approach, and report failure rather than inject a foot.
  console.log('D_MOUNTAIN_WEIGHTS wheel-to-middle start');
  if(surveyRoad){
   evidence.weightApproach={scope:'fresh guest at the server-persisted middle approach, preserving the original shared cable save',road:await read()};
  }else if(viaSurvey){
   const arrived=await walkSurveyToMiddle();
   evidence.weightApproach.road=arrived;
  }else{
   evidence.weightApproach={scope:'authored middle-south road, live terrain planner, ordinary inputs',goal:upperRoad};
   await plan(upperRoad,false,{west:401,east:521,south:410,north:534});
   evidence.weightApproach.road=await read();
  }
  expect(evidence.weightApproach.road.pose.grounded).toBe(true);
  expect(evidence.weightApproach.road.domain).toBe('town');
  const go=async(anchor:{east:number;north:number})=>{
    await plan(anchor,true,{west:425,east:451,south:506,north:534});
    const at=(await read())!;
    expect(at.pose.grounded).toBe(true);
    expect(at.domain).toBe('town');
    expect(Math.hypot(at.pose.east-anchor.east,at.pose.north-anchor.north)).toBeLessThan(.35);
    return at;
  };
  // These are physically certified approach feet, not the centers of
  // the actual props (the mounted authority rejects those solid centers).
  const weightTower={east:436.8,north:523.2},weightFrame={east:439.98,north:515.98};
  const awaitFoot=async(p:{east:number;north:number})=>{
   if(surveyRoad)await expect.poll(()=>{const f=townFeet.at(-1);return !!f&&Math.hypot(f.east-p.east,f.north-p.north)<.44;},
    {timeout:6000,message:'mounted server accepted repair foot'}).toBe(true);
  };
  const button=page.locator('#scene-interact');
  evidence.weightApproach.tower=await go(weightTower);
  await awaitFoot(weightTower);
  const eye=evidence.weightApproach.tower.pose,physical=originalFrontRepairAnchors.weightTower;
  await face(Math.atan2(physical.east-eye.east,physical.north-eye.north));
  await expect(button).toContainText('取下配重');
  await page.screenshot({path:resolve(dir,'front-weight-tower.png')});
  if(weights==='approach')return;
  evidence.weightRepairs=[];
  for(let i=0;i<(weights==='first'?1:4);i++){
    if(i>0){await go(weightTower);await awaitFoot(weightTower);}
    await expect(button).toContainText('取下配重');
    await page.keyboard.press('e');
    await expect.poll(()=>state().then(s=>[s.carriedWeight,s.carriedBySelf]),{timeout:10000}).toEqual([i,true]);
    const took=await state(),frame=await go(weightFrame);
    await awaitFoot(weightFrame);
    await expect(button).toContainText('挂上配重');
    await page.keyboard.press('e');
    await expect.poll(()=>state().then(s=>[s.weightMounted[i],s.carriedWeight]),{timeout:10000}).toEqual([true,null]);
    const hung=await state();
    evidence.weightRepairs.push({index:i,took,frame,hung});
    console.log('D_MOUNTAIN_WEIGHTS mounted '+(i+1));
    if(i===0)await page.screenshot({path:resolve(dir,'front-weight-first.png')});
  }
  if(weights==='all')await expect.poll(()=>state().then(s=>s.stage),{timeout:10000}).toBe('full-line');
  evidence.weightFinal=await state();
 }
 try{
  if(fixtureCookie){
   const url=new URL(process.env.JA02_BASE_URL!);
   expect(url.hostname).toBe('127.0.0.1');expect(fixtureCookie).toMatch(/^unwritten_guest_v1=/);
   await context.addCookies([{name:'unwritten_guest_v1',value:fixtureCookie.split('=')[1]!,url:url.origin,httpOnly:true,sameSite:'Lax'}]);
   evidence.mode='diagnostic checkpoint; not a natural full route';
  }
  let deckRequested=false;
  if(dockCookie){
   await page.addInitScript(()=>{
    const w=window as any,list:unknown[]=[];w.__dockRestorePhases=list;let previous='';
    const rc=()=>{
     const s=w.__uw4Slice,p=s?.sim.pose;
     if(p&&s.presence.restoredWorldFoot?.height===26){
      const row={h:Math.round(p.height*100)/100,grounded:p.grounded,ready:!!s.worldGroundReady,deck:s.loader.getSlot('original-front-base-dock')?.state??null};
      const key=JSON.stringify(row);if(key!==previous){list.push(row);previous=key;}
     }
     if(performance.now()<45000&&list.length<500)requestAnimationFrame(rc);
    };
    requestAnimationFrame(rc);
   });
   const deckGate=new Promise<void>(done=>{releaseDeck=()=>done();});
   await page.route('**/original-front-base-dock-r1/deck.glb*',async route=>{
    deckRequested=true;await deckGate;await route.continue();
   });
  }
  await page.setViewportSize({width:1280,height:800});await page.goto('/?name=D-Mountain-Approach',{waitUntil:'domcontentloaded'});
  if(dockCookie){
   await expect.poll(()=>deckRequested,{timeout:45000,message:'real station deck bytes requested and deliberately held'}).toBe(true);
   evidence.heldDeck=await page.evaluate(async()=>{
    const frames=[];
    for(let i=0;i<90;i++){
     await new Promise<void>(r=>requestAnimationFrame(()=>r()));
     const s=(window as any).__uw4Slice,p=s.sim.pose;
     frames.push({h:p.height,e:p.east,n:p.north,grounded:p.grounded,ready:s.worldGroundReady,
      saved:s.presence.restoredWorldFoot,deck:s.loader.getSlot('original-front-base-dock')?.state});
    }
    return frames.filter(f=>f.saved?.height===26);
   });
   expect(evidence.heldDeck.length).toBeGreaterThan(30);
   expect(evidence.heldDeck.every((f:any)=>Math.abs(f.h-26)<.08),'accepted H26 must not fall while the deck arrives').toBe(true);
   expect(evidence.heldDeck.every((f:any)=>!f.ready||f.deck==='mounted'),'ridge-only contact may not release the saved player').toBe(true);
   releaseDeck?.();
   await expect.poll(async()=>{const x=await read();return !!(x?.worldGroundReady&&x.pose.grounded&&!x.cover&&Math.abs(x.pose.height-26)<.08);},{timeout:35000}).toBe(true);
   evidence.beforeDockReload=await read();
   await page.reload({waitUntil:'domcontentloaded'});
   try{
    await expect.poll(async()=>{const x=await read();return !!(x?.worldGroundReady&&x.pose.grounded&&!x.cover&&x.status==='connected'&&x.restoreJoin?.restored);},{timeout:45000}).toBe(true);
    evidence.afterDockReload=await read();
    await page.screenshot({path:resolve(dir,'station-dock-restored.png')});
    expect(evidence.afterDockReload.restoredWorldFoot?.height).toBe(26);
    expect(Math.abs(evidence.afterDockReload.pose.height-26)).toBeLessThan(.08);
    expect(Math.hypot(evidence.afterDockReload.pose.east-522.33,evidence.afterDockReload.pose.north-355.44)).toBeLessThan(.12);
   }finally{evidence.reconnectPhases=await page.evaluate(()=>(window as any).__dockRestorePhases??[]).catch(()=>[]);}
   expect(evidence.reconnectPhases.every((f:any)=>!f.ready||Math.abs(f.h-26)<.08),'post-reload H26 must not drop after readiness').toBe(true);
   expect(evidence.errors).toEqual([]);expect(evidence.http).toEqual([]);
   return;
  }
  await expect.poll(async()=>{const x=await read();return !!(x?.worldGroundReady&&x.pose.grounded&&!x.cover&&x.status==='connected');},{timeout:60000,message:'restored host checkpoint requires exact mounted player ground support'}).toBe(true);
  evidence.start=await read();
  if(surveyWitness){
   const checkpoint=surveyRoad?{domain:'town',foot:{east:439.98,north:515.98,height:140}}:
    surveyReturn?{domain:'town',foot:{east:508.99,north:534.05,height:143.1}}:
    {domain:'mountain',foot:surveyNext?{east:478.72,north:744.5,height:69.55}:{east:491.38,north:751.62,height:56.52}};
   expect(evidence.start.restoreJoin).toMatchObject({restored:true,...checkpoint});
   const line=await page.evaluate(()=>(window as any).__uw4Slice.presence.getCableLineState(1));
   expect(line).toMatchObject({version:22,impacts:9,brakePulled:true,cableTurns:3,weightMounted:[false,false,false,false]});
   evidence.restoredRealCable=line;
   await finishWeights();
   expect(evidence.errors).toEqual([]);expect(evidence.http).toEqual([]);
   return;
  }
  expect(evidence.start.domain).toBe('town');
  if(seamCookie){
   expect(Math.hypot(evidence.start.pose.east-362.2,evidence.start.pose.north-507.1)).toBeLessThan(.25);
   await expect.poll(()=>page.evaluate(()=>{
    const s=(window as any).__uw4Slice;
    return s.loader.getSlot('town-core-town-fill-b3x')?.state==='mounted'&&s.loader.getSlot('town-core')?.state==='mounted';
   }),{timeout:30000,message:'both original terrain owners mounted at restored seam'}).toBe(true);
   await page.screenshot({path:resolve(dir,'overhang-start.png')});
   const verifyHost=async(east:number,north:number)=>{
    await expect.poll(()=>townFeet.some(q=>Math.hypot(q.east-east,q.north-north)<.30),{timeout:10000,message:'server must accept actual town foot across the seam'}).toBe(true);
   };
   const count=(await read())!.blocked;townFeet.length=0;
   await walk(361.5,507.5);await walk(360.5,508.5);await verifyHost(360.5,508.5);
   evidence.overhangCrossed=await read();
   await page.screenshot({path:resolve(dir,'overhang-crossed.png')});
   townFeet.length=0;await walk(362.2,507.1);await verifyHost(362.2,507.1);
   evidence.overhangReturned=await read();
   expect(evidence.overhangReturned.id).toBe(evidence.start.id);
   expect(evidence.overhangReturned.pose.grounded).toBe(true);
   expect(evidence.overhangReturned.blocked).toBe(count);
   expect(evidence.errors).toEqual([]);expect(evidence.http).toEqual([]);
   return;
  }
  if(resumeCookie){
    expect(evidence.start.restoreJoin).toMatchObject({restored:true,domain:'town',foot:{east:522.33,north:355.44,height:26}});
    expect(evidence.start.worldGroundReady).toBe(true);
    evidence.mode='isolated previously accepted station foot; all mechanics performed anew';
    evidence.station=evidence.start;evidence.restored=evidence.start;
  }else{
  if(staged){
    const stages=[[250,185],[280,195],[310,210],[340,225],[370,240],[400,250],[430,255],[460,255],[480,255]];
    for(const [east,north] of stages)await plan({east,north});
  }
  await plan({east:500,north:255});evidence.apron=await read();
  await plan({east:500,north:267});evidence.activation=await read();
  await expect.poll(async()=> (await read())?.front.filter((c:any)=>c.state==='mounted').length,{timeout:25000}).toBeGreaterThan(0);
  // Both route halves independently surveyed against the original mounted
  // Node supportsStep in both directions at <= .125m; never use the lower
  // town plane below the original station. These are aims, not pose writes.
  const originalApproach=[
    [500,267],[500,275],[500,276],[492,276],[490,276],[491,277],[491,285],
    [493,288],[495,290],[495,298],[495,306],[495,314],[495,321],
    [496,329],[496,337],[496,341],[499,346],[507,346],[515,346],
    [518,347.8],[514,350.3],[510,350.8],[510.5,351.3],[509.5,351.8],
    [512.5,352.3],[516.5,352.8],[520.5,354.8],[522.5,355.5]
  ];
  evidence.authoritySurvey=originalApproach;
  for(const [east,north] of originalApproach)await walk(east,north);
  evidence.station=await read();expect(Math.hypot(evidence.station.pose.east-522.5,evidence.station.pose.north-355.5)).toBeLessThan(.3);
  if(!staged)expect(evidence.station.blocked).toBe(0);
  expect(evidence.station.domain).toBe('town');expect(Math.abs(evidence.station.pose.height-26)).toBeLessThan(.08);
  if(staged){
    // Keep uninterrupted/zero-rejection acceptance separate. This mode asks
    // whether the server actually certifies the arrived station position.
    const match=()=>townFeet.filter(p=>Math.hypot(p.east-522.5,p.north-355.5)<.35&&Math.abs(p.height-26)<.08).at(-1);
    try{await expect.poll(()=>!!match(),{timeout:8000,message:'station foot must be accepted by Presence'}).toBe(true);}
    finally{evidence.stationAuthority={accepted:match()??null,last:townFeet.slice(-4)};}
  }
  await page.waitForTimeout(400);await page.reload({waitUntil:'domcontentloaded'});
  await expect.poll(async()=>{const x=await read();return !!(x?.worldGroundReady&&x.pose.grounded&&!x.cover&&x.status==='connected');},{timeout:60000,message:'restored host checkpoint requires exact mounted player ground support'}).toBe(true);
  evidence.restored=await read();evidence.restoreGroundTrace=evidence.restored.groundTrace;
  expect(evidence.restored.restoreJoin).toMatchObject({domain:'town',revision:evidence.restored.rev,restored:true});
  expect(Math.hypot(evidence.restored.restoreJoin.foot.east-evidence.station.pose.east,evidence.restored.restoreJoin.foot.north-evidence.station.pose.north)).toBeLessThan(.03);
  expect(Math.abs(evidence.restored.restoreJoin.foot.height-evidence.station.pose.height)).toBeLessThan(.03);
  expect(evidence.restored.worldGroundReady).toBe(true);
  expect(evidence.restored.restoreSupport.savedExact?.topH).toBe(26);
  expect(Math.hypot(evidence.restored.pose.east-522.5,evidence.restored.pose.north-355.5)).toBeLessThan(.3);expect(Math.abs(evidence.restored.pose.height-26)).toBeLessThan(.08);
  }
  // A restored player can already stand on the adjacent ridge at H26.
  // That does not mean the distinct boat/cabin deck support is mounted.
  await expect.poll(()=>page.evaluate(()=>{
   const s=(window as any).__uw4Slice,p=s.sim.pose,domain=s.presence.currentDomain;
   const owner='original-front-base-dock';
   const chunk=s.loader.report().chunks.find((c:any)=>c.chunkId===owner);
   const support=[524.45,527.55].map(east=>{
    const hit=s.support.query({east,north:351.9,heightH:26.43,maxDrop:5,domainId:domain});
    return {east,id:hit?.canonicalId??null,height:hit?.topH??null};
   });
   return {domain,grounded:p.grounded,mounted:chunk?.state==='mounted',ownerState:chunk?.state??null,support};
  }).then(s=>{
   evidence.dockReadiness=s;
   return s.domain==='town'&&s.grounded&&s.mounted&&s.support.every(q=>q.id?.includes('original-front-base-dock')&&q.height===26);
  }),{timeout:25000,message:'wait for both exact owned dock support surfaces, not neighbouring ridge at H26'}).toBe(true);
  // Both lower cabin exit approaches must resolve to the deck, not the hillside.
  await plan({east:524.45,north:351.9,height:26},true);
  evidence.deck=await page.evaluate(()=>[524.45,527.55].map(east=>{
    const s=(window as any).__uw4Slice;
    const q=s.support.query({east,north:351.9,heightH:26.43,maxDrop:5,domainId:'town'});
    return {east,id:q?.canonicalId,height:q?.topH,pose:s.sim.pose};
  }));
  await page.screenshot({path:resolve(dir,'front-deck.png')});
  for(const q of evidence.deck){expect(q.height).toBe(26);expect(q.id).toContain('original-front-base-dock');}
  expect(Math.abs(evidence.deck[0].pose.height-26)).toBeLessThan(.01);
  // Continue from the restored, actually reached station to the real
  // surveyed railway hall. The exact planner probes the public LocalWalkSim;
  // the player still walks every leg with trusted keyboard/mouse input.
  await plan({east:524.6,north:326.6,height:26.14},true);
  evidence.brake=await read();expect(Math.abs(evidence.brake.pose.height-26.14)).toBeLessThan(.08);
  expect(evidence.brake.pose.grounded).toBe(true);
  await expect(page.locator('#scene-interact')).toContainText('除锈');
  const cable=()=>page.evaluate(()=>(window as any).__uw4Slice.presence.getCableLineState(1));
  const before=await cable();expect(before.stage).toBe('one-station');expect(before.impacts).toBe(0);
  // Exceed the original server's 2s freshness window: E must force an exact
  // pose before the repair. Do not write any server or client state.
  await page.waitForTimeout(2400);
  await page.keyboard.press('e');
  await expect.poll(async()=> (await cable()).impacts,{timeout:10000}).toBe(1);
  for(let i=2;i<=9;i++){
   await page.waitForTimeout(350);await page.keyboard.press('e');
   await expect.poll(async()=> (await cable()).impacts,{timeout:7000}).toBe(i);
  }
  await expect(page.locator('#scene-interact')).toContainText('拉下手刹');
  await page.waitForTimeout(2400);await page.keyboard.press('e');
  await expect.poll(async()=> (await cable()).brakePulled,{timeout:10000}).toBe(true);
  evidence.brakeAuthority={before,after:await cable(),scope:'original server, fresh contact, nine E strikes and brake'};
  if(process.env.UW4_MOUNTAIN_CABLE==='1'){
    // New continuation: use the same mounted collision planner, then ordinary
    // trusted keyboard input from the accepted brake to the actual cable wheel.
    // Capture both client pose and host-issued feet/status; local affordance is
    // not treated as proof that the mounted host certified the repair location.
    await plan({east:483,north:424.5},true);
    evidence.cableWheel=await page.evaluate(()=>{
      const s=(window as any).__uw4Slice,p=s.sim.pose,d=s.presence.currentDomain;
      return {pose:{...p},support:{authored:s.support.queryAuthoredWalk({east:p.east,north:p.north,standH:p.height,radius:.27,maxStep:.43,domainId:d}),
        near:s.support.query({east:p.east,north:p.north,heightH:p.height+.43,maxDrop:.89,domainId:d}),
        chunks:s.loader.getChunkStatesAt(d,p.east,p.north,p.height).map((c:any)=>({id:c.chunkId,state:c.state,colliders:c.runtime.colliders}))},
        label:document.getElementById('scene-interact')?.textContent,repair:s.presence.getCableLineState(1)};
    });
    expect(Math.hypot(evidence.cableWheel.pose.east-483,evidence.cableWheel.pose.north-424.5)).toBeLessThan(2.25);
    await expect(page.locator('#scene-interact')).toContainText('拉紧缆索');
    const heightBefore=evidence.cableWheel.repair.cableHeight;
    await page.keyboard.press('e');
    await expect.poll(async()=> (await cable()).cableHeight,{timeout:10000,message:'real cable-wheel interaction must move host repair state'}).toBeGreaterThan(heightBefore);
    evidence.cableWheel.afterOnePlayerAction=await cable();
    // Alignment advances by discrete ordinary E interactions (not a held
    // key/repeat); enforce the server's per-action 240 ms cadence.
    for(let lift=1;lift<8;lift++){
      const beforeLift=(await cable()).cableHeight;
      await page.waitForTimeout(300);await page.keyboard.press('e');
      await expect.poll(async()=> (await cable()).cableHeight,{timeout:10000,message:`ordinary E lift ${lift+1} must advance host cable state`}).toBeGreaterThan(beforeLift);
    }
    await expect.poll(async()=> (await cable()).cableAligned,{timeout:10000}).toBe(true);
    for(let turn=0;turn<3;turn++){
      await expect.poll(async()=> (await cable()).cableTurns,{timeout:10000}).toBe(turn);
      await page.waitForTimeout(300);await page.keyboard.press('e');
      await expect.poll(async()=> (await cable()).cableTurns,{timeout:10000,message:`ordinary E turn ${turn+1} must advance the host reducer`}).toBe(turn+1);
    }
    evidence.cableWheel.afterAlignmentAndTurns=await cable();
    expect(evidence.cableWheel.afterAlignmentAndTurns.cableAligned).toBe(true);
    expect(evidence.cableWheel.afterAlignmentAndTurns.cableTurns).toBe(3);
    if(continueWeights)await finishWeights();
  }
  expect(evidence.errors).toEqual([]);expect(evidence.http).toEqual([]);
 }finally{releaseDeck?.();evidence.final=await read().catch(()=>null);evidence.hostFoot=evidence.hostFoot.slice(-12);evidence.motionStatus=evidence.motionStatus.slice(-12);await writeFile(resolve(dir,'d-mountain-approach.json'),JSON.stringify(evidence,null,2));console.log('D_MOUNTAIN_APPROACH '+JSON.stringify({apron:evidence.apron?.pose,activation:evidence.activation?.pose,station:evidence.station?.pose,final:evidence.final?.pose,cableWheel:evidence.cableWheel,weightRoad:evidence.weightApproach?.road?.pose,weightTower:evidence.weightApproach?.tower?.pose,weightRepairs:evidence.weightRepairs?.length,weightStage:evidence.weightFinal?.stage,hostFoot:evidence.hostFoot,motionStatus:evidence.motionStatus,blocked:evidence.final?.blocked,legs:evidence.legs.length,errors:evidence.errors,http:evidence.http,log:evidence.final?.log}));}
});
