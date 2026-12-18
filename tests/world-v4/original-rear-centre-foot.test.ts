import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {parseCollisionSidecar,toSupportColliders} from '../../src/client/engine/physics/collision-sidecar';
import {SupportIndex} from '../../src/client/engine/physics/support';
import {BODY_RADIUS} from '../../src/client/engine/player/walk-sim';

test('the original rear switchbacks use the same terrain centre as Presence, not the uphill capsule rim',()=>{
 const asset='uw.summit.original-rear-ground.tile-013';
 const pose: NonNullable<Parameters<typeof toSupportColliders>[2]>={position:[300,676,0],rotation:[0,0,0,1],scale:[1,1,1]};
 const raw=parseCollisionSidecar(JSON.parse(readFileSync('public/models/world-v4/legacy/original-rear-ground-r1/tile-013.collision.json','utf8')),asset);
 for(const [id,expected] of [[asset,true],['unrelated-authored-tread',false]] as const){
  const index=new SupportIndex();
  const s=toSupportColliders({...raw,assetId:id},id,pose,{domainId:'summit'});
  for(const p of s.surfaces)index.registerSurface(p);
  for(const [east,north,actual,server] of [[379.8811595132,1128.0456170595,518.3358589549,518.0836454768],[371.8921879111,1131.9922595696,525.4452015607,525.0962112348],[379.749449682,1139.754992228,532.366530508,532.014860204]]){
   const q=(e:number,n:number,rim=false)=>index.query({east:e,north:n,heightH:actual+.43,maxDrop:1.6,domainId:'summit',rim})?.topH;
   assert.ok(Math.abs(q(east,north)!-server)<1e-5);
   const rim=[[0,BODY_RADIUS],[0,-BODY_RADIUS],[BODY_RADIUS,0],[-BODY_RADIUS,0]].map(([e,n])=>q(east+e!,north+n!,true));
   if(expected)assert.ok(rim.every(h=>h===undefined));
   else assert.ok(Math.abs(Math.max(...rim.map(h=>h??-Infinity))-actual)<1e-5);
  }
 }
});
