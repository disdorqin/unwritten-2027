import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {selectOriginalMirrorTown} from '../../src/client/engine/world/original-mirror-town';
import puzzle from '../../src/shared/original-ice-palace-puzzle-pin.json';
import {appendOriginalIcePalaceCore} from '../../src/client/engine/world/original-ice-palace-core';
import type {CompiledRegistry} from '../../src/client/engine/world/domain-loader';
import {parseCollisionSidecar,toSupportColliders} from '../../src/client/engine/physics/collision-sidecar';
import {SupportIndex} from '../../src/client/engine/physics/support';
import {icePalaceRiteWorldFoot} from '../../src/shared/ice-palace-rites';
import pin from '../../src/shared/original-ice-palace-core-pin.json';
import {buildIceCastle} from '../../tools/voxel-tavern/town-blockout/landmark-ice-castle';
import {readWalkGeometry} from '../../tools/voxel-tavern/town-blockout/landmark-kit';
const sha=(b:Buffer)=>createHash('sha256').update(b).digest('hex');
test('source core exact V/S: original west hall and crystal floor restore actual H12.12; unchanged forecourt/slide ownership',()=>{
 const raw=JSON.parse(readFileSync('assets-source/world-v4/legacy/legacy-world.registry.json','utf8')) as CompiledRegistry;
 const selection=appendOriginalIcePalaceCore(raw),chunk=selection.registry.chunks.at(-1)!;
 assert.equal(selection.registry.chunks.length,raw.chunks.length+1);
 assert.equal(selection.registry.chunks.find(c=>c.chunkId==='ice-palace'),raw.chunks.find(c=>c.chunkId==='ice-palace'));
 assert.equal(chunk.chunkId,pin.chunkId);assert.equal(chunk.instances.length,1);
 assert.throws(()=>appendOriginalIcePalaceCore(selection.registry),/duplicate/);
 const v=readFileSync('public'+pin.visual.uri),s=readFileSync('public'+pin.support.uri);
 assert.equal(v.length,pin.visual.bytes);assert.equal(sha(v),pin.visual.sha256);assert.equal(s.length,pin.support.bytes);assert.equal(sha(s),pin.support.sha256);
 const group=buildIceCastle({includeForecourt:false,includeSlide:false}),source=readWalkGeometry(group),full=buildIceCastle();
 try{
  const world=(b:{min:number[];max:number[]})=>({min:[b.min[0]!+484,72-b.max[2]!,b.min[1]!+12],max:[b.max[0]!+484,72-b.min[2]!,b.max[1]!+12]});
  const sidecar=parseCollisionSidecar(JSON.parse(s.toString()),pin.assetId);
  assert.deepEqual(sidecar.floors,source.floors.map(world));
  assert.deepEqual(sidecar.colliders,[...source.colliders.map(world),...Object.values(pin.doors)]);
  assert(readWalkGeometry(full).floors.length>source.floors.length);
  const support=toSupportColliders(sidecar,pin.instanceId,chunk.instances[0]!.transform,{domainId:'town'}),index=new SupportIndex();
  assert.equal(support.floors.length,pin.floors);assert.equal(support.blockers.length,pin.blockers);assert(!support.truncated);
  for(const c of [...support.floors,...support.blockers])index.insert(c);
  let samples=0;
  function check(east:number,north:number,height=12.12){
   const top=index.query({east,north,heightH:height+.015,maxDrop:.2,domainId:'town'});
   assert(top&&Math.abs(top.topH-height)<.0001,'wrong floor '+JSON.stringify({east,north,height,top}));
   assert(!index.bodyBlocked({east,north,standH:height,radius:.27,domainId:'town'}),'body blocked '+JSON.stringify({east,north,height}));samples++;
  }
  for(let e=461;e<478.05;e+=.1)check(e,72);
  for(let n=72;n<=77.43;n+=.1)check(478.05,n);
  const harvest=icePalaceRiteWorldFoot('harvest');check(harvest.east,harvest.north,harvest.height);
  const lever=icePalaceRiteWorldFoot('lever');check(lever.east,lever.north,lever.height);
  // Native and actual server default closed doors remain conservative until
  // a same-player source progression has been bound to their real geometry.
  const door=pin.doors.throne,center={east:(door.min[0]!+door.max[0]!)/2,north:(door.min[1]!+door.max[1]!)/2,standH:12.15,radius:.27,domainId:'town'};
  assert(index.bodyBlocked(center));
  console.log('ICE_CORE_SOURCE '+JSON.stringify({samples,floors:support.floors.length,blockers:support.blockers.length,harvestFloor:harvest.height,scope:'exact source V/S; no browser or puzzle grant'}));
 }finally{for(const g of [group,full])g.traverse(n=>{if('geometry' in n)(n as any).geometry?.dispose();if('material' in n)for(const m of Array.isArray((n as any).material)?(n as any).material:[(n as any).material])m?.dispose();});}
});

test('native puzzle explicit selection uses original exact derived V and static-only S, default remains closed',()=>{
 const raw=JSON.parse(readFileSync('assets-source/world-v4/legacy/legacy-world.registry.json','utf8')) as CompiledRegistry;
 const mirror=selectOriginalMirrorTown(raw,true),coreChoice=appendOriginalIcePalaceCore(mirror.registry,true);
 const doorVisual=mirror.registry.sharedAssets!['uw.mirror-lake.ice-palace.forecourt.01'].visual.lods[0]!;
 assert.equal(doorVisual.uri,puzzle.visual.uri);assert.equal(doorVisual.sha256,puzzle.visual.sha256);
 const side=coreChoice.registry.chunks.at(-1)!.assets![0]!.collision;assert.equal(side.uri,pin.dynamicSupport.uri);
 const b=readFileSync('public'+side.uri);assert.equal(sha(b),side.sha256);assert.equal(JSON.parse(b.toString()).colliders.length,pin.staticBlockers);
 assert.equal(appendOriginalIcePalaceCore(raw).registry.chunks.at(-1)!.assets![0]!.collision.uri,pin.support.uri);
});

// Original station trail actual ordinary guest checkpoint: the core floor
// corner is 0.304m from the 0.27m capsule, not an AABB body collision.
test('original ice floor corner accurately certifies actual west-trail foot and preserves real rim collision',()=>{
 for(const uri of [pin.support.uri,pin.dynamicSupport.uri]){
  const raw=JSON.parse(readFileSync('public'+uri,'utf8')),index=new SupportIndex();
  const c=toSupportColliders(parseCollisionSidecar(raw,pin.assetId),pin.instanceId,undefined,{domainId:'town'});
  for(const f of [...c.floors,...c.blockers])index.insert(f);
  const q={east:460.11,north:61.89,standH:12,supportHeight:12,radius:.27,domainId:'town'};
  assert(!index.bodyBlocked(q),'actual accepted source corner outside capsule must be clear');
  const overlap={...q,north:62.00};
  assert(index.bodyBlocked(overlap),'real raised floor must still block a low overlapping capsule');
  const rim=index.queryWalkableContact({east:overlap.east,north:overlap.north,heightH:12.35,maxDrop:.43,radius:.27,domainId:'town'});
  assert(rim&&Math.abs(rim.topH-12.12)<1e-6,'real original floor must supply its true rim height');
  assert(!index.bodyBlocked({...overlap,standH:12.12,supportHeight:12.12}));
  assert(c.blockers.every(b=>!b.polygon),'original world-frame wall/door collision shape unchanged');
 }
});
