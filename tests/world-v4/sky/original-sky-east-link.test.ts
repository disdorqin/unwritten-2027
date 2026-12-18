import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {SupportIndex} from '../../../src/client/engine/physics/support';
import {parseCollisionSidecar,toSupportColliders} from '../../../src/client/engine/physics/collision-sidecar';
import {createOriginalSkyCorePolicy} from '../../../src/client/engine/physics/original-sky-core';
import {originalSkyEastLinkOwnsRimFoot,originalSkyEastLinkPieces,originalSkyEastLinkSelection} from '../../../src/client/engine/world/original-sky-east-link';
const hash=(b:Uint8Array)=>createHash('sha256').update(b).digest('hex');

test('the exact authored sky bridge and receiving apron form a bounded pair rather than an arbitrary flight route',()=>{
 const index=new SupportIndex();
 for(const p of originalSkyEastLinkPieces){
  const v=readFileSync('public'+p.visual.uri),s=readFileSync(p.support.source);
  assert.equal(v.length,p.visual.bytes);assert.equal(hash(v),p.visual.sha256);
  assert.equal(s.length,p.support.bytes);assert.equal(hash(s),p.support.sha256);
  const resolved=toSupportColliders(parseCollisionSidecar(JSON.parse(s.toString()),p.id),p.instanceId,
   {position:[...p.position],rotation:[0,0,0,1],scale:[1,1,1]},{domainId:'sky'});
  for(const row of [...resolved.floors,...resolved.blockers])index.insert({...row,chunkId:p.chunkId});
  for(const row of resolved.surfaces)index.registerSurface({...row,chunkId:p.chunkId,instanceId:p.instanceId});
 }
 const pair=originalSkyEastLinkSelection();
 assert.deepEqual(pair.registry.chunks.map(c=>c.chunkId),originalSkyEastLinkPieces.map(p=>p.chunkId));
 assert.equal(pair.visualDependencies.size,2);
 const core=createOriginalSkyCorePolicy(JSON.parse(readFileSync('assets-source/world-v4/legacy/runtime/c-original-sky-core-policy-r1.json','utf8')));
 const [old]=core.providers('sky','original-sky-core-r1');
 assert(core.supports(42.5,5),'original west anchor is still a real walkable foot');
 for(const e of [43.2,45,50,60,65,69,72,90,94.9,95.08,97]){
  const q={east:e,north:-5,domainId:'sky'};
  const hit=index.query({...q,heightH:752.5,maxDrop:3});assert(hit,'authored support at '+e);
  assert(!index.bodyBlocked({...q,standH:hit.topH,supportHeight:hit.topH,radius:.27}),'unchanged actual structural clearance at '+e);
  if(e===65){
   const foot={...q,standH:hit.topH,radius:.27,bridgeMounted:true,apronMounted:true,hit};
   assert(old!.blocksBody!({...foot,bodyHeight:1.8}),'old core outer wall vetoes the verified bridge position');
   assert(originalSkyEastLinkOwnsRimFoot(foot));
   assert(!originalSkyEastLinkOwnsRimFoot({...foot,apronMounted:false}));
   assert(!originalSkyEastLinkOwnsRimFoot({...foot,bridgeMounted:false}));
   assert(!originalSkyEastLinkOwnsRimFoot({...foot,north:-3.55}));
   assert(!originalSkyEastLinkOwnsRimFoot({...foot,standH:hit.topH+1}));
   assert(!originalSkyEastLinkOwnsRimFoot({...foot,hit:{...hit,instanceId:'different-floor'}}));
  }
  if(e===97)assert.equal(hit.chunkId,originalSkyEastLinkPieces[1].chunkId,'receiving terrain is the other exact owner');
 }
});
