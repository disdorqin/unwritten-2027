import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {sampleSkyColdWeather,skyColdWalkScale,originalSkyCoreOpenAir} from '../../src/client/engine/world/sky-cold-weather';
import {SupportIndex} from '../../src/client/engine/physics/support';
import {LocalWalkSim} from '../../src/client/engine/player/walk-sim';
import {leaseOriginalSkyCoreSupport,type OriginalSkyCorePolicy} from '../../src/client/engine/physics/original-sky-core';
const weather={weather:'whiteout' as const,startedAt:1000,nextChangeAt:10000,windEast:0,windNorth:1,windStrength:1};
const env={weather,epochMs:3000,dawnEpoch:1000},foot={east:20,north:20,height:750};
test('only a current original outdoor Sky City foot consumes weather; no interior, stale, or other-domain snow',()=>{
 let probes=0;const open=()=>{probes++;return true};
 const s=sampleSkyColdWeather(env,'sky',foot,true,undefined,open)!;
 assert.ok(s.fallingSnow.intensity>0&&s.frost>.5&&s.fogFar>s.fogNear);
 assert.equal(probes,1);
 for(const [domain,ready,room] of [['town',true,undefined],['sky',false,undefined],['sky',true,'hall']] as const)
  assert.equal(sampleSkyColdWeather(env,domain,foot,ready,room,open),undefined);
 assert.equal(sampleSkyColdWeather({...env,epochMs:10000},'sky',foot,true,undefined,open),undefined);
 assert.equal(sampleSkyColdWeather(undefined,'sky',foot,true,undefined,open),undefined);
 for(const sheltered of [{east:-28,north:-12,height:750},{east:16,north:6,height:750},{east:0,north:35,height:764},{east:22,north:-13,height:750},{east:200,north:20,height:750}]){
   assert.equal(originalSkyCoreOpenAir(sheltered),false);
   assert.equal(sampleSkyColdWeather(env,'sky',sheltered,true,undefined,open),undefined);
 }
 assert.equal(probes,1);
 assert.equal(sampleSkyColdWeather(env,'sky',foot,true,undefined,()=>false),undefined);
});
test('original sky source certifies the sampled outdoor foot and walking slows without changing support or yaw',()=>{
 const raw=JSON.parse(readFileSync('assets-source/world-v4/legacy/runtime/c-original-sky-core-policy-r1.json','utf8')) as OriginalSkyCorePolicy;
 const support=new SupportIndex(),release=leaseOriginalSkyCoreSupport(support,raw,'sky','sky-cold-weather-test');
 try{
   assert.equal(support.queryAuthoredWalk({east:foot.east,north:foot.north,standH:foot.height,radius:.27,maxStep:.43,domainId:'sky'}),750);
   const sample=sampleSkyColdWeather(env,'sky',foot,true,undefined,()=>!support.bodyBlocked({east:foot.east,north:foot.north,radius:.08,standH:751.81,bodyHeight:148.19,domainId:'sky'}));
   assert.ok(sample);
   const head=skyColdWalkScale(weather,Math.PI,1,0),tail=skyColdWalkScale(weather,0,1,0);
   assert.ok(head>=.55&&head<tail&&tail<1);assert.equal(skyColdWalkScale(weather,NaN,1,0),1);
   const normal=new LocalWalkSim(foot,support),snow=new LocalWalkSim(foot,support);
   normal.setDomainId('sky');snow.setDomainId('sky');const input={forward:1,right:0,lookDx:0,lookDy:0,jumpPressed:false,sprintHeld:false};
   const a=normal.update(.05,input),b=snow.update(.05,{...input,speedScale:tail});
   assert.ok(a.north>b.north&&b.north>foot.north);
   assert.equal(a.height,b.height);assert.equal(a.yaw,b.yaw);assert.equal(snow.blockedCount,0);
   const clamp=new LocalWalkSim(foot,support);clamp.setDomainId('sky');assert.equal(clamp.update(.05,{...input,speedScale:4}).north,a.north);
 }finally{release()}
});
