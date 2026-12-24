import {test} from 'node:test';
import assert from 'node:assert/strict';
import {retryablePollEvents} from '../tools/voxel-tavern/town-blockout/town-presence-poll';
test('native pressure and dock mutations never replay after ambiguous lost HTTP response',()=>{
 const kinds=['d07-joint-action','d07-service-action','d09-expedition-action','d09-fleet-action','ice-palace-rite','ice-palace-puzzle-action','space-mission-seat','space-mission-depart'];
 const events=kinds.map(kind=>JSON.stringify({type:'event',kind,domainRevision:7,intent:{expectedRevision:2}}));
 assert.deepEqual(retryablePollEvents([...events,'chat']),['chat']);
});
