import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {createHash} from 'node:crypto';
import {readOriginalSnake} from '../../src/client/engine/world/original-r30-snake';
import * as pins from '../../src/shared/original-workface-pins';
const living={id:'mine1/90-D-01/1',species:'rock-snake',at:{east:12.78739738161984,north:166.9615814682855},phase:'rest',remainingHits:1};
const snap=(actors:unknown[],held='pickaxe')=>({encounters:{actors},held});
test('only the exact original rock snake and genuine held-tool state are presented',()=>{
 const head=readOriginalSnake(snap([living]));
 assert.equal(head?.hits,1);assert.equal(head?.pickaxe,true);
 assert.equal(readOriginalSnake(snap([living],'empty'))?.pickaxe,false);
 assert.equal(readOriginalSnake(snap([...Array(2).fill(living)])),undefined);
 assert.equal(readOriginalSnake(snap([{...living,species:'snow-clump'}])),undefined);
 assert.equal(readOriginalSnake(snap([{...living,at:{east:40,north:100}}])),undefined);
 assert.equal(readOriginalSnake(snap([{...living,id:'mine1/90-D-01/2'}])),undefined);
});
test('defeated is a precise server assertion, not a prediction from rendered actors',()=>{
 assert.equal(readOriginalSnake(snap([{...living,phase:'defeated',remainingHits:0}]))?.phase,'defeated');
 assert.equal(readOriginalSnake(snap([{...living,phase:'defeated'}])),undefined);
 assert.equal(readOriginalSnake(snap([{...living,remainingHits:0}])),undefined);
 assert.equal(readOriginalSnake(snap([{...living,remainingHits:2}])),undefined);
});
test('the two art bytes and revised conservative sidecar exactly match their declared pins',()=>{
 for(const p of [pins.originalSnakeVisual,pins.originalSnakePose,pins.waterlineSupport]){
  const b=readFileSync(new URL('../../public'+p.uri,import.meta.url));assert.equal(b.length,p.bytes);assert.equal(createHash('sha256').update(b).digest('hex'),p.sha256);
 }
});
