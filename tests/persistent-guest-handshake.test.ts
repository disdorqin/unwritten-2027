import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createPersistentGuestHandshake} from '../tools/voxel-tavern/town-blockout/persistent-guest-handshake';
test('concurrent WS/POLL bootstrap shares one credential issuance',async()=>{
 let calls=0,release!:()=>void;const gate=new Promise<void>(r=>release=r);
 const handshake=createPersistentGuestHandshake(async(_url,options)=>{calls++;assert.equal(options?.credentials,'same-origin');assert.equal((options?.headers as Record<string,string>)['x-unwritten-guest'],'1');await gate;return new Response(null,{status:204});});
 const a=handshake.ensure(),b=handshake.ensure();assert.equal(calls,1);release();assert.deepEqual(await Promise.all([a,b]),['persistent','persistent']);
});
test('legacy 404 allowed only before persistent authority, outages never silently downgrade',async()=>{
 let status=404;const handshake=createPersistentGuestHandshake(async()=>new Response(null,{status}));
 assert.equal(await handshake.ensure(),'legacy');status=503;await assert.rejects(handshake.ensure());status=204;assert.equal(await handshake.ensure(),'persistent');status=404;await assert.rejects(handshake.ensure());assert.equal(handshake.mode(),'persistent');
});
test('formal cold connection gets a bounded budget without changing the legacy deadline',async t=>{
 const budgets:number[]=[];
 t.mock.method(AbortSignal,'timeout',(ms:number)=>{budgets.push(ms);return new AbortController().signal;});
 const issue:typeof fetch=async()=>new Response(null,{status:204});
 assert.equal(await createPersistentGuestHandshake(issue,8_000).ensure(),'persistent');
 assert.equal(await createPersistentGuestHandshake(issue).ensure(),'persistent');
 assert.deepEqual(budgets,[8_000,4_000]);
});
