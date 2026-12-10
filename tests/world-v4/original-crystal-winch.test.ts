import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {createHash} from 'node:crypto';import test from 'node:test';
import {nearMineWinch,readMineGate,mineWinchArt} from '../../src/shared/original-crystal-winch';
import {loadOriginalFirstBed} from '../../src/client/engine/world/original-first-bed-intake';
import {createWestCraterStatic} from '../../src/server/west-crater-static';
import {exactPinnedJson} from '../../src/server/c-p01-pinned-json.mjs';
import {originalReturnRoomPin} from '../../src/client/engine/physics/original-return-room';
import {loadOriginalLowerReturn} from '../../src/client/engine/world/original-lower-return-intake';
const frame={east:26.310951532507644,north:158.38991400343332,height:-90.936,yaw:4.504772120660682,domainId:'underground/crystal'};
test('gate projection only accepts the original signed stage/revision and mine-side view',()=>{
 for(const [revision,stage]of ['closed','ajar','open'].entries()){const crystal={revision,stage,lightBudget:0,frame};
 assert.equal(readMineGate({crystal}),stage);assert.equal(readMineGate({crystal:{...crystal,revision:revision+1}}),undefined);assert.equal(readMineGate({crystal:{...crystal,lightBudget:2}}),undefined);assert.equal(readMineGate({crystal:{...crystal,frame:{...frame,east:frame.east+1}}}),undefined);}
});
test('visible original machinery is byte-pinned and ordinary cell near native switch makes interaction reachable',async()=>{
 const http=await createWestCraterStatic('public/models');
 const get=async(u:string)=>{const path=u.split('?')[0]!;if(path.endsWith('/room-policy.json'))return Uint8Array.from(exactPinnedJson(readFileSync('assets-source/world-v4/legacy/runtime/c-original-return-room-policy-r1.json'),originalReturnRoomPin.sha256,originalReturnRoomPin.bytes)).buffer;const asset=await http.read(path);assert(asset,path);return Uint8Array.from(asset.bytes).buffer;};
 const signal=new AbortController().signal,bed=await loadOriginalFirstBed(signal,get),mine=await loadOriginalLowerReturn(signal,[...bed.sourceGridSurfaces.values()][0]!,get),chunk=mine.registry.chunks.find(c=>c.chunkId==='original-lower-return-mine-cut')!;
 assert.ok(chunk.instances.some(i=>i.instanceId==='original-crystal-gate-winch.scene'));const vis=Buffer.from(await get(mineWinchArt.uri));assert.equal(vis.length,mineWinchArt.bytes);assert.equal(createHash('sha256').update(vis).digest('hex'),mineWinchArt.sha256);
 const east=14.078987416697142,north=158.9813611666861,height=-91,yaw=Math.atan2(13.66196798073382-east,158.88792515486927-north);assert.equal(mine.sourceGridSurfaces.get(chunk.chunkId)?.sample(east,north)?.heightH,height);
 assert.ok(nearMineWinch({east,north,height,yaw}));for(const p of [{east,north:north+1,height,yaw},{east,north,height:height+.31,yaw},{east,north,height,yaw:yaw+Math.PI}])assert.ok(!nearMineWinch(p));
});
