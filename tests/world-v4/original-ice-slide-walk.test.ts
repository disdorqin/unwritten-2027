import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {SupportIndex} from '../../src/client/engine/physics/support';
import {parseCollisionSidecar,toSupportColliders} from '../../src/client/engine/physics/collision-sidecar';
import {advanceWalkFrame,LocalWalkSim,type WalkPose} from '../../src/client/engine/player/walk-sim';
import {createOriginalIceSlide,originalIceSlideArrival,originalIceSlideLaunch} from '../../src/client/engine/interaction/original-ice-slide';
import {buildIceCastle} from '../../tools/voxel-tavern/town-blockout/landmark-ice-castle';
import {readWalkGeometry} from '../../tools/voxel-tavern/town-blockout/landmark-kit';
import {castleIceSlideDuration,createCastleIceSlideActivity,sampleCastleIceSlide} from '../../tools/voxel-tavern/town-blockout/ice-palace-slide';
import {originalIceSlideWalkSurface} from '../../tools/voxel-tavern/town-blockout/ice-slide-walk-surface';
import {icePalaceBuildingOrigin} from '../../src/presence/ice-throne-site';

test('original ice slide aligns behind the rail and rides its exact V/S to the original exit at normal frame rates',()=>{
 const [e,n,h]=icePalaceBuildingOrigin,castle=buildIceCastle();
 castle.position.set(e,h,-n);
 try{
  const geom=readWalkGeometry(castle),ramp=originalIceSlideWalkSurface(geom.ramps,icePalaceBuildingOrigin);
  const old=createCastleIceSlideActivity(castle,{sit(){},announce(){}});
  const launch=old.spots[0]!;
  assert.deepEqual(originalIceSlideLaunch,{east:launch.x,north:launch.n,height:launch.ground});
  launch.run();
  const land=old.step(castleIceSlideDuration,true);
  assert(land?.kind==='land');
  assert.deepEqual(originalIceSlideArrival,{east:land.landing.x,north:land.landing.n,height:land.landing.ground});
  const support=new SupportIndex(),domainId='town';
  for(const mode of ['forecourt','slide']){
   const raw=JSON.parse(readFileSync('assets-source/world-v4/legacy/runtime/c-ice-palace-'+mode+'-r2.collision.json','utf8'));
   const resolved=toSupportColliders(parseCollisionSidecar(raw,raw.assetId),raw.assetId,undefined,{domainId});
   for(const c of [...resolved.floors,...resolved.blockers])support.insert(c);
   for(const p of resolved.surfaces)support.registerSurface(p);
  }
  const exact=(p:{east:number;north:number;height:number})=>Math.abs((support.query({...p,heightH:p.height+.001,maxDrop:.002,domainId})?.topH??Infinity)-p.height)<.002&&
   !support.bodyBlocked({...p,domainId,standH:p.height,supportHeight:p.height,radius:.27});
  const supported=(p:{east:number;north:number;height:number})=>{
   const z=-p.north;
   return (ramp(p,.10)||geom.floors.some(b=>p.east>=b.min[0]!-1e-7&&p.east<=b.max[0]!+1e-7&&z>=b.min[2]!-1e-7&&z<=b.max[2]!+1e-7&&Math.abs(b.max[1]!-p.height)<=.10))&&
    !geom.colliders.some(b=>p.height+.025<b.max[1]!&&p.height+1.8-.025>b.min[1]!&&Math.hypot(Math.max(0,b.min[0]!-p.east,p.east-b.max[0]!),Math.max(0,b.min[2]!-z,z-b.max[2]!))<.27);
  };
  const oldMid=sampleCastleIceSlide(2.5),middle={east:e+oldMid.x,north:n-oldMid.z,height:h+oldMid.y};
  assert(ramp(middle,.001));assert(!ramp({...middle,height:middle.height+.2},.10));assert(!ramp({...middle,east:middle.east+1},.10));
  assert(!originalIceSlideWalkSurface([],icePalaceBuildingOrigin)(middle,.10));
  const direct={...originalIceSlideLaunch,east:461.26,north:49.8};
  assert(support.bodyBlocked({...direct,domainId,standH:direct.height,supportHeight:direct.height,radius:.27}));
  assert(!ramp(direct,.10),'the original side rail must still reject direct boarding');
  for(const fps of [30,60,120]){
   const sim=new LocalWalkSim(originalIceSlideLaunch,support);sim.setDomainId(domainId);sim.restoreHeading(.8);
   const slide=createOriginalIceSlide(),dt=1/fps;
   assert(!slide.start(sim.pose,false,exact));assert(!slide.start(sim.pose,true,()=>false));
   assert(slide.start(sim.pose,true,exact));
   let rideFrames=0,walkFrames=0,last:WalkPose=sim.pose;
   for(let i=0;i<fps*10&&slide.active();i++){
    const input=slide.drive(sim.pose,dt,true);
    if(!input)continue;
    const p=advanceWalkFrame(sim,dt,input);
    assert(p.grounded&&supported(p),`original body/authority rejected ${JSON.stringify(p)}`);
    assert(Math.hypot(p.east-last.east,p.north-last.north)<=dt*7.51);
    last=p;walkFrames++;
    if(slide.seated(p))rideFrames++;
   }
   assert(Math.abs(rideFrames/fps-castleIceSlideDuration)<2/fps);
   assert(walkFrames/fps<8);assert.equal(sim.blockedCount,0);assert(!slide.active());
   assert(Math.hypot(last.east-originalIceSlideArrival.east,last.north-originalIceSlideArrival.north)<.001);
   assert(Math.abs(last.height-originalIceSlideArrival.height)<.10);
  }
  const canceled=createOriginalIceSlide(),sim=new LocalWalkSim(originalIceSlideLaunch,support);sim.setDomainId(domainId);
  assert(canceled.start(sim.pose,true,exact));
  assert.equal(canceled.drive(sim.pose,1/60,false),undefined);assert(!canceled.active());
  assert.deepEqual([sim.pose.east,sim.pose.north,sim.pose.height],[originalIceSlideLaunch.east,originalIceSlideLaunch.north,originalIceSlideLaunch.height]);
 }finally{castle.traverse(o=>{const m=o as {geometry?:{dispose():void};material?:{dispose():void}|{dispose():void}[]};m.geometry?.dispose();for(const material of Array.isArray(m.material)?m.material:m.material?[m.material]:[])material.dispose();});}
});

