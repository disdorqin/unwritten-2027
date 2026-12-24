import {test} from 'node:test';
import assert from 'node:assert/strict';
import {d07ServiceAOPins,d07ServiceAtomicMountLimit,exactD07ServiceAOClosure} from '../../../src/client/engine/assets/d07-service-ao';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
test('verified 4K AO family alone has bounded one-at-a-time clone ceiling',async()=>{
 for(const p of d07ServiceAOPins){const bytes=await readFile('public'+p.uri);assert.equal(bytes.length,p.bytes);assert.equal(createHash('sha256').update(bytes).digest('hex'),p.sha256);}
 const closure=[d07ServiceAOPins[0]!,d07ServiceAOPins.at(-1)!];
 assert(exactD07ServiceAOClosure(closure));
 assert.equal(d07ServiceAtomicMountLimit('d07-service:exact',closure),96*1024*1024);
 assert.equal(d07ServiceAtomicMountLimit('rest-of-game',closure),80*1024*1024);
 assert.equal(d07ServiceAtomicMountLimit('d07-service:fake',[{...closure[0],sha256:'a'.repeat(64)},closure[1]]),80*1024*1024);
 assert(!exactD07ServiceAOClosure([...closure,closure[1]]));
});
