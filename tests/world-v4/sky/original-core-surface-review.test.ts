import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {parseCollisionSidecar,toSupportColliders} from '../../../src/client/engine/physics/collision-sidecar';
import {SupportIndex} from '../../../src/client/engine/physics/support';
import {createMountedPresenceSky} from '../../../tools/voxel-tavern/town-blockout/mounted-presence-sky';

test('original source turf and closed gate consume the public exact triangle providers without granting entry',()=>{
 const root='assets-source/world-v4/sky/d-p01-closed-runtime-v1/';
 const review=JSON.parse(readFileSync(root+'original-core-surface-review.json','utf8'));
 const sha=(b:Buffer)=>createHash('sha256').update(b).digest('hex');
 assert.equal(sha(readFileSync(review.source)),review.sourceSha256);
 const bytes=readFileSync(review.sidecarPath);
 assert.equal(sha(bytes),review.sidecarSha256);
 assert.equal(review.entryAllowed,false);assert.equal(review.mountAllowed,false);
 const sidecar=parseCollisionSidecar(JSON.parse(bytes.toString()),'uw.sky.original-core-r1.partial-source-review');
 assert.equal(sidecar.surfaces?.[0].triangles.length,576);
 assert.equal(sidecar.obstacles?.[0].triangles.length,12);
 const r=toSupportColliders(sidecar,'source-review',undefined,{domainId:'sky'});
 assert.equal(r.surfaces.length,2);assert.equal(r.floors.length+r.blockers.length,0);
 const index=new SupportIndex(),leases=r.surfaces.map(s=>index.registerSurface(s));
 const authority=createMountedPresenceSky();
 try{
  for(const [east,north] of [[-14,-37],[24,0],[40,0],[40,-5],[43,-5],[-14,-62.7]]){
   const p={east,north,height:750};
   assert.equal(authority.supportsStep(p,p),true);
   const h=index.query({east,north,heightH:750.01,maxDrop:.02,domainId:'sky'});
   assert.ok(h);assert.ok(Math.abs(h.topH-750)<1e-8);
   assert.equal(index.query({east,north,heightH:750.01,maxDrop:.02,domainId:'town'}),null);
  }
  for(const [east,north,height] of [[0,0,750],[-14,-250,796],[120,120,750]]){
   assert.equal(index.query({east,north,heightH:height+.01,maxDrop:.02,domainId:'sky'}),null);
  }
  assert.equal(index.bodyBlocked({east:0,north:36.75,radius:.28,standH:763.8,domainId:'sky'}),true);
  assert.equal(index.bodyBlocked({east:0,north:34.65,radius:.28,standH:763.8,domainId:'sky'}),false);
  assert.equal(index.bodyBlocked({east:0,north:36.75,radius:.28,standH:763.8,domainId:'town'}),false);
  // Upper deck is deliberately not inferred from the ground or door.
  assert.equal(index.query({east:0,north:34.65,heightH:763.81,maxDrop:.02,domainId:'sky'}),null);
 }finally{authority.dispose();for(const release of leases)release();}
 assert.equal(index.query({east:-14,north:-37,heightH:750.01,maxDrop:.02,domainId:'sky'}),null);
 assert.equal(index.bodyBlocked({east:0,north:36.75,radius:.28,standH:763.8,domainId:'sky'}),false);
});
