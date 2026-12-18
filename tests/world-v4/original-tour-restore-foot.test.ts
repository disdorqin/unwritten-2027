import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {parseCollisionSidecar,toSupportColliders} from '../../src/client/engine/physics/collision-sidecar';
import {SupportIndex} from '../../src/client/engine/physics/support';
import {originalTourRestoreHeight} from '../../src/client/engine/world/original-tour-restore-foot';
import {originalTourPackagePins,originalTourTrackChunk} from '../../src/shared/world-v4/original-tour-package';
import type {CompiledRegistry} from '../../src/client/engine/world/domain-loader';

test('the authenticated saved plaza staircase foot retains real rim contact at its exact height',()=>{
  const read=(i:number)=>JSON.parse(readFileSync('public'+originalTourPackagePins[i]!.uri,'utf8'));
  const chunk=(read(1) as CompiledRegistry).chunks.find(c=>c.chunkId===originalTourTrackChunk)!;
  const item=chunk.instances[0]!;
  const original=toSupportColliders(parseCollisionSidecar(read(3),item.assetId),item.instanceId,item.transform,{domainId:'town'});
  const support=new SupportIndex();
  for(const c of [...original.floors,...original.blockers])support.insert({...c,chunkId:chunk.chunkId});
  const foot={east:262.53,north:172.72,height:10.31};
  assert.equal(support.query({...foot,domainId:'town',heightH:10.43,maxDrop:.24}),null,'the centre does not reach that tread');
  assert.equal(originalTourRestoreHeight(foot,support),10.31378190499765);
  assert.equal(originalTourRestoreHeight({...foot,height:10.33},support),undefined);
  assert.equal(originalTourRestoreHeight({...foot,east:261.95},support),undefined);
  assert.equal(originalTourRestoreHeight(foot,new SupportIndex()),undefined);
});
