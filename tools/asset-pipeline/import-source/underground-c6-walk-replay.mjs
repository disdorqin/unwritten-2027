/** C-only offline replay of exact AB LocalWalkSim, no alternate physics. */
import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';import {execFileSync} from 'node:child_process';import {pathToFileURL} from 'node:url';import assert from 'node:assert/strict';
const root=process.cwd(),base='assets-source/world-v4/underground/c6-pre',read=p=>JSON.parse(fs.readFileSync(p,'utf8')),r=read(base+'/registry-candidate.json'),probe=read(base+'/support-route-probe.json');
const ref=execFileSync('git',['rev-parse',process.argv[2]??r.referenceAB],{encoding:'utf8'}).trim(),dir=path.resolve('.evidence/c6-walk-pinned',ref),allRoutes=process.argv.includes('--all');
const paths=['src/client/engine/player/walk-sim.ts','src/client/engine/physics/support.ts','src/client/engine/physics/collision-sidecar.ts','src/shared/world-v4/coordinates.ts','tools/voxel-tavern/town-blockout/engine-perf/physics/collision-index.ts'];
const sources=paths.map(p=>{const b=execFileSync('git',['show',ref+':'+p]),f=path.join(dir,p);fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,b);return {path:p,sha256:crypto.createHash('sha256').update(b).digest('hex')}});
fs.writeFileSync(path.join(dir,'package.json'),'{"type":"module"}');
const {LocalWalkSim,WALK_METRES_PER_SECOND,STEP_HEIGHT,BODY_RADIUS}=await import(pathToFileURL(path.join(dir,paths[0])).href);
const {SupportIndex}=await import(pathToFileURL(path.join(dir,paths[1])).href);
const {parseCollisionSidecar,toSupportColliders}=await import(pathToFileURL(path.join(dir,paths[2])).href);
const models=new Map(),byId=new Map();
for(const d of r.domainPartitions){const ix=new SupportIndex(),rows=[];for(const c of r.registryPayload.chunks.filter(c=>c.domainId===d.domainId)){const assets=new Map(c.assets.map(a=>[a.assetId,a]));for(const i of c.instances){const a=assets.get(i.assetId),raw=read('public'+a.collision.uri),v=toSupportColliders(parseCollisionSidecar(raw,a.assetId),i.instanceId,i.transform);for(const x of [...v.floors,...v.blockers]){ix.insert(x);rows.push(x);byId.set(x.id,{...x,instanceId:i.instanceId,assetId:a.assetId,chunkId:c.chunkId,sidecar:a.collision.uri,transform:i.transform})}}}models.set(d.domainId,{ix,rows})}
const pose=p=>({east:p[0],north:p[1],height:p[2]}),dist=(a,b)=>Math.hypot(a.east-b[0],a.north-b[1]),dt=1/60;
const blank={forward:0,right:0,lookDx:0,lookDy:0,jumpPressed:false,sprintHeld:false};
function replay(ix,points){const sim=new LocalWalkSim(pose(points[0]),ix);let frames=0,nonflat=0,steps=[],maxHeightError=0;
 for(let k=1;k<points.length;k++){const target=points[k],from=points[k-1];if(Math.abs(from[2]-target[2])>1e-5)nonflat++;
  let stuck=0,limit=Math.ceil(dist(sim.pose,target)/(WALK_METRES_PER_SECOND*dt))+75;
  for(let j=0;j<limit;j++){const old=sim.pose,d=dist(old,target);if(d<.005)break;const rate=Math.min(1,d/(WALK_METRES_PER_SECOND*dt));sim.update(dt,{...blank,right:(target[0]-old.east)/d*rate,forward:(target[1]-old.north)/d*rate});frames++;stuck=dist(sim.pose,[old.east,old.north])<1e-7?stuck+1:0;if(stuck>=12)break}
  const error=dist(sim.pose,target),h=Math.abs(sim.pose.height-target[2]);maxHeightError=Math.max(maxHeightError,h);steps.push({segment:k,goal:target,pose:sim.pose,horizontalError:error,heightError:h,blockedFrames:sim.blockedCount});
  if(error>.005||h>STEP_HEIGHT+.001)return {pass:false,frames,nonflatReached:nonflat,firstFailure:steps.at(-1),maxHeightError};
 }
 for(let i=0;i<20;i++){sim.update(dt,blank);frames++}
 return {pass:dist(sim.pose,points.at(-1))<.005&&Math.abs(sim.pose.height-points.at(-1)[2])<.05&&sim.pose.grounded,frames,nonflatReached:nonflat,final:sim.pose,blockedFrames:sim.blockedCount,maxHeightError};
}
const routes=[],contacts=probe.contacts;
assert.equal(contacts.length,310);
const grouped=new Map();
for(const p of contacts){assert.equal(p.blockers.length,1);const b=p.blockers[0],c=byId.get(b.id);assert.ok(c.walkable&&!b.dynamic);const rootCause=b.id.includes('.porch.')?'35mm-porch':b.id.includes('.stair')?'166.67mm-tread':'unclassified';const k=rootCause+'|'+b.id+'|'+p.chunkId+'|'+p.routeId;
 const g=grouped.get(k)??{rootCause,colliderId:b.id,chunkId:p.chunkId,routeId:p.routeId,domainId:p.domainId,points:[],heightDelta:b.topH-p.standH};g.points.push(p);grouped.set(k,g)}
