import assert from 'node:assert/strict';
import {test} from 'node:test';
import {townNightWeatherAt,townNightWeatherDayMs} from '../../../src/shared/town-night-weather-cycle';
import {domainLightRig,outdoorLightLevels} from '../../../src/client/engine/world/town-environment-host';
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
