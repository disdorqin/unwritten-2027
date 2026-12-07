/** Detached original C2 geometry. Finds real closed-state paths between
 * old registered feet, activity approaches and retained R4 old-side sockets.
 * No actual host, inventory, authority, old wall cut or teleport. */
import fs from 'node:fs';import crypto from 'node:crypto';import {execFileSync} from 'node:child_process';import assert from 'node:assert/strict';import {Raycaster,Vector3} from 'three';
import {createSecondMineScene} from '../../voxel-tavern/town-blockout/underground-second-mine.ts';
import {createTownC2R30DeepBridge} from '../../voxel-tavern/town-blockout/town-c2-r30-deep-bridge.ts';
import {r30DeepFrames,r30LayerWorld,r30DeepLocalFeet} from '../../voxel-tavern/town-blockout/town-c-r30-deep-layer-contract.ts';
import {secondMineAnchors,secondMineRiver} from '../../../src/shared/underground-second-mine-layout.ts';
import {c2PumpHouseFixtureSceneSite} from '../../voxel-tavern/town-blockout/town-c2-r30-pump-house-adapter.ts';
import {pumpHouseActionRoles,pumpHouseActionFootAt,pumpHouseAimAt} from '../../voxel-tavern/town-blockout/underground-pump-house-scene.ts';
import {guardianBody,guardianTargets,type GuardianView} from '../../../src/shared/vault-guardian-protocol.ts';
const root='assets-source/world-v4/underground/',read=(p:string)=>JSON.parse(fs.readFileSync(p,'utf8')),sha=(b:Buffer)=>crypto.createHash('sha256').update(b).digest('hex'),ref='053d5b81f6c99351cfb000e0696b443a1f879343';
const paths=['tools/voxel-tavern/town-blockout/underground-second-mine.ts','tools/voxel-tavern/town-blockout/town-c2-r30-deep-bridge.ts','tools/voxel-tavern/town-blockout/town-c-r30-deep-layer-contract.ts','tools/voxel-tavern/town-blockout/town-c2-r30-pump-house-adapter.ts','tools/voxel-tavern/town-blockout/underground-pump-house-scene.ts','tools/voxel-tavern/town-blockout/town-c2-r30-palace-shell.ts','tools/voxel-tavern/town-blockout/town-r30-vault-guardian-art.ts','src/shared/underground-second-mine-layout.ts','src/shared/vault-guardian-protocol.ts'];
const sources=paths.map(p=>{const b=execFileSync('git',['show',ref+':'+p]);assert.equal(b.toString().replace(/\r\n/g,'\n'),fs.readFileSync(p,'utf8').replace(/\r\n/g,'\n'),p);return {path:p,sha256:sha(b)}});
type P=[number,number];type Scene={group:any,passageLocal:(e:number,n:number,r?:number,h?:number)=>{floor:number,clearance:number}|undefined};
const site=c2PumpHouseFixtureSceneSite,dist=(a:any,b:any)=>Math.hypot(a.east-b.east,a.north-b.north,a.height-b.height),asP=(x:any):P=>[x.east,x.north];
let level:'low'|'mid'|'high'='mid';
const mine=createSecondMineScene({pumpHouse:{readAcceptedWater:()=>({nightOrdinal:0,phase:'level',baseLevel:level,pumpOffset:0,level}),host:{site,supportsSite:s=>s.domainId===site.domainId&&dist(s,site)<1e-6&&s.yaw===site.yaw,supportsActionFoot:(r,p)=>dist(p,pumpHouseActionFootAt(site,r))<1e-6,canSee:()=>false,dispatch:()=>{throw Error('no action permitted')}}}});
const view:GuardianView={pose:'kneeling',stage:1,stageHealth:30,stageRemaining:30,handCue:false,coreWindow:'neither',vaultDoorOpen:false,coreChamberDoorOpen:false};
const bridge=createTownC2R30DeepBridge({secondMine:mine,readVaultOpen:()=>false,readGuardian:()=>view}),city=bridge.mountLayer('minus165',r30DeepFrames.minus165)!,palace=bridge.mountLayer('minus190',r30DeepFrames.minus190)!;assert(city&&palace);
const scenes={minus140:mine,minus165:city,minus190:palace},bounds={minus140:[-120,125,0,198],minus165:[0,180,-32,32],minus190:[-24,24,0,126]},ray=new Raycaster();
type Layer=keyof typeof scenes;
function query(s:Scene,p:P){const q=s.passageLocal(...p,.27,1.8);return q&&q.clearance>=1.8?q:null;}
function edge(s:Scene,a:P,b:P){const len=Math.hypot(b[0]-a[0],b[1]-a[1]),k=Math.max(1,Math.ceil(len/.125));let prev=query(s,a);if(!prev)return false;for(let i=1;i<=k;i++){const q=query(s,[a[0]+(b[0]-a[0])*i/k,a[1]+(b[1]-a[1])*i/k]);if(!q||Math.abs(q.floor-prev.floor)>.221)return false;prev=q;}return true;}
function find(layer:Layer,start:P,goal:P,step=.5){
 const s=scenes[layer],[minE,maxE,minN,maxN]=bounds[layer],key=(x:P)=>x.join(','),xy=(x:string)=>x.split(',').map(Number) as P,cache=new Map<string,boolean>();
 const valid=(p:P)=>{const k=key(p);if(!cache.has(k))cache.set(k,!!query(s,p));return cache.get(k);};
 if(!valid(start)||!valid(goal))return {pass:false,reason:'endpoint unsupported',start,goal,startSupported:valid(start),goalSupported:valid(goal)};
 const neighbours=(p:P)=>{const out:P[]=[];let e=Math.round(p[0]/step),n=Math.round(p[1]/step);for(let i=e-2;i<=e+2;i++)for(let j=n-2;j<=n+2;j++){const v:P=[i*step,j*step];if(Math.hypot(v[0]-p[0],v[1]-p[1])<=1&&valid(v)&&edge(s,p,v))out.push(v);}return out;};
 const starts=neighbours(start),ends=new Set(neighbours(goal).map(key)),queue=starts.map(key),prev=new Map<string,string|null>(queue.map(k=>[k,null]));let target:string|undefined;
 for(let i=0;i<queue.length;i++){const k=queue[i],a=xy(k);if(ends.has(k)){target=k;break;}for(const [de,dn] of [[step,0],[-step,0],[0,step],[0,-step]]){const b:P=[a[0]+de,a[1]+dn],n=key(b);if(b[0]<minE||b[0]>maxE||b[1]<minN||b[1]>maxN||prev.has(n)||!valid(b)||!edge(s,a,b))continue;prev.set(n,k);queue.push(n);}}
 if(!target)return {pass:false,reason:'closed geometry no route at '+step+'m grid',start,goal,visited:queue.length};
 const raw:P[]=[];for(let k:string|null=target;k!==null;k=prev.get(k)!)raw.push(xy(k));raw.reverse();raw.unshift(start);raw.push(goal);
 const pts=raw.filter((p,i)=>i===0||Math.hypot(p[0]-raw[i-1][0],p[1]-raw[i-1][1])>1e-7).filter((p,i,a)=>i===0||i===a.length-1||Math.abs((p[0]-a[i-1][0])*(a[i+1][1]-p[1])-(p[1]-a[i-1][1])*(a[i+1][0]-p[0]))>1e-7||((p[0]-a[i-1][0])*(a[i+1][0]-p[0])+(p[1]-a[i-1][1])*(a[i+1][1]-p[1]))<0);
 let sampleCount=0,rayCount=0,misses:any[]=[],maxFloorError=0,minClear=Infinity,metres=0,maxStep=0;
 const meshList:any[]=[];s.group.updateMatrixWorld(true);s.group.traverseVisible((o:any)=>{if(o.isMesh&&o!==mine.water&&!o.name.includes('water'))meshList.push(o);});
 for(const reverse of [false,true]){const route=reverse?[...pts].reverse():pts;let prior:number|undefined;
  for(let i=1;i<route.length;i++){const a=route[i-1],b=route[i],len=Math.hypot(b[0]-a[0],b[1]-a[1]),n=Math.max(1,Math.ceil(len/.125));if(!reverse)metres+=len;
   for(let j=0;j<=n;j++){const p:P=[a[0]+(b[0]-a[0])*j/n,a[1]+(b[1]-a[1])*j/n],q=query(s,p);assert(q,JSON.stringify({layer,p}));sampleCount++;minClear=Math.min(minClear,q.clearance);if(prior!==undefined)maxStep=Math.max(maxStep,Math.abs(q.floor-prior));prior=q.floor;
    if(!reverse&&(j===0||j===n||j%16===0)){ray.set(new Vector3(p[0],q.floor+.12,-p[1]),new Vector3(0,-1,0));ray.far=.28;const hit=ray.intersectObjects(meshList,false)[0];rayCount++;if(!hit)misses.push({p,floor:q.floor});else maxFloorError=Math.max(maxFloorError,Math.abs(hit.point.y-q.floor));}
   }
  }
 }
 assert(maxStep<=.221);return {pass:true,start,goal,visited:queue.length,points:pts.map(p=>{const q=query(s,p)!;return {local:[...p,q.floor],world:r30LayerWorld(r30DeepFrames[layer],{east:p[0],north:p[1],height:q.floor})}}),metres,sampleCount,rayCount,rayMissCount:misses.length,misses:misses.slice(0,12),maxFloorError,maxStep,minClear:Number.isFinite(minClear)?minClear:null,meshSupportPass:misses.length===0};
}
const adapters=Object.fromEntries(['river','city','palace'].map(n=>{const p=root+'r4/legacy-bridge/'+n+'/adapter.json';return [n,{data:read(p),sha256:sha(fs.readFileSync(p))}];}));
const mouth=(k:string)=>adapters[k].data.returnRoute.points[0].slice(0,2) as P;
const rows:any[]=[],run=(id:string,layer:Layer,start:P,goal:P)=>{const q=find(layer,start,goal);rows.push({id,layer,water:layer==='minus140'?level:null,...q});};
try{
 if(process.argv.includes('--city-alternative')){
   const step=.5,goal=asP(r30DeepLocalFeet.minus165.exit),gridKey=(p:P)=>p.join(','),queue:P[]=[goal],seen=new Set([gridKey(goal)]),cached=new Map<string,boolean>(),ok=(p:P)=>{const k=gridKey(p);if(!cached.has(k))cached.set(k,!!query(city,p));return cached.get(k)!};
   assert(ok(goal));for(let i=0;i<queue.length;i++){const a=queue[i];for(const [de,dn] of [[step,0],[-step,0],[0,step],[0,-step]]){const p:P=[a[0]+de,a[1]+dn],k=gridKey(p);if(p[0]<.5||p[0]>179.5||Math.abs(p[1])>29.5||seen.has(k)||!ok(p)||!edge(city,a,p))continue;seen.add(k);queue.push(p);}}
   const candidates:any[]=[];
   // 3.4m original wall aperture, require the actual centre and both
   // shoulders to be reachable in a dry strip before cutting anything.
   for(let e=3;e<=177;e+=.5){const p:P=[e,29.35];if(!query(city,p))continue;const connected=seen.has(gridKey([e,29]))&&edge(city,[e,29],p);
    const shoulder=[-1.25,-.75,0,.75,1.25].flatMap(de=>[27.5,28,28.5,29,29.35].map(n=>({p:[e+de,n] as P,clear:!!query(city,[e+de,n])})));
    if(connected&&shoulder.every(x=>x.clear))candidates.push({point:[e,30,0],safeFoot:[e,29.35],distanceFromOld:Math.abs(e-160),shoulderPass:shoulder.length});
   }
   candidates.sort((a,b)=>a.distanceFromOld-b.distanceFromOld);
   for(const c of candidates.slice(0,3)){run('alternate-city-mouth-to-ramp-1','minus165',c.safeFoot,asP(r30DeepLocalFeet.minus165.entry));run('alternate-city-mouth-to-ramp-2','minus165',c.safeFoot,asP(r30DeepLocalFeet.minus165.exit));}
   console.log(JSON.stringify({candidateOnly:true,mountAllowed:false,referenceOld:ref,sources,gridStep:step,connectedNodes:seen.size,candidateCount:candidates.length,candidates,rows,scope:'actual old city full geometry; alternative old-side socket survey only, no wall cut, no old anchor relocation, no new assembly placement'}));
 }else if(process.argv.includes('--seam-diagnostics')){
   const scans:any[]=[];
   for(const [layer,center] of [['minus140',mouth('river')],['minus165',mouth('city')]] as [Layer,P][]){
    const s=scenes[layer],samples:any[]=[],step=.125,meshList:any[]=[];s.group.updateMatrixWorld(true);s.group.traverseVisible((o:any)=>{if(o.isMesh&&o!==mine.water&&!o.name.includes('water'))meshList.push(o);});
    const grid=[];const startE=Math.floor(center[0]*4)/4-4,startN=Math.floor(center[1]*4)/4-4;
    for(let j=0;j<=64;j++){let row='';for(let i=0;i<=64;i++){const p:P=[startE+i*step,startN+j*step];row+=query(s,p)?'.':'#';}grid.push(row);}
    for(const off of [-1.5,-1,-.75,-.5,-.35,-.25,-.125,0,.125,.25,.35,.5]){
     const p:P=layer==='minus140'?[center[0]+off,center[1]]:[center[0],center[1]+off],q=s.passageLocal(...p,.27,1.8),point=s.passageLocal(...p,.01,1.8);const rayHits=[];
     for(const [de,dn] of [[1,0],[-1,0],[0,1],[0,-1]]){ray.set(new Vector3(p[0],.9,-p[1]),new Vector3(de,0,-dn));ray.far=.7;const h=ray.intersectObjects(meshList,false)[0];if(h)rayHits.push({de,dn,name:h.object.name,instanceId:h.instanceId??null,distance:h.distance});}
     samples.push({off,p,supported:!!query(s,p),pointSupport:!!point,clearance:q&&Number.isFinite(q.clearance)?q.clearance:null,nearbyMeshRays:rayHits});
    }
    scans.push({layer,center,gridOrigin:[startE,startN],step,grid,samples});
   }
   const riverSocket=mouth('river');
   const alternatives:P[]=[[53.0,140],[53.25,140],[53.5,140],[53.75,140],[54,140]];
   const alt=alternatives.filter(p=>!!query(mine,p)).sort((a,b)=>Math.hypot(a[0]-riverSocket[0],a[1]-riverSocket[1])-Math.hypot(b[0]-riverSocket[0],b[1]-riverSocket[1]))[0];
   if(alt)for(const state of ['mid','high','low'] as const){level=state;mine.setRiverState(state==='mid'?'middle':state);run('old-river-inward-safe-anchor-to-near','minus140',alt,asP(secondMineAnchors.nearPier));run('old-river-inward-safe-anchor-to-far','minus140',alt,asP(secondMineAnchors.farPier));}
   const cityFine=find('minus165',mouth('city'),asP(r30DeepLocalFeet.minus165.exit),.125);
   rows.push({id:'old-city-mouth-fine-grid-to-ramp',layer:'minus165',...cityFine});
   console.log(JSON.stringify({candidateOnly:true,mountAllowed:false,referenceOld:ref,sources,scans,alternativeRiverAnchor:alt??null,rows,scope:'precise old seam diagnosis only. Inward safe anchor is not a revised wall opening. Actual old socket still closed.'}));
 }else{
 // Middle/high water must use the original dry bypass, never the water bed.
 for(const state of ['mid','high','low'] as const){level=state;mine.setRiverState(state==='mid'?'middle':state);
  const near=asP(secondMineAnchors.nearPier),far=asP(secondMineAnchors.farPier);
  run('old-river-mouth-to-near-pier','minus140',mouth('river'),near);run('old-river-mouth-to-far-pier','minus140',mouth('river'),far);
  rows.push({id:'original-water-bed-foot',layer:'minus140',water:state,supported:!!query(mine,[0,137]),expected:state==='low'});
 }
 level='mid';mine.setRiverState('middle');
 const roles=pumpHouseActionRoles.filter(r=>['journal','pump','open-cover','strike-blockage','reset-lever'].includes(r)).map(role=>{const foot=pumpHouseActionFootAt(site,role),aim=pumpHouseAimAt(site,role);return {role,local:foot,world:r30LayerWorld(r30DeepFrames.minus140,foot),aim:r30LayerWorld(r30DeepFrames.minus140,aim),supported:!!query(mine,asP(foot))};});
 run('old-near-pier-to-pump','minus140',asP(secondMineAnchors.nearPier),asP(pumpHouseActionFootAt(site,'pump')));
 run('old-far-pier-to-next-ramp','minus140',asP(secondMineAnchors.farPier),asP(r30DeepLocalFeet.minus140.exit));
 run('old-city-mouth-to-first-ramp','minus165',mouth('city'),asP(r30DeepLocalFeet.minus165.entry));
 run('old-city-mouth-to-second-ramp','minus165',mouth('city'),asP(r30DeepLocalFeet.minus165.exit));
 run('old-palace-mouth-to-stair-entry','minus190',mouth('palace'),asP(r30DeepLocalFeet.minus190.entry));
 run('old-palace-mouth-to-antechamber','minus190',mouth('palace'),asP(r30DeepLocalFeet.minus190.antechamber));
 const sealedGate={local:[0,126.5],passage:!!query(palace,[0,126.5]),navigationSocket:palace.navigationSocket?.()??null};
 const guard={body:r30LayerWorld(r30DeepFrames.minus190,guardianBody),targets:guardianTargets.map(t=>({id:t.id,world:r30LayerWorld(r30DeepFrames.minus190,t)})),pose:view.pose,sourceFootRegion:'original arena only'};
 const anchorDistances=Object.entries(adapters).map(([group,a])=>({group,adapterSha256:a.sha256,oldWorld:a.data.oldWorld,oldInteriorWorld:r30LayerWorld(r30DeepFrames[group==='river'?'minus140':group==='city'?'minus165':'minus190'],{east:a.data.returnRoute.points[0][0],north:a.data.returnRoute.points[0][1],height:a.data.returnRoute.points[0][2]}),candidateBoundary:a.data.newBoundaryWorld,oldWallClosed:true}));
 console.log(JSON.stringify({candidateOnly:true,mountAllowed:false,referenceOld:ref,sources,rows,roles,pumpMountKind:mine.pumpHouse?.stats().mountKind??null,guard,sealedGate,anchorDistances,scope:'original detached source passage, finite 0.125m support/clearance and sparse downward source mesh witnesses; no actual ferry ride, old wall cut, guardian combat or world transfer. Routes only within old geometry. A missing route is retained as HOLD.'}));
 }
}finally{bridge.dispose();mine.dispose();}
