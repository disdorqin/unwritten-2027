import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createOriginalExpeditionReleaseRead} from '../../src/presence/original-expedition-release';
const hub='weiyang-hub',red='alien-red-landing',garden='alien-garden-dome',owner='test-owner';
const options={hub,known:[red,garden],victory:(principal:string)=>principal===owner};
test('formal destinations default closed even after an earned victory; only the original earned return is preserved',()=>{
 const allowed=createOriginalExpeditionReleaseRead(options);
 for(const room of options.known){assert.equal(allowed(owner,hub,room),false);assert.equal(allowed(owner,room,hub),true);assert.equal(allowed('other',room,hub),false);}
 assert.equal(allowed(owner,hub,'town'),false);assert.equal(allowed(owner,red,garden),false);
});
test('explicit release only permits a known selected room and does not replace real victory',()=>{
 const set=new Set([red,'unknown']),allowed=createOriginalExpeditionReleaseRead({...options,released:set});
 set.add(garden);assert.equal(allowed(owner,hub,red),true);assert.equal(allowed(owner,hub,garden),false);assert.equal(allowed(owner,hub,'unknown'),false);
 assert.equal(allowed('other',hub,red),false);
 assert.equal(createOriginalExpeditionReleaseRead({...options,released:[red],victory(){throw Error('receipt unavailable');}})(owner,hub,red),false);
});
