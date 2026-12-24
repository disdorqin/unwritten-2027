/** Exact original S only; counting deterministic support calls, not FPS. */
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {SupportIndex} from '../../src/client/engine/physics/support';
import {parseCollisionSidecar,toSupportColliders} from '../../src/client/engine/physics/collision-sidecar';
import {verifyOriginalSkyCorePolicy,leaseOriginalSkyCoreSupport} from '../../src/client/engine/physics/original-sky-core';
import {originalOfficeWireFoot} from '../../src/client/engine/network/original-office-wire-foot';
import {originalSkyWireFoot} from '../../src/client/engine/network/original-sky-wire-foot';
import {exactPinnedJson} from '../../src/server/c-p01-pinned-json.mjs';

test('nearest legal original office and sky wire cells require one candidate collision check, not four',async()=>{
 const office=new SupportIndex(),sky=new SupportIndex();
 const base='public/models/world-v4/legacy/original-town-office-r1/';
 const chunk=JSON.parse(readFileSync(base+'registry.json','utf8')).chunks[0],i=chunk.instances[0];
 const s=toSupportColliders(parseCollisionSidecar(JSON.parse(readFileSync(base+'office.collision.json','utf8')),i.assetId),i.instanceId,i.transform,{domainId:'town'});
 for(const c of [...s.floors,...s.blockers])office.insert({...c,chunkId:chunk.chunkId});
 const bytes=exactPinnedJson(readFileSync('assets-source/world-v4/legacy/runtime/c-original-sky-core-policy-r1.json'),'b284f9bb63b03c0d9c37984ea71075b1b09bfdb2cab89d7da92ae369414ab9d5',39958);
 const p=await verifyOriginalSkyCorePolicy(Uint8Array.from(bytes).buffer);
 const release=leaseOriginalSkyCoreSupport(sky,p,'sky','nearest-wire-test');
 try{
  let officeChecks=0,skyChecks=0;
  const ob=office.bodyBlocked.bind(office),sb=sky.bodyBlocked.bind(sky);
  office.bodyBlocked=q=>{officeChecks++;return ob(q)};
  sky.bodyBlocked=q=>{skyChecks++;return sb(q)};
  for(let j=0;j<100;j++){
   const offset=[.001,.002,.003,.004,.006,.007][j%6]!;
   const a=originalOfficeWireFoot({east:195.75+offset,north:232.3+offset,height:9},office);
   assert(a.original&&a.foot);assert.equal(a.foot.height,9);
   assert.equal(a.foot.east,Math.round((195.75+offset)*100)/100);
   assert.equal(a.foot.north,Math.round((232.3+offset)*100)/100);
   const b=originalSkyWireFoot({east:-14+offset,north:-37+offset,height:750},sky);
   assert(b.original&&b.foot);assert.equal(b.foot.height,750);
   assert(Math.abs(b.foot.east-(Math.round((-14+offset+320)/1.25*100)/100*1.25 - 320))<1e-9);
   assert(Math.abs(b.foot.north-Math.round((-37+offset)*100)/100)<1e-9);
  }
  assert.equal(officeChecks,200);assert.equal(skyChecks,100);
  const gate={east:0,north:36.75,height:763.8};
  assert.deepEqual(originalSkyWireFoot(gate,sky),{original:true,foot:undefined});
  console.log('D_WIRE_NEAREST_FIRST '+JSON.stringify({samplesPerOwner:100,officeBodyQueries:officeChecks,officePreviousExhaustive:500,skyBodyQueries:100,skyPreviousExhaustive:400,source:'actual original S',scope:'legal interior query count, not full frame speed'}));
 }finally{release()}
});
