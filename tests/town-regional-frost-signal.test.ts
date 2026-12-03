import assert from 'node:assert/strict';
import test from 'node:test';
import {regionalWeatherFrostScale} from '../tools/voxel-tavern/town-blockout/town-night-a-summit-weather-field';
import {createFrostTracker} from '../tools/voxel-tavern/town-blockout/town-frost';
import type {TownOutdoorWeather} from '../src/shared/town-outdoor-weather';

const report=(weather:TownOutdoorWeather)=>({weather,startedAt:0,nextChangeAt:6e4,windEast:1,windNorth:0,windStrength:.8});
test('storm exposure follows actual local severity; shelter and ceremony retain original behavior',()=>{
  assert.equal(regionalWeatherFrostScale(report('clear-snow'),1,false,true),1);
  assert.equal(regionalWeatherFrostScale(report('wind'),1,false,true),1.5);
  assert.equal(regionalWeatherFrostScale(report('whiteout'),1,false,true),2);
  assert.equal(regionalWeatherFrostScale(report('whiteout'),.25,false,true),1.25);
  for(const noStorm of [
    regionalWeatherFrostScale(report('whiteout'),1,true,true),
    regionalWeatherFrostScale(report('whiteout'),1,false,false),
    regionalWeatherFrostScale(report('whiteout'),NaN,false,true),
    regionalWeatherFrostScale(undefined,1,false,true),
  ])assert.equal(noStorm,1);
});

test('on the same deep snow a whiteout advances chill and slowdown sooner; a sled stays exempt',()=>{
  const cold=(weather:TownOutdoorWeather,sled=false)=>{
    const tracker=createFrostTracker();
    tracker.setExposure(3,.8,'dark-snow',false,regionalWeatherFrostScale(report(weather),1,false,true),sled);
    tracker.update(65);
    return tracker;
  };
  const light=cold('clear-snow'), storm=cold('whiteout'),sled=cold('whiteout',true);
  assert.ok(storm.exposure()>light.exposure());
  assert.ok(storm.walkingScale()<light.walkingScale());
  assert.equal(sled.exposure(),0);
  assert.equal(sled.walkingScale(),1);
});
