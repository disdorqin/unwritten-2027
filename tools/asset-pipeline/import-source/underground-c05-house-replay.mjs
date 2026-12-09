/** Only 21 changed C building door states, no unchanged city routes.
 * Exact AB LocalWalkSim and public provider; door state is fixture only. */
import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';import {pathToFileURL} from 'node:url';
const root='assets-source/world-v4/underground/c6-pre/',read=p=>JSON.parse(fs.readFileSync(p,'utf8')),hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const r=read(root+'registry-candidate.json'),d=read(root+'c05-doors.json'),upper=read(root+'f1-upper-ring.json'),ref='094699806cd90d698dc66f02861c52f8a56f0cf8',pin=path.resolve('.evidence/c6-shared-pinned',ref);
assert.equal(hash(fs.readFileSync(root+'registry-candidate.json')),d.registrySha256);
const paths=['src/client/engine/player/walk-sim.ts','src/client/engine/physics/support.ts','src/client/engine/physics/collision-sidecar.ts','src/shared/world-v4/coordinates.ts','tools/voxel-tavern/town-blockout/engine-perf/physics/collision-index.ts'];
const sources=paths.map(p=>{const b=execFileSync('git',['show',ref+':'+p]),f=path.join(pin,p);fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,b);return {path:p,sha256:hash(b)}});
const imp=i=>import(pathToFileURL(path.join(pin,paths[i])).href),{LocalWalkSim,WALK_METRES_PER_SECOND,STEP_HEIGHT}=await imp(0),{SupportIndex}=await imp(1),{parseCollisionSidecar,toSupportColliders}=await imp(2);
const domainId='underground/warrior-city',g=r.regions.find(x=>x.group==='city'),ix=new SupportIndex(),state=new Map(d.instances.map(i=>[i.instanceId,i])),doors=new Map();
const add=(c,i,a,t)=>{const q=toSupportColliders(parseCollisionSidecar(read('public'+a.collision.uri),a.assetId),i.instanceId,t,{domainId});for(const row of [...q.floors,...q.blockers])ix.insert({...row,domainId,chunkId:c.chunkId,instanceId:i.instanceId});return [...q.floors,...q.blockers].map(x=>x.id);};
for(const c of r.registryPayload.chunks.filter(c=>c.domainId===domainId)){
 const defs=new Map(c.assets.map(a=>[a.assetId,a]));
 for(const i of c.instances){if(c.chunkId===upper.baseChunk&&i.assetId===upper.omitAsset)continue;const a=defs.get(i.assetId),s=state.get(i.instanceId);if(s){assert(s.closed&&s.open);doors.set(i.instanceId,{c,i,a,ids:add(c,i,a,s.closed)});}else add(c,i,a,i.transform);}
}
const um=read(upper.manifest);for(const i of um.instances)add(um,i,um.assets.find(a=>a.assetId===i.assetId),{position:upper.worldOrigin,rotation:upper.rotation,scale:[1,1,1]});
const blank={forward:0,right:0,lookDx:0,lookDy:0,jumpPressed:false,sprintHeld:false},dt=1/60,dist=(p,b)=>Math.hypot(p.east-b[0],p.north-b[1]);
function walk(points){const [e,n,h]=points[0],sim=new LocalWalkSim({east:e,north:n,height:h},ix);sim.setDomainId(domainId);let frames=0,nonflat=0;
 for(let k=1;k<points.length;k++){const target=points[k],from=points[k-1];if(Math.abs(from[2]-target[2])>1e-5)nonflat++;
  let stuck=0,limit=Math.ceil(dist(sim.pose,target)/(WALK_METRES_PER_SECOND*dt))+75;
  for(let j=0;j<limit;j++){const old=sim.pose,dd=dist(old,target);if(dd<.005)break;const rate=Math.min(1,dd/(WALK_METRES_PER_SECOND*dt));sim.update(dt,{...blank,right:(target[0]-old.east)/dd*rate,forward:(target[1]-old.north)/dd*rate});frames++;stuck=dist(sim.pose,[old.east,old.north])<1e-7?stuck+1:0;if(stuck>=12)break;}
  if(dist(sim.pose,target)>.005||Math.abs(sim.pose.height-target[2])>STEP_HEIGHT+.001)return {pass:false,frames,segment:k,goal:target,final:sim.pose,nonflat};
 }
 for(let j=0;j<20;j++){sim.update(dt,blank);frames++;}
 return {pass:dist(sim.pose,points.at(-1))<.005&&Math.abs(sim.pose.height-points.at(-1)[2])<.05&&sim.pose.grounded,frames,nonflat,final:sim.pose};
}
const rows=[];
for(const s of d.instances){const h=g.rooms.find(c=>c.chunkId===s.chunkId),q=h.routes[0],rec=doors.get(s.instanceId);
 const proto=d.prototypes.find(p=>p.pack===s.pack),t=s.originalTransform,[,,z,w]=t.rotation,cos=w*w-z*z,sin=2*z*w;
 const world=p=>[cos*p[0]-sin*p[1]+t.position[0],sin*p[0]+cos*p[1]+t.position[1],p[2]+t.position[2]];
 const portal=proto.portal.point,mid=world(portal),outside=world([portal[0],portal[1]-.75,portal[2]]),inside=world([portal[0],portal[1]+.75,portal[2]]);
 const closedIn=walk([outside,inside]),closedOut=walk([inside,outside]);
 assert(ix.bodyBlocked({east:mid[0],north:mid[1],standH:mid[2],radius:.27,bodyHeight:1.8,domainId}));
 for(const id of rec.ids)assert(ix.remove(id));const openIds=add(rec.c,rec.i,rec.a,s.open);
 const openIn=walk([outside,inside]),openOut=walk([inside,outside]),full=walk(q.worldPoints);
 for(const id of openIds)assert(ix.remove(id));rec.ids=add(rec.c,rec.i,rec.a,s.closed);
 rows.push({chunkId:s.chunkId,pack:s.pack,instanceId:s.instanceId,closedIn,closedOut,openIn,openOut,full,pass:!closedIn.pass&&!closedOut.pass&&openIn.pass&&openOut.pass&&full.pass,classification:!closedIn.pass&&!closedOut.pass&&openIn.pass&&openOut.pass&&full.pass?'physical-enterable-when-authorized':'requires-further-repair',authority:'unbound; no runtime binding'});
}
const summary={buildings:rows.length,passed:rows.filter(x=>x.pass).length,closedRejections:rows.reduce((n,x)=>n+Number(!x.closedIn.pass)+Number(!x.closedOut.pass),0),openPasses:rows.reduce((n,x)=>n+Number(x.openIn.pass)+Number(x.openOut.pass),0),wholeRoutes:rows.filter(x=>x.full.pass).length,frames:rows.reduce((n,x)=>n+[x.closedIn,x.closedOut,x.openIn,x.openOut,x.full].reduce((s,q)=>s+q.frames,0),0),upperSegments:rows.reduce((n,x)=>n+x.full.nonflat,0)};
console.log(JSON.stringify({candidateOnly:true,mountAllowed:false,referenceAB:ref,sources,doorManifestSha256:hash(fs.readFileSync(root+'c05-doors.json')),summary,rows,donorHomes:d.donorHomes,scope:'only actual changed C-owned 21 door placements; C6 static city plus C-F1 upper ring; all other C doors closed; per-building open/closed fixture, not authority or actual live host'}));
