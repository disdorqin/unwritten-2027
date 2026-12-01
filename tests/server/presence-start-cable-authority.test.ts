import assert from 'node:assert/strict';
import {test} from 'node:test';
import {startPresence} from '../../src/presence/start.js';

test('production start refuses a cable resolver beside legacy room authorities',async()=>{
 const before=process.env.PRESENCE_UNIFIED_DOMAINS;
 delete process.env.PRESENCE_UNIFIED_DOMAINS;
 try{
  await assert.rejects(()=>startPresence(undefined,undefined,{
   resolveCableRideRequest:()=>({kind:'rejected',reason:'test-only'}),
  }),/single unified Presence authority/);
 }finally{
  if(before===undefined)delete process.env.PRESENCE_UNIFIED_DOMAINS;
  else process.env.PRESENCE_UNIFIED_DOMAINS=before;
 }
});
