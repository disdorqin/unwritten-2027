import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mixTownSkyColor,townNightWeatherAt,townNightWeatherDayMs} from '../../../src/shared/town-night-weather-cycle';
import {Application,Entity,NullGraphicsDevice,FOG_LINEAR} from 'playcanvas';
import {townOutdoorWeatherAt} from '../../../src/presence/town-outdoor-weather';
import {sampleSouthRegionalWeather} from '../../../tools/voxel-tavern/town-blockout/town-night-a-summit-weather-field';
import {createTownEnvironmentHost,domainLightRig,outdoorLightLevels,sampleSummitAtmosphere,sampleTownEnvironment} from '../../../src/client/engine/world/town-environment-host';
test('day/night retains original tint, continuous key and readable ambient instead of compounded darkness',()=>{
 const dawn=Date.UTC(2026,0,1);
 const levels=(phase:number)=>{const s=townNightWeatherAt(dawn+phase*townNightWeatherDayMs,dawn);return outdoorLightLevels({...s,ambientIntensity:s.ambientIntensity*s.exposure,sunIntensity:s.sunIntensity*s.exposure});};
 const night=levels(.9),day=levels(.3);
 assert(night.ambient.r>.25&&night.ambient.g>.35&&night.ambient.b>.5);
 assert(day.ambient.r>.8&&day.ambient.b>.9);
 assert(night.intensity>.4&&day.intensity>night.intensity);
 for(let i=0;i<1000;i++){
  const a=levels(i/1000),b=levels((i+1)/1000);
  assert([a.ambient.r,a.ambient.g,a.ambient.b,a.intensity].every(Number.isFinite));
  assert(Math.abs(a.intensity-b.intensity)<.02);
  assert(Math.abs(a.ambient.r-b.ambient.r)<.02);
 }
});

test('original shared domains keep the synchronized key, not town snow or a fabricated clock',()=>{
 const dawn=Date.UTC(2026,5,1),t=dawn+.8*townNightWeatherDayMs;
 const sky=townNightWeatherAt(t,dawn);
 for(const d of ['town','west','mountain','underground/mine','summit','sky']){
  const rig=domainLightRig(d,t,dawn)!;
  assert.equal(rig.ambientIntensity,sky.ambientIntensity*sky.exposure);
  assert.deepEqual(rig.sunDirection,sky.sunDirection);
  assert.equal(domainLightRig(d,t,undefined),undefined);
 }
 assert.equal(domainLightRig('other',t,dawn),undefined);
 assert.deepEqual(domainLightRig('weiyang-hub',t,undefined)?.sunDirection,[12,24,8]);
});

test('lightweight summit weather agrees with original assembly at both sides and the shared entrance',()=>{
 const dawnEpoch=Date.UTC(2026,5,1);
 for(const phase of [.15,.5,.82]){
  const epochMs=dawnEpoch+phase*townNightWeatherDayMs,env={epochMs,dawnEpoch,weather:townOutdoorWeatherAt(epochMs,dawnEpoch),night:undefined,warning:undefined};
  const sky=townNightWeatherAt(epochMs,dawnEpoch);
  for(const [east,north,height] of [[300,650,347],[300,676,347],[-798,1100,440],[1398,1100,440],[400,2463,490],[876,1778,567],[332,1669,800]]){
   const {weather}=sampleSouthRegionalWeather(env.weather,east,north,height,true),actual=sampleSummitAtmosphere(env,{east,north,height})!;
   const tint=weather.skyColor ? .35+.5*weather.severity : 0,far=Math.max(.1,weather.fogFar*sky.fogFarScale);
   assert.deepEqual(actual,{skyColor:mixTownSkyColor(sky.skyColor,0xd8e2e9,tint),fogColor:mixTownSkyColor(sky.fogColor,0xd8e2e9,tint),
    fogNear:Math.min(far-.05,Math.max(0,weather.fogNear*sky.fogNearScale)),fogFar:far});
  }
 }
});

