import assert from 'node:assert/strict';
import {test} from 'node:test';
import {writeCandidateFoot,readCandidateFoot,writeCandidateNear,decodeCandidateNear,candidateNearMask,candidateNearLimit} from '../../src/presence/candidate-motion-wire';
import {writeSnapshot} from '../../src/presence/protocol';
import {visitPresenceSnapshot} from '../../tools/voxel-tavern/town-blockout/town-presence-motion';
const r={id:3,east:22300,north:18000,height:1200,yaw:65535,seq:65535};
const array=(b:Uint8Array)=>Uint8Array.from(b).buffer;
test('compact accepted foot roundtrips original 12B and exact revision/version',()=>{
 const b=writeCandidateFoot(r,13,999)!;assert.equal(b.length,21);
 assert.deepEqual(readCandidateFoot(b),{record:r,revision:13,version:999});
 assert.equal(readCandidateFoot(b.subarray(0,-1)),undefined);
 assert.equal(writeCandidateFoot(r,0x100000000,1),undefined);
 assert.equal(visitPresenceSnapshot(array(b),()=>assert.fail('legacy must not interpret compact foot')),false);
});
test('near frames remain distinguishable from original complete AOI and reject malformed input',()=>{
 const records=[r,{...r,id:7,east:22301,seq:0}];
 const b=writeCandidateNear(records);assert.equal(b[0],candidateNearMask|2);
 assert.equal(visitPresenceSnapshot(array(b),()=>assert.fail('legacy must ignore delta')),false);
 assert.deepEqual(new Uint8Array(decodeCandidateNear(array(b))!),new Uint8Array(writeSnapshot(records)));
 assert.equal(decodeCandidateNear(array(b.subarray(0,-1))),undefined);
 assert.equal(decodeCandidateNear(new Uint8Array([candidateNearMask|candidateNearLimit+1]).buffer),undefined);
 assert.throws(()=>writeCandidateNear([r,r]));
 const dup=b.slice();dup.writeUInt16LE(r.id,13);assert.equal(decodeCandidateNear(array(dup)),undefined);
});
