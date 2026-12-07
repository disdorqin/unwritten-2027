import assert from 'node:assert/strict';
import {test} from 'node:test';
import {shouldPublishSnapshot} from '../../src/presence/snapshot-publication';

test('identical full snapshots wait for the bounded heartbeat; first, changed, forced and reset send immediately',()=>{
 const a={at:100,payload:'{"revision":0,"state":"origin"}'};
 assert.equal(shouldPublishSnapshot(undefined,a.payload,100,2000),true);
 assert.equal(shouldPublishSnapshot(a,a.payload,1100,2000),false);
 assert.equal(shouldPublishSnapshot(a,a.payload,2099,2000),false);
 assert.equal(shouldPublishSnapshot(a,a.payload,2100,2000),true);
 assert.equal(shouldPublishSnapshot(a,'{"revision":1,"state":"origin"}',1100,2000),true);
 assert.equal(shouldPublishSnapshot(a,'{"revision":0,"state":"held"}',1100,2000),true);
 assert.equal(shouldPublishSnapshot(a,a.payload,1100,2000,true),true);
 assert.equal(shouldPublishSnapshot(a,a.payload,99,2000),true);
});
