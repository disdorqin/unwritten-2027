import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createGoalBSkyExplorationActivities, buildGoalBSkyActivityStations } from '../tools/voxel-tavern/town-blockout/goal-b-sky-exploration-activities.ts';
import { buildGoalBSkyCityScene } from '../tools/voxel-tavern/town-blockout/goal-b-sky-city-scene.ts';
import { skyCityDistrictPlots } from '../tools/voxel-tavern/town-blockout/sky-city-district.ts';

test('BX02 seed sorting is optional, local, repeatable, proximity- and visibility-gated for keyboard/touch',()=>{
  const activity=createGoalBSkyExplorationActivities(),station=buildGoalBSkyActivityStations();
  const id='sky-city.seed-classification',foot={...station.seedStation};
  try{
    assert.equal(activity.focus(id,{...foot,x:foot.x+20},true,0).reason,'out-of-reach');
    assert.equal(activity.focus(id,foot,false,0).reason,'occluded');
    assert.equal(activity.start(id,'keyboard',1).reason,'not-focused');
    assert.equal((activity.focus(id,foot,true,10) as {state?:string}).state,'focused');
    assert.equal((activity.start(id,'touch',20) as {input?:string}).input,'touch');
    const targets=['grain','herb','flower','grain','herb','flower'];
    targets.forEach((type,index)=>activity.placeSeed(index,type,index%2?'touch':'keyboard',100+index));
    assert.equal(activity.snapshot()[id]?.state,'success');
    assert.equal(activity.snapshot()[id]?.progress,6);
    activity.release(id,'success');
    assert.equal(activity.snapshot()[id]?.state,'idle','release clears the completed session without saving a reward');
    activity.focus(id,foot,true,200);activity.start(id,'keyboard',210);
    assert.equal(activity.placeSeed(0,'flower','keyboard',211).progress,1,'the optional activity can be replayed');
    activity.focus(id,{...foot,x:foot.x+20},true,220);
    assert.equal(activity.snapshot()[id]?.state,'idle','leaving the station releases temporary puzzle state');
  }finally{station.dispose();}
});

test('BX03 star-map calibration is a 3-dial local exercise with retry and 120 s expiry',()=>{
  const activity=createGoalBSkyExplorationActivities(),station=buildGoalBSkyActivityStations();
  const id='sky-city.star-map-calibration',foot={...station.starStation};
  try{
    activity.focus(id,foot,true,0);activity.start(id,'keyboard',5);
    for(const [dial,count] of [[0,2],[1,5],[2,1]] as const)
      for(let i=0;i<count;i++)activity.turnDial(dial,1,'touch',10+i);
    assert.equal(activity.snapshot()[id]?.state,'success');
    activity.release(id,'success');
    activity.focus(id,foot,true,200);activity.start(id,'touch',210);
    assert.equal(activity.turnDial(0,1,'keyboard',120_211).reason,'expired');
    assert.equal(activity.snapshot()[id]?.state,'idle');
    const result=activity.focus(id,foot,true,130_000);
    assert.equal((result as {domainId?:string}).domainId,'sky-city-Y750');
    assert.equal((result as {localOnly?:boolean}).localOnly,true);
    assert.equal('persistent' in result,false);
  }finally{station.dispose();}
});

test('BX02/BX03 stations mount only with the Goal-B candidate full city and dispose with it',()=>{
  const city=buildGoalBSkyCityScene();
  try{
    const seedPlot=skyCityDistrictPlots.find(plot=>plot.use==='seed')!;
    assert.ok(city.activityStations.seedStation.x<seedPlot.x-seedPlot.w/2,'seed tray stays on the walkable approach outside the seed-house footprint');
    assert.ok(city.activityStations.group.getObjectByName('sky-seed-classification-table'));
    assert.ok(city.activityStations.group.getObjectByName('sky-seed-classification-bin-2'));
    assert.equal(city.activityStations.group.parent,city.host.frame);
    city.update({kind:'summit'},0);
    assert.equal(city.activityStations.group.visible,false);
    city.update({kind:'city'},1/60);
    assert.equal(city.activityStations.group.visible,true);
    assert.ok(city.activityStations.group.getObjectByName('sky-seed-sort-card-5'));
    assert.ok(city.activityStations.group.getObjectByName('sky-star-map-dial-2'));
    const consoleTop=city.activityStations.group.getObjectByName('sky-star-map-console-top');
    assert.ok(consoleTop,'the visible dials sit on a real candidate console rather than floating');
    assert.equal(consoleTop.userData.collision,false);
  }finally{city.dispose();}
  assert.equal(city.activityStations.group.children.length,0);
});