const routeKeys=new Set(contacts.map(c=>c.chunkId+'|'+c.routeId));
for(const g of r.regions)for(const c of g.rooms)for(const q of c.routes){if(q.id==='inside-inspection-only')continue;
 const key=c.chunkId+'|'+q.id,nonflat=q.worldPoints.slice(1).filter((p,i)=>Math.abs(p[2]-q.worldPoints[i][2])>1e-5).length;
 if(!allRoutes&&!routeKeys.has(key)&&!nonflat&&c.pack!=='river-transfer')continue;
 const result=replay(models.get(c.domainId).ix,q.worldPoints);
 routes.push({chunkId:c.chunkId,pack:c.pack,routeId:q.id,domainId:c.domainId,nonflatSegments:nonflat,points:q.worldPoints,...result})
}
const fixtures=[];
for(const rootCause of ['35mm-porch','166.67mm-tread']){
 const g=[...grouped.values()].find(x=>x.rootCause===rootCause),room=r.regions.flatMap(g=>g.rooms).find(x=>x.chunkId===g.chunkId),q=room.routes.find(x=>x.id===g.routeId),p=g.points[0],model=models.get(g.domainId);
 const c=byId.get(g.colliderId),floor=byId.get(p.hit.colliderId);assert.ok(floor&&c);
 const actual= model.ix.bodyBlocked({east:p.point[0],north:p.point[1],standH:p.standH,radius:BODY_RADIUS,bodyHeight:1.8});
 // Exact original pair, no synthetic floor. Compare static contact to actual controller.
 const pair=new SupportIndex();pair.insert(c);pair.insert(floor);const from=q.worldPoints[p.segment-1],to=q.worldPoints[p.segment];
 fixtures.push({id:rootCause,domainId:g.domainId,sourceContact:p,colliders:[floor,c],pairStaticBlocked:pair.bodyBlocked({east:p.point[0],north:p.point[1],standH:p.standH,radius:BODY_RADIUS,bodyHeight:1.8}),fullStaticBlocked:actual,routeSegment:[from,to],pairReplay:replay(pair,[from,to,from]),fullReplay:routes.find(x=>x.chunkId===g.chunkId&&x.routeId===g.routeId)})
}
const negative=[];
for(const [label,needle] of [['closed-ship-gate','locked-ship-gate'],['closed-vault-core','core-gate']]){
 const d=r.dynamic.find(x=>x.assetId.endsWith('.'+needle)),model=models.get('underground/palace'),c=model.rows.find(x=>x.id.startsWith(d.instanceId+':'));assert.ok(c);
 const poly=c.polygon;const p=poly.reduce((s,q)=>[s[0]+q[0]/4,s[1]+q[1]/4],[0,0]);const dirs=[poly[1].map((x,i)=>x-poly[0][i]),poly[3].map((x,i)=>x-poly[0][i])].sort((a,b)=>Math.hypot(...a)-Math.hypot(...b));const v=dirs[0].map(x=>x/Math.hypot(...dirs[0]));const h=c.bottomH;
 const start=[p[0]-v[0]*1.2,p[1]-v[1]*1.2,h],end=[p[0]+v[0]*1.2,p[1]+v[1]*1.2,h];
 const res=replay(model.ix,[start,end]);negative.push({id:label,collider:byId.get(c.id),start,end,bodyAtCentre:model.ix.bodyBlocked({east:p[0],north:p[1],standH:h,radius:BODY_RADIUS,bodyHeight:1.8}),startSupport:model.ix.query({east:start[0],north:start[1],heightH:h+.05,maxDrop:.1}),endSupport:model.ix.query({east:end[0],north:end[1],heightH:h+.05,maxDrop:.1}),replay:res});assert.equal(res.pass,false)
}
// Actual stacked residence floors: low query must not select 3m upper
// deck; selected lower support must not exempt a distinct upper ceiling.
const city=models.get('underground/warrior-city'),upper=[...byId.values()].find(c=>c.assetId.includes('r5-warrior-residence.shell.upper')&&c.walkable),lower=[...byId.values()].find(c=>c.chunkId===upper.chunkId&&c.assetId.includes('r5-warrior-residence.shell.lower')&&c.walkable);
assert.ok(upper&&lower);const u=upper.polygon.reduce((s,p)=>[s[0]+p[0]/4,s[1]+p[1]/4],[0,0]),stack=new SupportIndex();stack.insert(lower);stack.insert(upper);
const low=stack.query({east:u[0],north:u[1],heightH:lower.topH+STEP_HEIGHT,maxDrop:STEP_HEIGHT+.46});assert.equal(low?.colliderId,lower.id);
const ceiling=stack.bodyBlocked({east:u[0],north:u[1],standH:upper.bottomH-1.2,radius:BODY_RADIUS,bodyHeight:1.8,supportHeight:lower.topH});assert.equal(ceiling,true);
const highNegative={lower,upper,point:u,stepHeight:STEP_HEIGHT,actualGap:upper.topH-lower.topH,lowSupport:low,ceilingRejected:ceiling};
const wall=city.rows.find(c=>!c.walkable&&c.id.includes('.shell.outer.')&&c.topH-c.bottomH>2);
assert.ok(wall);const wp=wall.polygon.reduce((s,p)=>[s[0]+p[0]/4,s[1]+p[1]/4],[0,0]),wallBlocked=city.ix.bodyBlocked({east:wp[0],north:wp[1],standH:wall.bottomH,radius:BODY_RADIUS,bodyHeight:1.8,supportHeight:wall.bottomH});assert.equal(wallBlocked,true);
const counts={};for(const g of grouped.values())counts[g.rootCause]=(counts[g.rootCause]??0)+g.points.length;
const report={candidateOnly:true,mountAllowed:false,referenceAB:ref,sources,constants:{dt,STEP_HEIGHT,BODY_RADIUS},counts,clusters:[...grouped.values()],fixtures,negative,highNegative,wallNegative:{collider:byId.get(wall.id),point:wp,blocked:wallBlocked},routes,summary:{routes:routes.length,passed:routes.filter(x=>x.pass).length,nonflatSegments:routes.reduce((n,x)=>n+x.nonflatSegments,0),nonflatReached:routes.reduce((n,x)=>n+x.nonflatReached,0),frames:routes.reduce((n,x)=>n+x.frames,0)},scope:'offline LocalWalkSim exact version; no input host, no authority, no donor support; failed route not force-completed'};
fs.writeFileSync(base+(allRoutes?'/walk-replay-'+ref.slice(0,9)+'-all.json':ref===r.referenceAB?'/walk-replay.json':'/walk-replay-'+ref.slice(0,9)+'.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({counts,summary:report.summary,failures:routes.filter(x=>!x.pass).map(x=>[x.pack,x.routeId,x.firstFailure?.segment,x.firstFailure?.horizontalError]),fixtures:fixtures.map(x=>[x.id,x.pairReplay.pass,x.fullReplay?.pass]),negative:negative.map(x=>[x.id,x.replay.pass,!!x.startSupport,!!x.endSupport])}));
