/** Targeted two-house D donor adoption fixture. Exact AB S + actual new D
 * leaf collision, unchanged fixed-donor shell, C annex. No live activation. */
import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';import {pathToFileURL} from 'node:url';
const live=process.argv.includes('--current-v2');
const base='assets-source/world-v4/underground/c6-pre/',read=p=>JSON.parse(fs.readFileSync(p,'utf8')),sha=b=>crypto.createHash('sha256').update(b).digest('hex'),ref='1bfc9764cef2a6a4c180a1b2202d2cd39c8f7132',pin=path.resolve('.evidence/c6-shared-pinned',ref),r=read(base+'registry-candidate.json'),route=read(base+'c06-donor-offset-route.json'),D=live?'76798e63c64b17f2f971f188543473f507b629c1':route.sourceD;
const blob=(ref,p)=>execFileSync('git',['show',ref+':'+p],{maxBuffer:20*1024*1024}),Dpath='assets-source/world-v4/review-d6-pre/'+(live?'d02-fixed-donor-closure-v2.json':'df2-fixed-donor-doors.json'),d=JSON.parse(blob(D,Dpath));assert.equal(d.sourceCommit,r.donor.sourceCommit);assert.equal(d.mountAllowed,false);
const paths=['src/client/engine/player/walk-sim.ts','src/client/engine/physics/support.ts','src/client/engine/physics/collision-sidecar.ts','src/shared/world-v4/coordinates.ts',(live?'src/shared/world-v4/collision-index.ts':'tools/voxel-tavern/town-blockout/engine-perf/physics/collision-index.ts')];
const sources=paths.map(p=>{const b=live?fs.readFileSync(p):blob(ref,p);if(!live)assert(b.equals(fs.readFileSync(path.join(pin,p))));return {path:p,sha256:sha(b)}});
const imp=i=>import(pathToFileURL(live?path.resolve(paths[i]):path.join(pin,paths[i])).href),{LocalWalkSim,WALK_METRES_PER_SECOND,STEP_HEIGHT}=await imp(0),{SupportIndex}=await imp(1),{parseCollisionSidecar,toSupportColliders}=await imp(2);
const domainId='underground/warrior-city',ix=new SupportIndex(),doors=[];
const yaw=q=>2*Math.atan2(q[2],q[3]),qz=t=>[0,0,Math.sin(t/2),Math.cos(t/2)],rot=(p,t)=>[Math.cos(t)*p[0]-Math.sin(t)*p[1],Math.sin(t)*p[0]+Math.cos(t)*p[1],p[2]];
const place=(t,p)=>rot(p,yaw(t.rotation)).map((x,i)=>x+t.position[i]),compose=(a,b)=>({position:place(a,b.position),rotation:qz(yaw(a.rotation)+yaw(b.rotation)),scale:b.scale});
function add(raw,id,t){const s=toSupportColliders(parseCollisionSidecar(raw,raw.assetId),id,t,{domainId});for(const b of [...s.floors,...s.blockers])ix.insert(b);return [...s.floors,...s.blockers].map(b=>b.id);}
const annex=r.registryPayload.chunks.find(c=>c.chunkId==='uw.c.connected.annex'),defs=new Map(annex.assets.map(a=>[a.assetId,a]));
for(const i of annex.instances)add(read('public'+defs.get(i.assetId).collision.uri),i.instanceId,i.transform);
for(const home of r.donor.homes){
 const raw=read('public'+home.sidecar),outer=home.outerTransformOnly;add(raw,home.id+'-fixed',outer);
 // Real source component render bounds for furniture: conservative blocker,
 // not support, do not add any fabricated wall/floor.
 for(const c of home.components.filter(c=>/-prop\d+$/.test(c.instanceId)||(live&&/-window\d+$/.test(c.instanceId)))){
  const [min,max]=c.actualRenderBounds,id='c06.furniture.'+c.instanceId;
  add({schemaVersion:2,assetId:id,source:'pinned C actual placed furniture mesh bounds',frame:{space:'instance-local',axes:'THREE'},floors:[],colliders:[{min,max}]},c.instanceId,outer);
 }
 for(const x of d.doors.filter(x=>x.id.startsWith('c-annex-'+home.id+'-'))){
  const leaf=live?x.leafVisual:x.V,jamb=live?x.fixedJambVisual:x.fixedJamb.V;
  for(const v of [leaf,jamb]){const b=blob(D,'public'+v.uri);assert.equal(sha(b),v.sha256);assert.equal(b.length,v.bytes);}
  const raw=live?x.leafCollision:{schemaVersion:2,assetId:x.assetId,source:'D pinned DF2 real leaf local ENH bounds',frame:{space:'instance-local',axes:'ENH'},floors:[],colliders:[{min:x.S.min,max:x.S.max}]};
  if(live)add(x.fixedJambCollision,x.id+'/jamb',compose(outer,x.fixedJambTransform));
  const closed=compose(outer,x.closedTransform),opened={...closed,rotation:qz(yaw(closed.rotation)+x.openDeltaRadians)};
  const ids=add(raw,x.id,closed);doors.push({id:x.id,home:home.id,oldAsset:x.replaces,leaf,jamb,raw,closed,opened,ids,enabled:false});
 }
}
const blank={forward:0,right:0,lookDx:0,lookDy:0,jumpPressed:false,sprintHeld:false},dt=1/60,dist=(p,b)=>Math.hypot(p.east-b[0],p.north-b[1]);
function walk(points){const [e,n,h]=points[0],sim=new LocalWalkSim({east:e,north:n,height:h},ix);sim.setDomainId(domainId);let frames=0,nonflat=0,maxHError=0;
 for(let k=1;k<points.length;k++){const target=points[k],from=points[k-1];if(Math.abs(from[2]-target[2])>1e-5)nonflat++;
  let stuck=0,limit=Math.ceil(dist(sim.pose,target)/(WALK_METRES_PER_SECOND*dt))+100;
  for(let j=0;j<limit;j++){const old=sim.pose,dd=dist(old,target);if(dd<.005)break;const rate=Math.min(1,dd/(WALK_METRES_PER_SECOND*dt));sim.update(dt,{...blank,right:(target[0]-old.east)/dd*rate,forward:(target[1]-old.north)/dd*rate});frames++;stuck=dist(sim.pose,[old.east,old.north])<1e-7?stuck+1:0;if(stuck>=12)break;}
  const he=Math.abs(sim.pose.height-target[2]);maxHError=Math.max(maxHError,he);
  if(dist(sim.pose,target)>.005||he>STEP_HEIGHT+.001){
   const p=sim.pose,dd=dist(p,target),east=p.east+(target[0]-p.east)*Math.min(1,.125/dd),north=p.north+(target[1]-p.north)*Math.min(1,.125/dd);
   const hit=ix.query({east,north,heightH:p.height+STEP_HEIGHT,maxDrop:STEP_HEIGHT+.46,domainId}),probes=[[0,0],[-.27,0],[.27,0],[0,-.27],[0,.27]].map(([e,n])=>({east:east+e,north:north+n,hit:ix.query({east:east+e,north:north+n,heightH:p.height+STEP_HEIGHT,maxDrop:STEP_HEIGHT+.46,domainId})})),landing=Math.max(...probes.map(q=>q.hit?.topH??-Infinity));
   return {pass:false,frames,nonflat,maxHError,segment:k,goal:target,final:p,diagnostic:{next:[east,north],support:hit,probes,landing:Number.isFinite(landing)?landing:null,blockers:ix.bodyBlockingColliders({east,north,radius:.27,standH:Number.isFinite(landing)?landing:p.height,supportHeight:Number.isFinite(landing)?landing:undefined,bodyHeight:1.8,domainId}).map(b=>({id:b.id,bottomH:b.bottomH,topH:b.topH,polygon:b.polygon}))}};
  }
 }for(let i=0;i<20;i++){sim.update(dt,blank);frames++;}
 return {pass:dist(sim.pose,points.at(-1))<.005&&Math.abs(sim.pose.height-points.at(-1)[2])<.05&&sim.pose.grounded,frames,nonflat,maxHError,final:sim.pose};
}
function setDoor(x,open){for(const id of x.ids)assert(ix.remove(id));x.ids=add(x.raw,x.id,open?x.opened:x.closed);}
// Replan only the two flat legs through true AB circle/box support, preserving
// the actual stair offset and all original blockers. Candidate waypoints are
// not allowed to cross a solid edge. No movement is assigned to this planner.
function flatLeg(home,start,end,height){
 const data=read('assets-source/world-v4/underground/r4/donor-adapter/'+home.id+'.json'),outline=data.floorPolygons[height===0?0:1].outline,outer=home.outerTransformOnly;
 const minE=Math.min(...outline.map(p=>p[0])),maxE=Math.max(...outline.map(p=>p[0])),minN=Math.min(...outline.map(p=>p[1])),maxN=Math.max(...outline.map(p=>p[1])),step=.10;
 const nx=Math.ceil((maxE-minE)/step)+1,ny=Math.ceil((maxN-minN)/step)+1,points=new Map(),valid=new Map();
 const pOf=(i,j)=>[minE+i*step,minN+j*step,height],key=(i,j)=>i*ny+j;
 function clear(p){const w=place(outer,p),hit=ix.query({east:w[0],north:w[1],heightH:w[2]+.03,maxDrop:.06,domainId});return !!hit&&!ix.bodyBlocked({east:w[0],north:w[1],radius:.27,standH:hit.topH,supportHeight:hit.topH,bodyHeight:1.8,domainId});}
 function edge(p,q){const len=Math.hypot(q[0]-p[0],q[1]-p[1]),n=Math.max(1,Math.ceil(len/.035));for(let i=0;i<=n;i++)if(!clear(p.map((v,j)=>v+(q[j]-v)*i/n)))return false;return true;}
 function node(i,j){if(i<0||i>=nx||j<0||j>=ny)return null;const k=key(i,j);if(!valid.has(k)){const p=pOf(i,j);valid.set(k,clear(p));points.set(k,p);}return valid.get(k)?k:null;}
 const starts=[],ends=new Set();for(const [p,list] of [[start,starts],[end,ends]]){const e=Math.round((p[0]-minE)/step),n=Math.round((p[1]-minN)/step);for(let i=e-4;i<=e+4;i++)for(let j=n-4;j<=n+4;j++){const k=node(i,j);if(k===null)continue;const v=points.get(k);if(Math.hypot(v[0]-p[0],v[1]-p[1])>.4||!edge(p,v))continue;if(Array.isArray(list))list.push(k);else list.add(k);}}
 if(!starts.length||!ends.size)return {pass:false,reason:'flat endpoint disconnected',start,end,starts:starts.length,ends:ends.size};
 const queue=[...starts],prev=new Map(starts.map(k=>[k,null]));let goal=null;
 for(let at=0;at<queue.length;at++){const k=queue[at];if(ends.has(k)){goal=k;break;}const i=Math.floor(k/ny),j=k%ny;for(const [a,b] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]]){const n=node(i+a,j+b);if(n===null||prev.has(n)||!edge(points.get(k),points.get(n)))continue;prev.set(n,k);queue.push(n);}}
 if(goal===null)return {pass:false,reason:'AB flat graph disconnected',visited:queue.length};
 const p=[];for(let k=goal;k!==null;k=prev.get(k))p.push(points.get(k));const raw=[start,...p.reverse(),end],compact=[start];for(let i=0;i<raw.length-1;){let j=raw.length-1;while(j>i+1&&!edge(raw[i],raw[j]))j--;compact.push(raw[j]);i=j;}
 return {pass:true,points:compact,visited:queue.length,gridStep:step,radius:.27};
}
const rows=[];
for(const h of r.donor.homes){
 const q=route.rows.find(x=>x.house===h.id);assert(q.passRoute);const local=q.route,points=local.map(p=>place(h.outerTransformOnly,p)),homeDoors=doors.filter(d=>d.home===h.id);
 const closedIn=walk(points.slice(0,2)),closedOut=walk(points.slice(0,2).reverse());
 for(const d of homeDoors)setDoor(d,true);
 const openIn=walk(points.slice(0,2)),openOut=walk(points.slice(0,2).reverse()),oldFull=walk([...points,...points.slice(0,-1).reverse()]);
 const first=local.findIndex(p=>p[2]>0),last=local.findIndex(p=>p[2]===3),bot=local[first-1],top=local[last+1];
 const lower=flatLeg(h,local[1],bot,0),upper=flatLeg(h,top,local.at(-1),3);
 const replacement=lower.pass&&upper.pass?[local[0],...lower.points,...local.slice(first,last+1),...upper.points]:null;
 const routePoints=replacement?.map(p=>place(h.outerTransformOnly,p));
 const full=routePoints?walk([...routePoints,...routePoints.slice(0,-1).reverse()]):oldFull;
 for(const d of homeDoors)setDoor(d,false);
 rows.push({house:h.id,closedIn,closedOut,openIn,openOut,oldFull,lower,upper,replacementRoute:replacement,full,pass:!closedIn.pass&&!closedOut.pass&&openIn.pass&&openOut.pass&&full.pass});
}
console.log(JSON.stringify({candidateOnly:true,mountAllowed:false,referenceAB:live?'current-worktree':ref,sources,sourceD:D,doorManifest:{path:Dpath,sha256:sha(blob(D,Dpath))},routeSha256:sha(fs.readFileSync(base+'c06-donor-offset-route.json')),rows,doors:doors.map(({ids,...d})=>d),scope:'actual AB controller consumes original static C donor sidecars, actual D six revised leaf bounds and unchanged real component furniture bounds; exact real mesh proof separate. No permission, no source replacement in production.'}));