test('original calendar preserves a single authoritative key through the ceremony without carrying regional weather into rooms',()=>{
 const canvas={id:'ceremony-light-test',width:64,height:64,style:{},addEventListener(){},removeEventListener(){},getBoundingClientRect(){return {width:64,height:64,left:0,top:0}}} as unknown as HTMLCanvasElement;
 const app=new Application(canvas,{graphicsDevice:new NullGraphicsDevice(canvas)});
 const camera=new Entity('main-camera');camera.addComponent('camera');app.root.addChild(camera);
 const originalClear=camera.camera!.clearColor.clone(),originalFog=app.scene.fog.type;
 const host=createTownEnvironmentHost(app,camera),key=app.root.findByName('original-town-directional-key');
 assert(key instanceof Entity&&key.light);
 const foot={east:223,north:180,height:12},midnight=Date.parse('2027-01-01T00:00:00+08:00');
 const dawn=midnight-6.4e6;
 const env=(epochMs:number)=>({epochMs,dawnEpoch:dawn,weather:townOutdoorWeatherAt(epochMs,dawn),night:undefined,warning:undefined});
 const timeline=[
  ['2026-12-30T23:59:59',1,true],['2026-12-31T00:00:00',1,false],['2026-12-31T19:59:50',1,false],
  ['2026-12-31T20:00:00',1,false],['2026-12-31T21:30:00',1,false],['2026-12-31T23:00:00',1,false],
  ['2026-12-31T23:50:00',.6,false],['2026-12-31T23:59:49',.6,false],['2026-12-31T23:59:50',.3,false],
  ['2026-12-31T23:59:59',.3,false],['2027-01-01T00:00:00',1,false],['2027-01-01T00:00:30',1,false],
  ['2027-01-01T00:59:59',1,false],['2027-01-01T01:00:00',1,true],
 ] as const;
 try{
  for(const [at,dim,regional] of timeline){
   const epoch=Date.parse(at+'+08:00'),sky=townNightWeatherAt(epoch,dawn);
   host.apply(env(epoch),'town',foot,true);
   assert.equal(key.enabled,true,at+' should retain the sky key');
   assert(Math.abs(key.light!.intensity-sky.sunIntensity*sky.exposure*dim*.72)<1e-12,at+' original dim exactly once');
   assert.equal(!!host.current(),regional,at+' regional weather is still gated');
   const shared=domainLightRig('summit',epoch,dawn)!;
   assert.equal(shared.sunIntensity,sky.sunIntensity*(sky.exposure*dim));
   assert.equal(shared.ambientIntensity,sky.ambientIntensity*(sky.exposure*dim));
  }
  const scene=env(midnight-1000);
  host.apply(scene,'town',foot,true);assert.notDeepEqual(camera.camera!.clearColor,originalClear);
  host.apply(scene,'west',foot,true,'closed-west-workshop');assert.equal(key.enabled,true);
  assert.deepEqual(camera.camera!.clearColor,originalClear,'outdoor sky never follows the guest into a closed west room');
  const skySample=townNightWeatherAt(scene.epochMs,dawn),hex=(c:{r:number;g:number;b:number})=>Math.round(c.r*255)*65536+Math.round(c.g*255)*256+Math.round(c.b*255);
  for(const phase of [.25,.82]){
   const ordinaryDawn=Date.UTC(2026,5,1),epochMs=ordinaryDawn+phase*townNightWeatherDayMs;
   const summit={...env(epochMs),dawnEpoch:ordinaryDawn,weather:townOutdoorWeatherAt(epochMs,ordinaryDawn)};
   const expected=townNightWeatherAt(epochMs,ordinaryDawn);
   const place={east:876,north:1778,height:567};
   host.apply({...summit,weather:undefined},'summit',place,true);
   assert.equal(hex(camera.camera!.clearColor),expected.skyColor,'original summit baseline when regional weather is missing');
   assert.deepEqual([app.scene.fog.start,app.scene.fog.end],[170*expected.fogNearScale,1400*expected.fogFarScale]);
   host.apply(summit,'summit',place,true);
   const {weather}=sampleSouthRegionalWeather(summit.weather,place.east,place.north,place.height,true);
   const blend=weather.skyColor?.length ? .35+.5*weather.severity : 0,fogFar=Math.max(.1,weather.fogFar*expected.fogFarScale);
   assert.equal(hex(camera.camera!.clearColor),mixTownSkyColor(expected.skyColor,0xd8e2e9,blend));
   assert.equal(hex(app.scene.fog.color),mixTownSkyColor(expected.fogColor,0xd8e2e9,blend));
   assert.equal(app.scene.fog.type,FOG_LINEAR);
   assert.deepEqual([app.scene.fog.start,app.scene.fog.end],[Math.min(fogFar-.05,Math.max(0,weather.fogNear*expected.fogNearScale)),fogFar]);
   assert.equal(host.current(),undefined,'summit baseline does not activate town regional snow');
   host.apply(summit,'summit',{east:876,north:1778,height:567},true,'indoor-ridge-room');
   assert.deepEqual(camera.camera!.clearColor,originalClear);assert.equal(app.scene.fog.type,originalFog);
  }
  const ridgeFoot={east:306,north:659,height:347},ridgeDawn=Date.UTC(2026,5,1);
  for(const phase of [.2,.82]){
   const epochMs=ridgeDawn+phase*townNightWeatherDayMs,ridge={...env(epochMs),dawnEpoch:ridgeDawn,weather:townOutdoorWeatherAt(epochMs,ridgeDawn)};
   const source=sampleTownEnvironment(ridge,'town',ridgeFoot,true);
   assert.ok(source);
   host.apply(ridge,'mountain',ridgeFoot,true);
   assert.equal(hex(camera.camera!.clearColor),source.skyColor,'original front ridge shares the active town sky');
   assert.equal(hex(app.scene.fog.color),source.fogColor);
   assert.deepEqual([app.scene.fog.start,app.scene.fog.end],[source.fogNear,source.fogFar]);
   assert.equal(host.current(),undefined,'ridge does not write town ground snow');
   host.apply(ridge,'mountain',ridgeFoot,true,'locked-room');assert.deepEqual(camera.camera!.clearColor,originalClear);
  }
  const craterFoot={east:-124.9,north:178.9,height:-24.22};
  for(const phase of [.2,.82]){
   const epochMs=ridgeDawn+phase*townNightWeatherDayMs,west={...env(epochMs),dawnEpoch:ridgeDawn,weather:townOutdoorWeatherAt(epochMs,ridgeDawn)};
   const source=sampleTownEnvironment(west,'town',craterFoot,true);
   assert.ok(source);
   host.apply(west,'west',craterFoot,true);
   assert.equal(hex(camera.camera!.clearColor),source.skyColor,'the original crater is an outdoor view in the shared main scene');
   assert.equal(hex(app.scene.fog.color),source.fogColor);
   assert.deepEqual([app.scene.fog.start,app.scene.fog.end],[source.fogNear,source.fogFar]);
   assert.equal(host.current(),undefined,'crater does not run the town snow controller');
   host.apply(west,'underground/mine',craterFoot,true);
   assert.deepEqual(camera.camera!.clearColor,originalClear);
   assert.equal(app.scene.fog.type,originalFog);
  }
  host.apply(scene,'sky',{...foot,height:750},true);
  assert.equal(hex(camera.camera!.clearColor),skySample.skyColor);
  assert.equal(hex(app.scene.fog.color),skySample.fogColor);
  assert.equal(app.scene.fog.type,FOG_LINEAR);
  assert.deepEqual([app.scene.fog.start,app.scene.fog.end],[360,1300]);
  assert.equal(host.current(),undefined,'sky does not claim town snow/weather');
  host.apply(scene,'town',foot,true);assert.equal(app.scene.fog.type,originalFog,'sky fog does not follow into the ceremony');
  host.apply(scene,'sky',{...foot,height:750},true);
  host.apply(scene,'underground/mine',foot,true);assert.deepEqual(camera.camera!.clearColor,originalClear);
  assert.equal(app.scene.fog.type,originalFog,'sky fog does not follow into the mine');
  for(const phase of [.30,.78]){
   const epochMs=ridgeDawn+phase*townNightWeatherDayMs,dayNight={...env(epochMs),dawnEpoch:ridgeDawn,weather:townOutdoorWeatherAt(epochMs,ridgeDawn)};
   host.apply(dayNight,'town',foot,true);
   const outsideAmbient=app.scene.ambientLight.clone(),outsideIntensity:number=key.light!.intensity,outsideDirection=key.getRotation().clone();
   host.apply(dayNight,'town',{east:159,north:227,height:16.9},true,'tavern');
   assert.equal(key.enabled,true,'original indoor global sky key remains active');
   assert.equal(host.current(),undefined,'do not apply regional snow in the room');
   assert.equal(app.scene.fog.type,originalFog,'do not carry regional fog range into a room');
   assert.deepEqual(app.scene.ambientLight,outsideAmbient);
   assert.equal(key.light!.intensity,outsideIntensity);
   assert.deepEqual(key.getRotation(),outsideDirection);
   assert.equal(hex(camera.camera!.clearColor),townNightWeatherAt(epochMs,ridgeDawn).skyColor);
  }
  host.apply(scene,'town',foot,true,'tavern');assert.equal(key.enabled,true,'interior retains ceremony dimmed global light');
  host.apply(scene,'town',foot,false);assert.equal(key.enabled,false,'owner not ready');
  host.apply(scene,'town',{...foot,east:NaN},true);assert.equal(key.enabled,false,'invalid position');
  host.apply({...scene,weather:undefined},'town',foot,true);assert.equal(key.enabled,true,'global clock is independent of a missing regional weather snapshot');assert.equal(host.current(),undefined);
  host.apply({...scene,weather:{...scene.weather,nextChangeAt:scene.epochMs}},'town',foot,true);assert.equal(key.enabled,true,'global clock is independent of expired regional weather');assert.equal(host.current(),undefined);
  host.apply({...scene,dawnEpoch:NaN},'town',foot,true);assert.equal(key.enabled,false,'invalid clock anchor');
  host.apply(scene,'unknown-domain',foot,true);assert.equal(key.enabled,false,'unreviewed domain');
  assert.equal(domainLightRig('summit',NaN,dawn),undefined);
 }finally{host.destroy();app.destroy();}
});
