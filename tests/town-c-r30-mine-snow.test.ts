import test from 'node:test';
import assert from 'node:assert/strict';
import {Group,Mesh,BoxGeometry,MeshBasicMaterial,Vector3} from 'three';
import {mountWestCraterRoad} from '../tools/voxel-tavern/town-blockout/town-za22-crater-road';
import {mountUndergroundDomainHost} from '../tools/voxel-tavern/town-blockout/underground-domain-host';
import {createTownUndergroundRuntimeClient} from '../tools/voxel-tavern/town-blockout/town-underground-runtime-client';
import {createTownSnowControls} from '../tools/voxel-tavern/town-blockout/town-snow-controls';
import type {AcceptedWorldDomainFoot} from '../tools/voxel-tavern/town-blockout/world-domain-foot-client';
test('six real dry snow surfaces, accepted gather sites, existing input cadence and no local stock',()=>{
 const parent=new Group();let foot:AcceptedWorldDomainFoot|undefined,now=1000;
 const sent:string[]=[];
 const runtime=createTownUndergroundRuntimeClient({readFoot:()=>foot,now:()=>now,send:frame=>{sent.push(frame);return true}});
 const h=mountUndergroundDomainHost({parent,road:mountWestCraterRoad(260,()=>10.7773),readAcceptedDomainFoot:()=>foot});
 assert.equal(h.kind,'ready');if(h.kind!=='ready'||!h.mineSnow)assert.fail();
 try{
  const snow=h.mineSnow,sites=snow.sites;
  assert.equal(sites.length,6);assert.equal(new Set(sites.map(s=>s.id)).size,6);
  for(const s of sites){
   foot={...s.center,height:s.center.height-.018,domainId:s.domainId,revision:1,version:1,yaw:0};
   assert.equal(h.passageAt(foot.east,foot.north)?.waterDepth,0);
   const origin=new Vector3(foot.east,foot.height+1.65,-foot.north),dir=new Vector3(0,-1,0);
   assert.equal(snow.aimedSite(foot,origin,dir)?.site.id,s.id);
   assert.equal(snow.supportsGather({...foot,east:foot.east+2.1},s.id),false);
   assert.equal(snow.supportsGather({...foot,domainId:'underground/mine-2'},s.id),false);
   assert.equal(snow.aimedSite(foot,origin,new Vector3(0,1,0)),undefined);
   const blocker=new Mesh(new BoxGeometry(.5,.1,.5),new MeshBasicMaterial());
   h.mounted.group.add(blocker);
   blocker.position.copy(h.mounted.group.worldToLocal(origin.clone().addScaledVector(dir,.7)));
   assert.equal(snow.aimedSite(foot,origin,dir),undefined,'an actual first hit blocks the snow source');
   blocker.removeFromParent();blocker.geometry.dispose();blocker.material.dispose();
  }
  const state={domainId:foot!.domainId,domainRevision:1,version:1,playerId:'player',held:'pickaxe',snowCombat:{ammo:0,gatherSiteIds:sites.map(s=>s.id)}};
  assert.equal(runtime.receive({...state,snowCombat:{ammo:51,gatherSiteIds:[]}}),false);
  assert.equal(runtime.receive({...state,snowCombat:{ammo:0,gatherSiteIds:['unregistered']}}),false);
  assert.equal(runtime.receive(state),true);
  const intent={action:'snow-combat',operation:'gather',siteId:sites.at(-1)!.id} as const;
  const throwIntent={action:'snow-combat',operation:'throw',direction:{east:0,north:1,height:0}} as const;
  let fallback=0;
  const control=createTownSnowControls({now:()=>now,canUseSnow:()=>!!runtime.read()?.snowCombat,canGather:()=>true,gather:()=>{runtime.send(intent)},canInteract:()=>false,interact:()=>{fallback++},throwSnowball:()=>{runtime.send(throwIntent)},wallTarget:()=>undefined,placeWall:()=>{fallback++}});
  assert.equal(runtime.send(throwIntent),false);
  control.keyDown('KeyE',false);now+=1000;control.update(.8);control.keyUp('KeyE');
  assert.equal(sent.length,1);assert.deepEqual(JSON.parse(sent[0]!).intent,intent);
  assert.equal(runtime.read()?.snowCombat?.ammo,0,'sending gather cannot create ammo');
  assert.equal(runtime.receive({...state,version:2,snowCombat:{...state.snowCombat,ammo:1}}),true);
  assert.equal(runtime.send({...throwIntent,direction:{east:0,north:2,height:0}}),false);
  control.primary();assert.deepEqual(JSON.parse(sent[1]!).intent,throwIntent);
  assert.equal(runtime.read()?.snowCombat?.ammo,1,'sending throw cannot spend or credit locally');
  assert.equal(runtime.receive({...state,version:3,snowCombat:{...state.snowCombat,ammo:0}}),true);
  assert.equal(runtime.send(throwIntent),false);assert.equal(fallback,0);
  // Touch follows the same authority and never enters the surface wall path.
  control.pressTouch(4);now+=1000;control.update(.8);control.releaseTouch(4);
  assert.equal(sent.length,3);
  runtime.clear();assert.equal(runtime.send(intent),false);
 }finally{h.mounted.dispose()}
});
