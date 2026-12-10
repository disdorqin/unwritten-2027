import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {createHash} from 'node:crypto';
const R=process.env.F1_FORMAL_ROOT||process.cwd(),base=R+'/public/models/world-v4/legacy/',reg=JSON.parse(readFileSync(base+'original-tour-r1/registry.json','utf8')),chunk=reg.chunks[0],i=chunk.instances[0],a=reg.sharedAssets[i.assetId];
function pinned(p){const raw=readFileSync(R+'/public'+p.uri);assert.equal(raw.length,p.byteLength);assert.equal(createHash('sha256').update(raw).digest('hex'),p.sha256);return raw;}
const raw=pinned(a.visual.lods[0]),col=JSON.parse(pinned(a.collision));
const {GLTFLoader}=await import(R+'/node_modules/three/examples/jsm/loaders/GLTFLoader.js'),{Raycaster,Vector3}=await import(R+'/node_modules/three/build/three.module.js'),{createCableLineAuthority}=await import(R+'/src/presence/cable-line-authority.ts'),{createMountedPresenceCablePolicy}=await import(R+'/tools/voxel-tavern/town-blockout/mounted-presence-cable-policy.ts');
const g=(await new GLTFLoader().parseAsync(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.byteLength),'')).scene,place=i.transform.position;g.position.set(place[0],place[2],-place[1]);g.updateMatrixWorld(true);
const pol=await createMountedPresenceCablePolicy({authority:createCableLineAuthority(),now:Date.now,dawnEpoch:0,candidateRearConnector:true,candidateOriginalTour:true});
try{
 const origin={east:263.62,north:172.16,height:10.96,yaw:0},route=[origin];
 for(const b of col.floors){const e=(b.min[0]+b.max[0])/2;if(e<=origin.east||e>270.5||b.min[2]>-172.25||b.max[2]<-172.25||b.max[0]-b.min[0]>1)continue;route.push({east:e,north:172.25,height:b.max[1],yaw:0});}
 route.sort((p,q)=>p.east-q.east);route.push({east:270.7,north:172.25,height:15.91,yaw:0},{east:271.5,north:175.5,height:15.91,yaw:0},{east:271.5,north:180,height:15.91,yaw:0});
 const {parseCollisionSidecar,toSupportColliders}=await import(R+'/src/client/engine/physics/collision-sidecar.ts'),{SupportIndex}=await import(R+'/src/client/engine/physics/support.ts');
 const native=toSupportColliders(parseCollisionSidecar(col,i.assetId),i.instanceId,i.transform,{domainId:'town'}),index=new SupportIndex();assert(!native.truncated);for(const c of [...native.floors,...native.blockers])index.insert(c);
 const actual=route.map(p=>{const offsets=[[0,0],[-.27,0],[.27,0],[0,-.27],[0,.27]];
 const hits=offsets.map(([dx,dy],k)=>({dx,dy,hit:index.query({domainId:'town',east:p.east+dx,north:p.north+dy,heightH:p.height+.43,maxDrop:.89,rim:k!==0})})).filter(x=>x.hit).sort((a,b)=>b.hit.topH-a.hit.topH);
 const hit=hits[0];assert(hit);return {...p,height:hit.hit.topH,dx:hit.dx,dy:hit.dy};});
 const rows=actual.map((p,n)=>{const s=col.floors.some(b=>p.east+p.dx>=b.min[0]&&p.east+p.dx<=b.max[0]&&-p.north-p.dy>=b.min[2]&&-p.north-p.dy<=b.max[2]&&Math.abs(b.max[1]-p.height)<.035);
 const vis=new Raycaster(new Vector3(p.east+p.dx,p.height+.12,-p.north-p.dy),new Vector3(0,-1,0),0,.25).intersectObject(g,true).some(h=>Math.abs(h.point.y-p.height)<.035);
 const goal=pol.mountedGuestMotion,prev=actual[Math.max(n-1,0)];return {...p,s,vis,rawCentre:goal.supportsStep('town',route[n],route[n],0),badAir:goal.supportsStep('town',{...p,height:p.height+2},{...p,height:p.height+2},0),stand:goal.supportsStep('town',p,p,0),step:goal.supportsStep('town',prev,p,Math.max(.1,Math.hypot(p.east-prev.east,p.north-prev.north)/7.5))};});
 console.log(JSON.stringify({scope:'static original rail V/S plus actual mounted native policy; not browser, passenger or live timetable',rows}));assert(rows.length>10);assert(Math.abs(rows[0].height-origin.height)<.02);assert(rows.every(p=>p.s&&p.vis&&p.stand&&p.step&&!p.badAir),'inspect individual failures; do not widen support');
}finally{pol.dispose?.();}
