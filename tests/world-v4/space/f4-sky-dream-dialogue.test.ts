import {test} from 'node:test';import assert from 'node:assert/strict';
import {createSkyDreamDialogue,validSkyDreamMask} from '../../../src/presence/sky-dream-dialogue';
import {skyDreamResidentStations as stations} from '../../../src/shared/sky-dream-residents';
test('free-order original conversations, separate final line, no remote or replayed credit',()=>{
 const o={},stranger={};let who=2,mask=0,heard=false,walked=false,revision=1,domain='sky';
 const h={scene(owner:object){const [,x,z]=stations[who]!;return {principal:owner===o?'A':'B',revision,dream:true,domain,certified:true,x,y:0,z};},
 read:()=>mask,commit(owner:object,id:string,b:number,a:number,g:()=>boolean){if(owner!==o||id!=='A'||b!==mask||!g())return false;mask=a;return true;},
 finished:()=>heard,walkedAll:()=>walked};
 let auth=createSkyDreamDialogue(h);
 for(const i of [2,0,1]){who=i;heard=false;const p=auth.begin(o)!;assert.equal(p.handoff,false);
 assert.equal(auth.finish(o,p.ticket),false);heard=true;assert.equal(auth.finish(stranger,p.ticket),false);
 domain='town';assert.equal(auth.finish(o,p.ticket),false);domain='sky';assert.equal(auth.finish(o,p.ticket),true);assert.equal(auth.finish(o,p.ticket),false);}
 who=0;assert.equal(mask,7);assert.equal(auth.begin(o),undefined);walked=true;const prior=auth.begin(o)!;revision++;assert.equal(auth.finish(o,prior.ticket),false);
 auth=createSkyDreamDialogue(h);assert.equal(auth.finish(o,prior.ticket),false);const final=auth.begin(o)!;assert.equal(final.handoff,true);
 assert.equal(auth.finish(o,final.ticket),true);assert.equal(mask,15);assert.equal(auth.begin(o),undefined);assert.equal(validSkyDreamMask(8),false);
});
