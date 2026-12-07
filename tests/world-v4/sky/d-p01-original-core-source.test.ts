import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createMountedPresenceSky } from '../../../tools/voxel-tavern/town-blockout/mounted-presence-sky';

test('original sky capture selects one authored core, not review departure or duplicate roots', () => {
 const b=readFileSync('assets-source/world-v4/legacy/runtime/landmarks/sky-city.glb');
 assert.equal(createHash('sha256').update(b).digest('hex'),'6efec667eab42e8c3bba869a18d650df3165a9a2f5a1b59b7625b59bcc890371');
 assert.equal(b.readUInt32LE(0),0x46546c67);
 const j=JSON.parse(b.subarray(20,20+b.readUInt32LE(12)).toString('utf8'));
 const indices=new Set<number>();
 function visit(i:number){assert.ok(!indices.has(i));indices.add(i);for(const c of j.nodes[i].children??[])visit(c);}
 visit(368);
 assert.deepEqual(j.nodes[368].translation,[0,750,0]);
 assert.deepEqual(j.nodes[368].children,[369,393]);
 assert.equal(indices.size,333);
 const nodes=[...indices].map(i=>j.nodes[i]);
 assert.equal(nodes.filter(n=>n.mesh!==undefined).length,279);
 assert.equal(new Set(nodes.filter(n=>n.mesh!==undefined).map(n=>n.mesh)).size,197);
 assert.equal(nodes.filter(n=>n.name==='solid-door-surface').length,1);
 assert.ok(nodes.some(n=>n.name==='spring-road-and-landing-lane'));
 assert.ok(!nodes.some(n=>/review-departure/i.test(n.name??'')));
});

test('original mounted authority certifies real landing and orbital approach, rejects review departure',()=>{
 const sky=createMountedPresenceSky();
 try {
  assert.equal(sky.prepareFlightCollision(),true);
  assert.deepEqual(sky.landingFoot({east:-14,north:-37,height:750}),{east:-14,north:-37,height:750});
  assert.equal(sky.landingFoot({east:-14,north:-250,height:796}),undefined);
  assert.deepEqual(sky.orbitalApproach(),{east:0,north:34.65,height:763.8});
  assert.equal(sky.atOrbitalApproach({east:0,north:34.65,height:763.8}),true);
  const wing=sky.wingDeparture();assert.ok(wing);
  assert.ok(Math.abs(wing.north+62.7)<1e-6);
  for(const [east,north] of [[-14,-37],[24,0],[40,0],[40,-5],[43,-5]]){
   const p={east,north,height:750};assert.equal(sky.supportsStep(p,p),true);
  }
 } finally {sky.dispose();}
});
