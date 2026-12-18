/** Ordinary entry, trusted input only. No seeded checkpoint or sim mutation. */
import {installCraterTimeline} from './crater-timeline';
import {cradleCraterTurnWindows} from './crater-driver-turn';
import {visitFirstMine,prepareDeepMineAims} from './d-friend-first-mine';
import {test,expect} from '@playwright/test';
import {writeFile,mkdir,readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {candidateFootPrefix,readCandidateFoot} from '../../src/presence/candidate-motion-wire';
import {readRecord,RECORD_BYTES} from '../../src/presence/protocol';
import {defaultPresenceWorldDomains,presenceLocalFootToWorld} from '../../src/presence/world-domain-registry';
// Keep the original art footway unchanged. Its south bend clips a 45cm
// ledge on return; the north aisle passes both server sweeps at ±20cm.
const rimPublicAccessFootway=[[-40,159],[-42,160.4],[-51,160.4],[-55,162],[-66,162],[-67,159]] as const;
test('original west same-foot transfer and return from ordinary entry',async({page})=>{
 const transferPerf=process.env.UW4_CRATER_REAL_TRANSITION_PERF==='1';
 const trace=transferPerf||process.env.UW4_CRATER_TIMELINE==='1';if(trace)await page.addInitScript(installCraterTimeline,transferPerf?50:100);
 const floor=process.env.UW4_WEST_FLOOR==='1',downOnly=process.env.UW4_WEST_FLOOR_DOWN==='1';
 const mine=process.env.UW4_FRIEND_MINE==='1',deep=process.env.UW4_FRIEND_MINE_DEEP==='1';
 if(deep)expect(mine).toBe(true);
 if(mine)expect(floor&&!downOnly&&process.env.UW4_WEST_STAGED_PROBE==='roundtrip'&&process.env.UW4_WEST_JUMP_SEAM!=='1').toBe(true);
 test.setTimeout(mine?2_400_000:floor?245000:240000);
 const deepAims=deep?prepareDeepMineAims():undefined;
 const jumpSeam=process.env.UW4_WEST_JUMP_SEAM==='1';
 const reconnect=process.env.UW4_WEST_RECONNECT==='1';
 const evidence:any={legs:[],http:[],errors:[],seamControls:[]};
 const town=defaultPresenceWorldDomains.find(d=>d.id==='town')!;
 const townFeet:{east:number;north:number;height:number}[]=[];
 if(reconnect)page.on('websocket',ws=>ws.on('framereceived',({payload})=>{
  if(typeof payload==='string'||payload[0]!==candidateFootPrefix)return;
  const a=readCandidateFoot(payload);
  if(!a||a.revision!==0||a.record.id!==evidence.start?.id)return;
  const f=presenceLocalFootToWorld(town,{east:a.record.east/100,north:a.record.north/100,height:a.record.height/100});
  if(f)townFeet.push(f);
 }));
 const transfers:{domain:string;revision:number}[]=[];
 if(mine){
  let lastAcceptedMineFoot:{revision:number;foot:any;version:number;seq:number;receivedAt:number}|undefined;
  evidence.transfers=transfers;
  page.on('websocket',ws=>{
   ws.on('framesent',({payload})=>{
    // Clients upload the original 12-byte pose record; candidateFoot is a
    // server-to-client accepted-pose echo, not the outbound wire format.
    if(typeof payload==='string'||payload.length!==RECORD_BYTES)return;
    const a=readRecord(payload),epoch=transfers.at(-1);
    if(!a||!epoch||!epoch.domain.startsWith('underground/mine'))return;
    const domain=epoch.domain;
    const d=defaultPresenceWorldDomains.find(x=>x.id===domain)!,p=presenceLocalFootToWorld(d,{east:a.east/100,north:a.north/100,height:a.height/100});
    if(p){const rows=evidence.minePoseFrames??=[];rows.push({source:'client-send',domain,revision:epoch.revision,seq:a.seq,receivedAt:Date.now(),wire:{eastCm:a.east,northCm:a.north,heightCm:a.height},foot:{...p,yaw:a.yaw*Math.PI*2/65536}});if(rows.length>200)rows.shift();}
   });
   ws.on('framereceived',({payload})=>{
   if(typeof payload!=='string'&&payload[0]===candidateFootPrefix)try{
    const a=readCandidateFoot(payload),epoch=transfers.at(-1),domain=epoch?.domain;
    if(a&&domain?.startsWith('underground/mine')){
     const d=defaultPresenceWorldDomains.find(x=>x.id===domain)!,foot=presenceLocalFootToWorld(d,{east:a.record.east/100,north:a.record.north/100,height:a.record.height/100});
     if(foot){lastAcceptedMineFoot={revision:a.revision,foot,version:a.version,seq:a.record.seq,receivedAt:Date.now()};const rows=evidence.minePoseFrames??=[];rows.push({source:'server-accepted',domain,revision:a.revision,seq:a.record.seq,version:a.version,receivedAt:lastAcceptedMineFoot.receivedAt,foot});if(rows.length>200)rows.shift();}
    }
   }catch{}
   if(typeof payload!=='string')return;
   if(payload.includes('"kind":"underground-runtime"'))try{
    const packet=JSON.parse(payload),state=packet.state;
    if(state&&typeof state.domainId==='string'&&state.domainId.startsWith('underground/')){
     const rows=evidence.undergroundRuntime??=[];
     rows.push({at:Date.now(),domainId:state.domainId,domainRevision:state.domainRevision,acceptedFoot:state.domainId.startsWith('underground/mine')?lastAcceptedMineFoot:undefined,departures:state.departures,
      returnShaft:state.returnShaft,lift:state.lift,protectedMotion:state.protectedMotion,departureAck:state.departureAck});
     if(rows.length>100)rows.shift();
    }
   }catch{}
   if(payload.includes('"type":"world-domain-foot"'))try{
    const m=JSON.parse(payload);
    if(m.domain?.startsWith('underground/mine')&&m.foot){lastAcceptedMineFoot={revision:m.revision,foot:m.foot,version:m.version,seq:m.seq,receivedAt:Date.now()};const rows=evidence.minePoseFrames??=[];rows.push({source:'server-accepted-text',domain:m.domain,revision:m.revision,seq:m.seq,version:m.version,receivedAt:lastAcceptedMineFoot.receivedAt,foot:m.foot});if(rows.length>200)rows.shift();}
   }catch{}
   if(payload.includes('world-domain-motion-status')){
    const m=JSON.parse(payload);
    if(m.domain?.startsWith('underground/mine')){
     const poses=(evidence.minePoseFrames??[]).filter((x:any)=>x.source==='client-send'&&x.revision===m.revision);
     const rows=evidence.mineMotionStatus??=[];rows.push({domain:m.domain,revision:m.revision,seq:m.seq,certified:m.certified,reason:m.reason,receivedAt:Date.now(),
      candidate:poses.slice().reverse().find((x:any)=>x.seq===m.seq),precedingClientPoses:poses.slice(-5),lastAccepted:lastAcceptedMineFoot});if(rows.length>64)rows.shift();
    }
    if(m.domain==='west'&&m.revision===(deep?5:3)){
     const events=evidence.returnMotion??=[];
     events.push({seq:m.seq,certified:m.certified,reason:m.reason,leg:evidence.legs.length});
     if(events.length>16)events.shift();
    }
    return;
   }
   if(!payload.includes('world-domain-transfer-result'))return;
   const m=JSON.parse(payload);
   if(m.type==='world-domain-transfer-result'&&m.kind==='accepted')transfers.push({domain:m.domain,revision:m.revision});
   });
  });
 }
 const dir=resolve(process.env.JA02_EVIDENCE_DIR!);await mkdir(dir,{recursive:true});
 const save=()=>writeFile(resolve(dir,'d-west-crater-walk.json'),JSON.stringify(evidence,null,2));
 page.on('pageerror',e=>evidence.errors.push(String(e)));
 page.on('response',r=>{if(r.status()>=400&&!r.url().endsWith('/favicon.ico'))evidence.http.push(r.status()+' '+r.url())});
 const read=()=>page.evaluate(()=>{const timer=(window as any).__craterTimeline,t=timer&&performance.now();try{const s=(window as any).__uw4Slice;if(!s)return null;const p=s.sim.pose,d=s.presence.currentDomain;return {pose:{...p},domain:d,revision:s.presence.domainRevisionValue,id:s.presence.id,status:s.presence.currentStatus,active:s.input.state.active,pointerLocked:s.input.pointerLocked,needsEscape:s.sim.needsEscape,ready:s.loader.hasTraversableChunkAt(d,p.east,p.north,p.height+.12),cover:!document.getElementById('loading-cover')!.hidden,transitionPrewarm:s.transitionPrewarm,blocked:s.sim.blockedCount,report:s.loader.report().chunks.filter((c:any)=>c.domainId==='west'||c.chunkId==='original-town-west-seam').map((c:any)=>({id:c.chunkId,state:c.state,blocked:c.blocked})),log:s.log,perf:(window as any).__uw4Perf.summary()};}finally{timer?.span('harness.snapshot',t);}});
 const readMotion=()=>page.evaluate(()=>{const s=(window as any).__uw4Slice;return {pose:{...s.sim.pose},domain:s.presence.currentDomain,blocked:s.sim.blockedCount};});
 const angle=(x:number)=>Math.atan2(Math.sin(x),Math.cos(x));
 async function face(yaw:number){
  await page.locator('#app-canvas').click({position:{x:640,y:400}});
  for(let i=0;i<12;i++){
   const p=(await readMotion()).pose,d=angle(yaw-p.yaw);if(Math.abs(d)<.004)return;
   const dx=Math.max(-490,Math.min(490,Math.round(-d/.002)));
   await page.mouse.move(640,400);await page.mouse.down();await page.mouse.move(640+dx,400,{steps:4});await page.mouse.up();await page.waitForTimeout(65);
  }
 }
 async function walkTo(east:number,north:number,tolerance=.28,sprint=false){
  let stalled=0;
  for(let i=0;i<65;i++){
   const p=(await readMotion()).pose,d=Math.hypot(east-p.east,north-p.north);if(d<tolerance)return;
   const yaw=Math.atan2(east-p.east,north-p.north);
   // A short sprint tap can overshoot a 14 cm waypoint on both sides.
   // Finish at walk speed and back up without swinging the camera 180°.
   const fine=mine&&d<1,run=sprint&&!fine;
   const reverse=fine&&Math.abs(angle(yaw-p.yaw))>Math.PI*.75;
   const key=reverse?'s':'w';
   await face(reverse?yaw+Math.PI:yaw);
   if(run)await page.keyboard.down('Shift');
   await page.keyboard.down(key);
   try{
    const duration=fine?Math.max(stalled?16:0,d/7.5*1000-24):Math.max(20,Math.min(2600,d/(run?11.3:7.5)*(run?950:850)));
    if(duration>0)await page.waitForTimeout(duration);
   }
   finally{await page.keyboard.up(key);if(run)await page.keyboard.up('Shift');}
   await page.waitForTimeout(sprint?30:80);
   const q=await readMotion();evidence.legs.push({target:[east,north],at:q?.pose,domain:q?.domain,blocked:q?.blocked});
   stalled=Math.hypot(q!.pose.east-p.east,q!.pose.north-p.north)<.001?stalled+1:0;
   if(i>4&&stalled>=(mine?5:1))throw Error('walk stopped '+JSON.stringify(q?.pose));
  }
  throw Error('route timeout');
 }
 async function cross(target:string,heading:number){
  await face(heading);
  if(jumpSeam){
   await page.locator('#desktop-enter').click();
   await expect.poll(()=>page.evaluate(()=>document.pointerLockElement?.id)).toBe('app-canvas');
   await page.keyboard.press('Space');
   await expect.poll(async()=>!(await readMotion()).pose.grounded,{timeout:3000}).toBe(true);
  }
  await page.keyboard.down('w');
  try{await expect.poll(async()=> (await read())?.domain,{timeout:16000,intervals:[100,250,500]}).toBe(target);}finally{await page.keyboard.up('w');}
  await expect.poll(async()=>page.evaluate(target=>{
    const s=(window as any).__uw4Slice;
    return !!s&&s.presence.currentDomain===target&&!s.domainWorksets.pending&&s.sim.pose.grounded&&!s.sim.needsEscape&&
      document.querySelector<HTMLButtonElement>('#desktop-enter')?.disabled===false;
  },target),{timeout:15000}).toBe(true);
  if(jumpSeam){
   const x=(await read())!;expect(x.pointerLocked,'ordinary same-foot seam must retain desktop control').toBe(true);expect(x.active).toBe(true);
   evidence.seamControls.push({target,pose:x.pose,revision:x.revision,pointerLocked:x.pointerLocked,active:x.active,needsEscape:x.needsEscape,blocked:x.blocked});
   await page.keyboard.press('Escape');
   await expect.poll(()=>page.evaluate(()=>document.pointerLockElement?.id??null)).toBeNull();
  }
 }
 try{
  await page.setViewportSize({width:1280,height:800});
  const requiredBackend=process.env.UW4_CRATER_AB_BACKEND;
  if(requiredBackend&&requiredBackend!=='webgpu'&&requiredBackend!=='webgl2')throw Error('Expected explicit native A/B backend');
  const followSwap=process.env.UW4_CRATER_AB_MODE==='follow';
  evidence.comparison={requiredBackend,mode:followSwap?'follow':'control'};
  await page.goto('/?name=D-West-Walk'+(requiredBackend?'&backend='+requiredBackend:'')+(followSwap?'&daotPrewarmSwap=follow':''),{waitUntil:'domcontentloaded'});
  if(requiredBackend)await expect.poll(()=>page.evaluate(()=>(window as any).__uw4Slice?.host.backend),
   {timeout:55000,message:'Do not compare different graphics backends'}).toBe(requiredBackend);
  await expect.poll(async()=>{const x=await read();return !!(x?.ready&&x.pose.grounded&&!x.cover&&x.status==='connected');},{timeout:60000}).toBe(true);
  evidence.start=await read();expect(evidence.start.domain).toBe('town');expect(evidence.start.revision).toBe(0);
  const rim=floor||process.env.UW4_WEST_RIM==='1',seamNorth=rim?159:180;
  const planTo=(targetEast:number)=>page.evaluate(({seamNorth,targetEast})=>{const timer=(window as any).__craterTimeline,t=timer&&performance.now();try{
   const s=(window as any).__uw4Slice,origin=s.sim.pose,goal={east:targetEast,north:seamNorth};
   type P={east:number;north:number;height:number};
   const dist=(a:P,b:{east:number;north:number})=>Math.hypot(a.east-b.east,a.north-b.north);
   const seg=(a:P,b:{east:number;north:number}):P|undefined=>{
    let h=a.height;const n=Math.max(1,Math.ceil(dist(a,b)/.35));
    for(let i=1;i<=n;i++){const east=a.east+(b.east-a.east)*i/n,north=a.north+(b.north-a.north)*i/n;
     const hit=s.support.query({east,north,heightH:h+.43,maxDrop:.89,domainId:'town'});
     if(!hit||s.support.bodyBlocked({east,north,standH:hit.topH,supportHeight:hit.topH,radius:.38,domainId:'town'}))return;
     h=hit.topH;
    }return {...b,height:h};
   };
   const step=3,key=(i:number,j:number)=>i+','+j,start={i:0,j:0,p:origin as P,g:0,f:dist(origin,goal),prev:null as string|null};
   const nodes=new Map<string,typeof start>([['0,0',start]]),open=new Set(['0,0']),closed=new Set<string>();
   let end:string|undefined,finish:P|undefined;
   while(open.size&&closed.size<15000){
    let best='',cost=Infinity;for(const k of open){const q=nodes.get(k)!;if(q.f<cost){cost=q.f;best=k}}
    const cur=nodes.get(best)!;open.delete(best);closed.add(best);
    if(dist(cur.p,goal)<9){const p=seg(cur.p,goal);if(p){end=best;finish=p;break}}
    for(const [di,dj] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]]){
     const i=cur.i+di,j=cur.j+dj,k=key(i,j),east=origin.east+i*step,north=origin.north+j*step;
     if(closed.has(k)||east<4||east>260||north<110||north>255)continue;
     const g=cur.g+step*Math.hypot(di,dj);if(g>=(nodes.get(k)?.g??Infinity))continue;
     const p=seg(cur.p,{east,north});if(!p)continue;
     nodes.set(k,{i,j,p,g,f:g+dist(p,goal)*1.05,prev:best});open.add(k);
    }
   }
   if(!end||!finish)return [];
   const rev:P[]=[finish];for(let k:string|null=end;k!==null;k=nodes.get(k)!.prev)rev.push(nodes.get(k)!.p);
   const full=rev.reverse(),out:P[]=[full[0]!];let i=0;
   while(i<full.length-1){let j=Math.min(full.length-1,i+8);while(j>i+1&&!seg(full[i]!,full[j]!))j--;out.push(full[j]!);i=j}
   return out;
   }finally{timer?.span('harness.astar',t);}
  },{seamNorth,targetEast});
  if(process.env.UW4_WEST_STAGED_PROBE!=='0'&&process.env.UW4_WEST_STAGED_PROBE!==undefined){
    type Motion=Awaited<ReturnType<typeof readMotion>>;
    const stages:{targetEast:number;route:Awaited<ReturnType<typeof planTo>>;
      supportFront:{east:number;owner:string|null;height:number|null}[];before:Motion;after?:Motion}[]=[];
    evidence.stages=stages;
    for(const targetEast of [185,164,145,120,101,82,64,48,24,reconnect?14:8]){
      // Freeze only the last A/B bend from the successful real walk. The
      // generic planner can take a different, blocked diagonal under the
      // railway depending on fractional input on the prior frame.
      const witnessed=!!requiredBackend&&targetEast===8&&seamNorth===180;
      const route=await planTo(targetEast);
      const supportFront=await page.evaluate(({seamNorth,targetEast})=>{
        const s=(window as any).__uw4Slice,p=s.sim.pose;
        return Array.from({length:Math.ceil(Math.abs(targetEast-p.east))+1},(_,i)=>{
          const east=Math.max(targetEast,p.east-i);
          const hit=s.support.query({east,north:seamNorth,heightH:60,maxDrop:60,domainId:'town'});
          return {east,owner:hit?.canonicalId??null,height:hit?.topH??null};
        });
      },{seamNorth,targetEast});
      const stage={targetEast,route,supportFront,before:await readMotion(),after:undefined as Awaited<ReturnType<typeof readMotion>>|undefined};
      stages.push(stage);
      if(witnessed){
        expect(Math.hypot(stage.before.pose.east-24,stage.before.pose.north-180)).toBeLessThan(.5);
        const points=[{east:24.014,north:177,height:10},{east:21.01,north:174,height:11.16},
          {east:8,north:180,height:12.37}];
        stage.route=[stage.before.pose,...points];
        for(const p of points)await walkTo(p.east,p.north,.23);
      }else{
        if(route.length<=1)break;
        for(const p of route.slice(1))await walkTo(p.east,p.north,.40);
      }
      stage.after=await readMotion();
    }
    const stops=stages.map(a=>({target:a.targetEast,reached:a.after?.pose.east??null,firstNoSupport:a.supportFront.find(p=>!p.owner)?.east??null}));
    console.log('WEST_STAGED '+JSON.stringify(stops));
    expect(stops.every(stage=>stage.reached!==null),'staged ordinary west approach').toBe(true);
    if(process.env.UW4_WEST_STAGED_PROBE==='1')return;
  }else{
    const route=await planTo(8);
    evidence.route=route;expect(route.length,'original terrain route').toBeGreaterThan(1);
    for(const p of route.slice(1))await walkTo(p.east,p.north,.2);
  }
  if(reconnect){
    const match=()=>townFeet.filter(f=>Math.hypot(f.east-14,f.north-seamNorth)<.45).at(-1);
    await expect.poll(()=>!!match(),{timeout:10000,message:'server accepted a foot in the approach, not just a local pose'}).toBe(true);
    evidence.checkpoint={accepted:match(),preReload:await readMotion()};
    await page.reload({waitUntil:'domcontentloaded'});
    const restored=()=>page.evaluate(()=>{
      const s=(window as any).__uw4Slice;
      if(!s?.presence)return null;
      return {foot:s.presence.restoredWorldFoot,id:s.presence.id,rev:s.presence.domainRevisionValue,stage:s.startupViewGate,
        canEnter:!document.querySelector<HTMLButtonElement>('#desktop-enter')?.disabled,
        cover:!document.getElementById('loading-cover')?.hidden,pose:{...s.sim.pose}};
    });
    await expect.poll(async()=>!!(await restored())?.foot,{timeout:20000}).toBe(true);
    evidence.checkpoint.restored=await restored();
    expect(evidence.checkpoint.restored.rev).toBe(0);
    expect(Math.abs(evidence.checkpoint.restored.foot.east-14)).toBeLessThan(.45);
    try{
      await expect.poll(async()=>{const r=await restored();return !!r?.canEnter&&!r.cover&&r.pose.grounded;},{timeout:22000,message:'resumed exact approach V/S is ready to accept ordinary input'}).toBe(true);
    }finally{evidence.checkpoint.final=await restored();}
    await walkTo(17,seamNorth,.30);
    evidence.checkpoint.moved=await readMotion();
    expect(evidence.http).toEqual([]);expect(evidence.errors).toEqual([]);
    return;
  }
  await expect.poll(async()=> (await read())?.report.filter((r:any)=>r.id.startsWith('original-west/')).length,{timeout:10000}).toBe(50);
  await walkTo(.6,seamNorth,.12);
  evidence.before=await read();
  await cross('west',-Math.PI/2);
  evidence.entered=await read();expect(evidence.entered.revision).toBe(1);
  if(transferPerf){
   // Let the freshly accepted west workset actually draw. Capture native
   // first-look performance without adding any more diagnostic probes.
   await expect.poll(()=>page.evaluate(()=>{
    const s=(window as any).__uw4Slice;return s?.worldGroundReady&&s.presence.currentDomain==='west'&&s.sim.pose.grounded
      &&!s.domainWorksets.pending&&(s.sampler.latestFrame?.draws??0)>0;
   }),{timeout:12000}).toBe(true);
   await page.locator('#app-canvas').click({position:{x:640,y:400}});
   evidence.westFirstTurn=await cradleCraterTurnWindows(page,'west',false);
   // A long traversal can hit an independent downstream limit. Preserve
   // already measured real arrival attribution while that context is alive.
   evidence.westFirstTurnTimeline=await page.evaluate(()=>(window as any).__craterTimeline?.snapshot());
   await page.screenshot({path:resolve(dir,'original-crater-natural-entry.png')});
   await save();
  }
  await walkTo(-9,seamNorth,.12);evidence.west=await read();
  expect(evidence.west.pose.east).toBeLessThan(-8);
  if(rim){
    const path=[[-9,159],...rimPublicAccessFootway,[-71.5335,159]] as const;
    for(const [e,n] of path)await walkTo(e,n,.16);
    evidence.rim=await read();expect(evidence.rim.pose.east).toBeLessThan(-71);
    if(floor){
      const route=JSON.parse(process.env.UW4_WEST_FLOOR_ROUTE!),points=[...route.points,route.floor];
      expect(route.points).toHaveLength(105);
      for(const [i,p] of points.slice(1).entries()){
        await walkTo(p.east,p.north,.14,true);
        if(i%8===0){evidence.spiralProgress={index:i+1,pose:(await readMotion()).pose};await save();}
      }
      evidence.floor=await read();expect(evidence.floor.pose.height).toBeLessThan(-24.1);
      expect(Math.hypot(evidence.floor.pose.east-route.floor.east,evidence.floor.pose.north-route.floor.north)).toBeLessThan(.15);
      expect(evidence.floor.blocked).toBe(evidence.start.blocked);expect(evidence.errors).toEqual([]);expect(evidence.http).toEqual([]);
      if(transferPerf){
       await page.locator('#app-canvas').click({position:{x:640,y:400}});
       evidence.floorTurn=await cradleCraterTurnWindows(page,'west',false);
       await page.screenshot({path:resolve(dir,'original-crater-after-continuous-walk.png')});
      }
      await save();if(downOnly)return;
      if(mine){
        await visitFirstMine(page,walkTo,dir,route.floor,face,deepAims);
      }
      for(const p of points.slice(0,-1).reverse())await walkTo(p.east,p.north,.14,true);
      evidence.rimReturn=await read();expect(evidence.rimReturn.pose.height).toBeGreaterThan(10.5);
    }
    for(const [e,n] of path.slice(0,-1).reverse())await walkTo(e,n,.16);
    await walkTo(-9,seamNorth,.12);
  }
  await walkTo(-.6,seamNorth,.12);await cross('town',Math.PI/2);
  await walkTo(8,seamNorth);evidence.returned=await read();
  expect(evidence.returned.revision).toBe(mine?(deep?6:4):2);expect(evidence.returned.id).toBe(evidence.start.id);
  if(mine)expect(transfers).toEqual([
    {domain:'west',revision:1},{domain:'underground/mine',revision:2},
    ...(deep?[{domain:'underground/mine-2',revision:3},{domain:'underground/mine',revision:4}]:[]),
    {domain:'west',revision:deep?5:3},{domain:'town',revision:deep?6:4},
  ]);
  if(!jumpSeam)expect(evidence.returned.blocked).toBe(evidence.start.blocked);
  else expect(evidence.seamControls.length).toBe(2);
  expect(evidence.errors).toEqual([]);expect(evidence.http).toEqual([]);
 }finally{evidence.final=await read().catch(()=>null);evidence.firstMine=await readFile(resolve(dir,'first-mine.json'),'utf8').then(x=>JSON.parse(x)).catch(()=>undefined);if(trace)evidence.timeline=await page.evaluate(()=>(window as any).__craterTimeline?.finish()).catch(()=>evidence.westFirstTurnTimeline??null);await writeFile(resolve(dir,'d-west-crater-walk.json'),JSON.stringify(evidence,null,2));console.log('D_WEST_REAL '+JSON.stringify({start:evidence.start?.pose,before:evidence.before?.pose,entered:evidence.entered?.pose,west:evidence.west?.pose,returned:evidence.returned?.pose,final:evidence.final?.pose,domain:evidence.final?.domain,blocked:evidence.final?.blocked,log:evidence.final?.log,http:evidence.http,errors:evidence.errors}));}
});
