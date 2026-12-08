import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {LEGACY_FRONT_RIDGE_SOURCE as pin,prepareLegacyFrontRidgeSupport} from '../../src/client/engine/physics/legacy-front-ridge';
import {SupportIndex} from '../../src/client/engine/physics/support';

const read=()=>Uint8Array.from(readFileSync('public'+pin.supportUri)).buffer;
const bounds={west:0,east:640,south:270,north:800};
test('actual original 1m ridge S pin, all owned cells and three Q1 roads are covered without filling protected terrain',async()=>{
 const bytes=read(),source=await prepareLegacyFrontRidgeSupport(bytes,pin.visualSha256);
 const provider=source.createProvider('original-front-ridge',bounds),index=new SupportIndex();
 const release=index.registerSurface(provider);
 let owned=0,protectedCells=0,empty:{e:number;n:number}|undefined;
 for(let n=270;n<800;n++)for(let e=0;e<640;e++){
  const s=source.sample(e+.25,n+.25);
  if(source.ownsCell(e,n)){owned++;assert(s);assert(s.normal.every(Number.isFinite));assert(Math.abs(Math.hypot(...s.normal)-1)<1e-12);}
  else{protectedCells++;assert.equal(s,null);empty??={e,n};}
 }
 assert.equal(owned,229581);assert.equal(protectedCells,109619);
 assert(empty);
 assert.equal(index.query({east:empty.e+.25,north:empty.n+.25,heightH:500,maxDrop:1000,domainId:'mountain'}),null);
 const routes=JSON.parse(readFileSync('assets-source/world-v4/legacy/q1/q1-ridge-route-capture.json','utf8'));
 let samples=0;
 for(const r of routes.roads)for(let i=1;i<r.points.length;i++){
  const a=r.points[i-1],b=r.points[i],steps=Math.max(1,Math.ceil(Math.hypot(b.east-a.east,b.north-a.north)/.25));
  for(let j=0;j<=steps;j++){
   const e=a.east+(b.east-a.east)*j/steps,n=a.north+(b.north-a.north)*j/steps;
   const s=source.sample(e,n);assert(s);
   const hit=index.query({east:e,north:n,heightH:s.heightH+.43,maxDrop:.89,domainId:'mountain'});
   assert.equal(hit?.topH,s.heightH);assert.equal(hit?.chunkId,'original-front-ridge');
   samples++;
  }
 }
 assert.equal(samples,6196);
 assert.equal(routes.state.rearConnected,false);assert.equal(routes.state.transportReady,false);assert.equal(routes.state.cloudDomainReady,false);
 const first=routes.roads[0].points[0],q={east:first.east,north:first.north,heightH:500,maxDrop:1000,domainId:'mountain'};
 assert(index.query(q));assert.equal(index.query({...q,domainId:'town'}),null);
 // Candidate scope is not authority and cannot mask a still-closed own-chunk gate.
 index.setTraversalGate({id:'domain-loader:original-front-ridge',domainId:'mountain',...bounds,bottomH:-100,topH:800});
 assert(index.bodyBlocked({...q,standH:source.sample(q.east,q.north)!.heightH,radius:.27}));
 release();assert.equal(index.query(q),null);assert.equal(index.diagnostics.analyticSurfaces,0);
 console.log('C_FRONT_RIDGE_SOURCE '+JSON.stringify({owned,protectedCells,samples,closedGates:3}));
});

test('front ridge rejects wrong visual, changed bytes, out-of-scope cells and mutation of caller buffer',async()=>{
 const bytes=read();
 await assert.rejects(prepareLegacyFrontRidgeSupport(bytes,'unreviewed'),/source pair/);
 await assert.rejects(prepareLegacyFrontRidgeSupport(bytes.slice(1),pin.visualSha256),/source pair/);
 const data=new Uint8Array(bytes);data[100]^=1;
 await assert.rejects(prepareLegacyFrontRidgeSupport(bytes,pin.visualSha256),/hash mismatch/);
 data[100]^=1;
 const source=await prepareLegacyFrontRidgeSupport(bytes,pin.visualSha256);
 const before=source.sample(440,516);assert(before);
 data.fill(0);assert.deepEqual(source.sample(440,516),before);
 assert.equal(source.sample(640,500),null);assert.equal(source.sample(0,800),null);assert.equal(source.sample(NaN,500),null);
 assert.throws(()=>source.createProvider('bad',{...bounds,east:641}),/outside/);
 const tile=source.createProvider('station',{west:430,east:450,south:510,north:530});
 assert.deepEqual(tile.sample(440,516),before);
 assert.equal(tile.sample(450,516),null);
});