test('real mounted movement authority accepts the original slide along the wire grid, not off the support', {timeout:180_000},async()=>{
 const {createMountedPresenceCablePolicy}=await import('../../tools/voxel-tavern/town-blockout/mounted-presence-cable-policy');
 const {createCableLineAuthority}=await import('../../src/presence/cable-line-authority');
 const dawnEpoch=Date.UTC(2026,11,23),now=()=>dawnEpoch+1000;
 const p=await createMountedPresenceCablePolicy({authority:createCableLineAuthority(now),now,dawnEpoch});
 const unit=(v:number)=>Math.round(v*100)/100,wire=(q:{east:number;north:number;height:number})=>({east:unit(q.east),north:unit(q.north),height:unit(q.height)});
 const supports=(a:ReturnType<typeof wire>,b:ReturnType<typeof wire>)=>p.mountedGuestMotion.supportsStep('town',a,b,.10);
 const [e,n,h]=icePalaceBuildingOrigin;
 const top=sampleCastleIceSlide(0),approach=[
  originalIceSlideLaunch,{...originalIceSlideLaunch,north:50.43},{east:e+top.x,north:50.43,height:h+top.y},
  {east:e+top.x,north:n-top.z,height:h+top.y},
 ];
 try{
  const samplePath=[...approach];
  for(let elapsed=.10;elapsed<castleIceSlideDuration+.10;elapsed+=.10){
   const q=sampleCastleIceSlide(elapsed);samplePath.push({east:e+q.x,north:n-q.z,height:h+q.y});
  }
  samplePath.push(originalIceSlideArrival);
  let count=0;
  for(let row=1;row<samplePath.length;row++){
   const a=samplePath[row-1]!,b=samplePath[row]!,steps=Math.max(1,Math.ceil(Math.hypot(b.east-a.east,b.north-a.north)/.4));
   let last=wire(a);
   for(let i=1;i<=steps;i++){
    const f=i/steps,next=wire({east:a.east+(b.east-a.east)*f,north:a.north+(b.north-a.north)*f,height:a.height+(b.height-a.height)*f});
    assert(supports(last,next),JSON.stringify({last,next}));last=next;count++;
   }
  }
  assert(count>=55);
  const mid=wire(samplePath[20]!);
  assert(!supports(mid,{...mid,east:mid.east+.95}),'original side rail keeps rejecting cut-through');
  assert(!supports(mid,{...mid,height:mid.height+.5}),'no floating or invented support');
 }finally{p.dispose();}
});
