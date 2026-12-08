import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {Group} from 'three';
import {loadOriginalFrontRidgeConnector} from '../../src/client/engine/world/original-front-ridge-connector';
import {LEGACY_FRONT_RIDGE_SOURCE as basePin,prepareLegacyFrontRidgeSupport} from '../../src/client/engine/physics/legacy-front-ridge';
import {SupportIndex} from '../../src/client/engine/physics/support';
import {LocalWalkSim,WALK_METRES_PER_SECOND} from '../../src/client/engine/player/walk-sim';
import {createTerrainGrid,worldBounds} from '../../tools/voxel-tavern/town-blockout/terrain';
import {mountWestCraterRoad} from '../../tools/voxel-tavern/town-blockout/town-za22-crater-road';
import {createTownRailway} from '../../tools/voxel-tavern/town-blockout/town-railway';
import {buildCraterRailExtension} from '../../tools/voxel-tavern/town-blockout/town-crater-rail-extension';
import {mountProductionRidge} from '../../tools/voxel-tavern/town-blockout/town-d-r30-production-ridge';
const read=(uri:string)=>readFileSync('public'+uri.split('?')[0]);
const bytes=async(uri:string)=>Uint8Array.from(read(uri)).buffer;
const sha=(b:Buffer)=>createHash('sha256').update(b).digest('hex');
test('connector exact 78 tile selection, texture closure and mutually exclusive support; original obstacle predicate and six old routes retained',async()=>{
 const {manifest:m,support,visualDependencies}=await loadOriginalFrontRidgeConnector({fetchBytes:bytes});
 const base=await prepareLegacyFrontRidgeSupport(await bytes(basePin.supportUri),basePin.visualSha256);
 const gridBytes=read(m.support.uri),baseBytes=read(basePin.supportUri),mask=32+641*531*4;
 assert.deepEqual(gridBytes.subarray(mask),baseBytes.subarray(mask));
 let changed=0;for(let at=32;at<mask;at+=4)if(gridBytes.readFloatLE(at)!==baseBytes.readFloatLE(at))changed++;
 assert.equal(changed,21402);assert.equal(m.changedTiles.length,17);
 const checked=new Set<string>();let near=0,cells=0,reused=0;
 for(const t of m.tiles){
  const sc=t.scope,expected=new Set<string>();
  for(let n=sc.south;n<sc.north;n++)for(let e=sc.west;e<sc.east;e++)if(support.ownsCell(e,n)){
   expected.add([e,n,e+1,n,e,n+1].join(','));expected.add([e+1,n,e+1,n+1,e,n+1].join(','));cells++;
  }
  let edge:Set<string>|undefined;
  for(const l of t.lods){
   const b=read(l.uri),j=JSON.parse(b.subarray(20,20+b.readUInt32LE(12)).toString()),at=28+b.readUInt32LE(12);
   assert.equal(sha(b),l.sha256);assert.equal(b.length,l.bytes);checked.add(l.uri);
   if(l.uri.includes('original-front-ridge-r1/'))reused++;
   const dep=visualDependencies.get(l.uri)!;assert.equal(dep.length,2);
   const image=new URL(j.images[0].uri,'https://game.invalid'+l.uri).pathname;assert.equal(image,dep[1].uri);assert.equal(sha(read(image)),dep[1].sha256);
   const p=j.meshes[0].primitives[0],a=j.accessors[p.attributes.POSITION],v=j.bufferViews[a.bufferView],positions:number[][]=[];
   for(let i=0;i<a.count;i++){
    const off=at+(v.byteOffset??0)+(a.byteOffset??0)+i*(v.byteStride??12),e=b.readFloatLE(off),h=b.readFloatLE(off+4),n=-b.readFloatLE(off+8);
    assert.equal(h,gridBytes.readFloatLE(32+((n-270)*641+e)*4));positions.push([e,n]);
   }
   const idx=j.accessors[p.indices],iv=j.bufferViews[idx.bufferView],start=at+(iv.byteOffset??0)+(idx.byteOffset??0),boundary=new Set<string>();
   for(let i=0;i<idx.count;i+=3){
    const tri=[0,1,2].map(k=>positions[b.readUInt16LE(start+(i+k)*2)]);assert(tri.every(Boolean));
    for(const [e,n] of tri)if(e===sc.west||e===sc.east||n===sc.south||n===sc.north)boundary.add(e+','+n);
    if(l.level===0){assert(expected.delete(tri.flat().join(',')));near++}
   }
   if(l.level===0){assert.equal(expected.size,0);edge=boundary}else assert.deepEqual(boundary,edge);
  }
 }
 assert.equal(reused,183);assert.equal(checked.size,208);assert.equal(cells,229581);assert.equal(near,459162);
 const ground=new SupportIndex(),releases=m.tiles.map(t=>ground.registerSurface(support.createProvider(t.id,t.scope)));
 assert.throws(()=>ground.registerSurface(base.createProvider(m.tiles[0].id,m.tiles[0].scope)),/already registered/);
 const g=createTerrainGrid(),rail=createTownRailway(g,()=>0),west=mountWestCraterRoad(worldBounds.depth,n=>g.groundHeightAt(0,n)),branch=buildCraterRailExtension(g,west,rail.route.points);
 const ridge=mountProductionRidge(new Group(),g,{loop:rail.route.points,branch:branch.samples,rearConnectorCandidate:true});
 const obstacle=ground.registerSurface({id:'original-connector-source-obstacles-review',domainId:'mountain',bounds:{west:0,east:640,south:270,north:800,bottomH:0,topH:800},sample:()=>null,blocksBody:q=>ridge.blocked(q.east,q.north,q.standH,q.radius)});
 try{
  assert(ridge.rearConnected&&!ridge.transportReady&&!ridge.cloudSeam.domainReady);
  let frames=0,metres=0,maxError=0;
  for(const road of ridge.roads)for(const reverse of [false,true]){
   const route=reverse?[...road.route].reverse():road.route,sim=new LocalWalkSim(route[0],ground);sim.setDomainId('mountain');
   for(const target of route.slice(1)){
    for(let k=0;k<1000;k++){
     const p=sim.pose,de=target.east-p.east,dn=target.north-p.north,d=Math.hypot(de,dn);if(d<.005)break;
     const mag=Math.sqrt(Math.min(1,d/(WALK_METRES_PER_SECOND/60))),q=sim.update(1/60,{right:de/d*mag,forward:dn/d*mag,lookDx:0,lookDy:0,jumpPressed:false,sprintHeld:false});
     frames++;metres+=Math.hypot(q.east-p.east,q.north-p.north);
     const s=support.sample(q.east,q.north);assert(s&&q.grounded&&sim.blockedCount===0&&ridge.allowsUphill(p,q),'route failed '+JSON.stringify({target,p,q}));
     maxError=Math.max(maxError,Math.abs(q.height-s.heightH));
     assert(k!==999);
    }
   }
   const end=route.at(-1)!;assert(Math.hypot(sim.pose.east-end.east,sim.pose.north-end.north)<.005);
  }
  console.log('C_CONNECTOR_R2 '+JSON.stringify({reused,changedTiles:m.changedTiles.length,glbs:checked.size,near,frames,metres,maxError,authority:'none'}));
 }finally{obstacle();for(const release of releases.reverse())release();ridge.dispose()}
 assert.equal(ground.diagnostics.analyticSurfaces,0);
 await assert.rejects(loadOriginalFrontRidgeConnector({fetchBytes:async u=>{const b=await bytes(u);if(u.includes('review.json'))new Uint8Array(b)[0]^=1;return b}}),/hash mismatch/);
});
