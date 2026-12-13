import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createSkyDreamDialogueHost,parseSkyDreamDialogueIntent} from '../../../src/presence/sky-dream-dialogue-host';
import {skyDreamResidentStations as stations} from '../../../src/shared/sky-dream-residents';

test('dialogue wire accepts only well-formed begin/finish/cancel',()=>{
 assert.deepEqual(parseSkyDreamDialogueIntent({action:'begin'}),{action:'begin'});
 assert.deepEqual(parseSkyDreamDialogueIntent({action:'cancel'}),{action:'cancel'});
 const t={};assert.deepEqual(parseSkyDreamDialogueIntent({action:'finish',ticket:t}),{action:'finish',ticket:t});
 for(const bad of [null,{}, {action:'begin',x:1},{action:'finish',ticket:3},{action:'finish'},{action:'wat'}])
  assert.equal(parseSkyDreamDialogueIntent(bad),undefined);
});

test('host stays shut until one-time dream active; final line and three walks gate the handoff',()=>{
 const o={},stranger={};let active=false,who=2,mask=0,delivered=false,walked=false,revision=1,domain='sky',fresh=true,connected=true;
 const local0={x:0,y:0,z:0};
 const h={
  context(owner:object){const [,x,z]=stations[who]!;return owner===o?{principal:'A',domain,revision,local:{x,y:0,z},fresh,connected}:{principal:'B',domain,revision,local:local0,fresh,connected};},
  dreamActive:(owner:object)=>owner===o&&active,
  readMask:(_owner:object,id:string)=>id==='A'?mask:undefined,
  commitMask(_owner:object,id:string,b:number,a:number,g:()=>boolean){if(id!=='A'||b!==mask||!g())return false;mask=a;return true;},
  lineDelivered:(owner:object)=>owner===o&&delivered,
  walkedAll:(_owner:object,id:string)=>id==='A'&&walked,
 };
 const auth=createSkyDreamDialogueHost(h);
 // closed dream: no conversation at all
 assert.equal(auth.begin(o),undefined);
 active=true;
 // free-order conversations, but no mask without the server-delivered final line
 for(const i of [2,0,1]){
  who=i;delivered=false;
  const p=auth.begin(o)!;assert(p);assert.equal(p.handoff,false);
  assert.equal(auth.finish(o,p.ticket),false);
  delivered=true;
  assert.equal(auth.finish(stranger,p.ticket),false);
  fresh=false;assert.equal(auth.finish(o,p.ticket),false);fresh=true;
  domain='town';assert.equal(auth.finish(o,p.ticket),false);domain='sky';
  revision++;assert.equal(auth.finish(o,p.ticket),false);revision=1;
  assert.equal(auth.finish(o,p.ticket),true);
 }
 assert.equal(mask,7);
 // stationmaster already told her story (mask bit set); without the three
 // authored walks there is no new handoff conversation at all.
 who=0;walked=false;delivered=true;
 assert.equal(auth.begin(o),undefined);
 walked=true;
 const final=auth.begin(o)!;assert.equal(final.handoff,true);
 assert.equal(auth.finish(o,final.ticket),true);
 assert.equal(mask,15);
 assert.equal(auth.begin(o),undefined);
 // closing the dream revokes
 active=false;assert.equal(auth.begin(o),undefined);
});

test('mask validator rejects forged partial/overflow values',()=>{
 const auth=createSkyDreamDialogueHost({
  context:()=>undefined,dreamActive:()=>false,readMask:()=>undefined,commitMask:()=>false,lineDelivered:()=>false,walkedAll:()=>false,
 });
 for(const bad of [-1,8,9,14,16,1.5,NaN])assert.equal(auth.validMask(bad),false);
 for(const ok of [0,1,2,3,4,5,6,7,15])assert.equal(auth.validMask(ok),true);
});
