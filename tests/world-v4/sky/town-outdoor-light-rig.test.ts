import assert from 'node:assert/strict';
import {test} from 'node:test';
import {townNightWeatherAt,townNightWeatherDayMs} from '../../../src/shared/town-night-weather-cycle';
import {domainLightRig,mixTownWhiteout,outdoorLightLevels} from '../../../src/client/engine/world/town-environment-host';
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
 for(const d of ['west','mountain','underground/mine','summit','sky']){
  const rig=domainLightRig(d,t,dawn)!;
  assert.equal(rig.ambientIntensity,sky.ambientIntensity*sky.exposure);
  assert.deepEqual(rig.sunDirection,sky.sunDirection);
  assert.equal(domainLightRig(d,t,undefined),undefined);
 }
 assert.equal(domainLightRig('town',t,dawn),undefined);
 assert.equal(domainLightRig('other',t,dawn),undefined);
 assert.deepEqual(domainLightRig('weiyang-hub',t,undefined)?.sunDirection,[12,24,8]);
});

test('whiteout matches the original Three working-space blend',()=>{
 const blends=[0,.35,.5,.7,.85,1];
 // Golden bytes from Three Color(from).lerp(Color(0xd8e2e9), blend).getHex().
 const golden=[
  [0x081128,[0x081128,0x878e95,0x9fa6ad,0xb8c1c8,0xc9d2d9,0xd8e2e9]],
  [0x193a64,[0x193a64,0x8893a3,0x9faab7,0xb9c3cd,0xc9d3db,0xd8e2e9]],
  [0x80b1cd,[0x80b1cd,0xa6c4d7,0xb3cbdc,0xc3d5e1,0xcedce5,0xd8e2e9]],
  [0xffffff,[0xffffff,0xf2f5f8,0xedf1f4,0xe5ebf0,0xdee7ec,0xd8e2e9]],
  [0x000000,[0x000000,0x878d91,0x9ea6ab,0xb8c1c7,0xc9d2d9,0xd8e2e9]],
 ] as const;
 for(const [from,colors] of golden)
  assert.deepEqual(blends.map(blend=>mixTownWhiteout(from,blend)),colors);
});
