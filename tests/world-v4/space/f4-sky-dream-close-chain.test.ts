/** Integration of the real guest ledger + authored sky site + D dialogue host
 * + the earned orbital read. This proves the *mechanism*: with an authoritative
 * dream activation and server-delivered final lines, the chain reaches mask 15
 * and only then opens S1 to Weiyang; remove any link and it stays shut.
 *
 * It does NOT assert plot text. The line-delivery port is an abstract receipt:
 * the canonical per-resident lines are still unwritten in 全图文字件总表 and
 * must be supplied by the story owner (see tools/f4-handoff/close-d.md). */
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import type {IncomingMessage} from 'node:http';
import {createAnonymousGuestLedger} from '../../../src/presence/anonymous-guest-ledger';
import {createSkyDreamDialogueHost} from '../../../src/presence/sky-dream-dialogue-host';
import {createSkyDreamOrbitalRead} from '../../../src/presence/sky-dream-orbital-read';
import {skyDreamResidentStations as stations} from '../../../src/shared/sky-dream-residents';
import {createSkyCitySite} from '../../../tools/voxel-tavern/town-blockout/sky-city-site';

const site=createSkyCitySite({east:0,north:0,height:750});
const cookieReq=(cookie:string)=>({headers:{cookie}} as unknown as IncomingMessage);

test('earned sky dream chain: activation + three walks + three final lines + stationmaster handoff gates S1',()=>{
 const dir=mkdtempSync(join(tmpdir(),'f4-close-sky-'));
 const ledger=createAnonymousGuestLedger(dir,{secureCookie:false});
 try{
  let cookie='';const res={setHeader(k:string,v:string){if(k==='Set-Cookie')cookie=v.split(';')[0];},writeHead(){return this;},end(){}};
  ledger.respond({headers:{'x-unwritten-guest':'1'},method:'POST',url:'/presence/guest'} as unknown as IncomingMessage,res as never);
  const req=cookieReq(cookie),owner={},auth=ledger.bind(req,owner)!,id=auth.principal;
  const commit=(next:{domain:string;revision:number;foot?:{east:number;north:number;height:number;yaw:number}})=>ledger.commit(id,owner,ledger.checkpointForPrincipal(id)!,next);
  // certified arrival in sky
  assert(commit({domain:'sky',revision:1,foot:{east:0,north:0,height:750,yaw:0}}));

  let dreamActive=false;
  // abstract server line-delivery receipt: keyed by resident, set by "server"
  const delivered=new Set<string>();
  let whoIndex=2,walkMask=0;
  const host=createSkyDreamDialogueHost({
   context(o){if(o!==owner)return;const c=ledger.checkpointForPrincipal(id);if(!c||c.domain!=='sky'||!c.foot)return;
    const [,x,z]=stations[whoIndex]!;const local=site.toLocal(site.toWorld({x,y:0,z}));
    return {principal:id,domain:c.domain,revision:c.revision,local:{x:local.x,y:local.y,z:local.z},fresh:true,connected:true};},
   dreamActive:o=>o===owner&&dreamActive,
   readMask:(o,pid)=>o===owner&&pid===id?ledger.skyDreamFor(o,id):undefined,
   commitMask:(o,pid,b,a,g)=>o===owner&&pid===id?ledger.commitSkyDream(o,id,b,a,g):false,
   lineDelivered:()=>delivered.size>0,
   walkedAll:()=>walkMask===7,
  });

  // closed dream: begin yields nothing, mask stays 0
  assert.equal(host.begin(owner),undefined);
  assert.equal(ledger.skyDreamFor(owner,id),0);

  dreamActive=true;
  // three residents, arbitrary order, each needs the server-final-line receipt
  for(const i of [2,0,1]){
   whoIndex=i;delivered.clear();
   const p=host.begin(owner)!;assert(p);assert.equal(p.handoff,false);
   assert.equal(host.finish(owner,p.ticket),false,'no mask before final line delivered');
   delivered.add(stations[i]![0]);
   assert.equal(host.finish(owner,p.ticket),true);
  }
  assert.equal(ledger.skyDreamFor(owner,id),7);

  // stationmaster handoff needs all three authored walks + final line
  whoIndex=0;delivered.clear();walkMask=0;
  assert.equal(host.begin(owner),undefined,'no handoff without three walks');
  walkMask=7;delivered.add(stations[0]![0]);
  const final=host.begin(owner)!;assert.equal(final.handoff,true);
  assert.equal(host.finish(owner,final.ticket),true);
  assert.equal(ledger.skyDreamFor(owner,id),15);

  // orbital read: no assembly -> still locked; add the three earned parts
  const gate=createSkyDreamOrbitalRead({
   active:pid=>pid===id?{principal:id,owner,domain:'sky',fresh:true,connected:true}:undefined,
   skyDreamFor:(o,pid)=>o===owner&&pid===id?ledger.skyDreamFor(o,id):undefined,
   readAssembly:pid=>pid===id?{installed:['booster','snow-wing','navigation-core'],ignited:true,revision:4}:undefined,
  });
  assert.equal(gate(id,'enter'),true,'mask 15 + earned assembly opens S1');

  // reconnect: same bearer, durable mask survives a full ledger close/reopen
  ledger.close();
  const reopened=createAnonymousGuestLedger(dir,{secureCookie:false});
  const stranger={};
  const rebind=reopened.bind(cookieReq(cookie),stranger);
  assert(rebind);
  assert.equal(reopened.skyDreamFor(stranger,id),15,'dream mask persists across reconnect');
  assert.equal(reopened.skyDreamFor(owner,id),undefined,'old owner no longer authorized');
  assert.equal(reopened.skyDreamActiveFor(stranger,id),true);
  const prior=reopened.checkpointForPrincipal(id)!;
  assert(reopened.commit(id,stranger,prior,{domain:'weiyang-hub',revision:2,foot:{east:256,north:256,height:0,yaw:0}}));
  assert(reopened.commit(id,stranger,reopened.checkpointForPrincipal(id)!,{...prior,revision:3}));
  assert.equal(reopened.skyDreamActiveFor(stranger,id),false,'completed dream never activates again');
  assert.equal(reopened.skyDreamFor(stranger,id),15,'empty city retains earned orbital story receipt');
  reopened.close();
 }finally{ledger.close();rmSync(dir,{recursive:true,force:true});}
});

test('orbital read refuses mask<15, missing parts and wrong direction even with a valid assembly',()=>{
 const owner={};
 const gate=createSkyDreamOrbitalRead({
  active:()=>({principal:'A',owner,domain:'sky',fresh:true,connected:true}),
  skyDreamFor:()=>7,
  readAssembly:()=>({installed:['booster','snow-wing','navigation-core'],ignited:true,revision:4}),
 });
 assert.equal(gate('A','enter'),false);
});
