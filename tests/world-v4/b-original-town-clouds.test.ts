import test from 'node:test';
import assert from 'node:assert/strict';
import {Matrix4,Vector3,InstancedMesh,ShaderMaterial} from 'three';
import {Application,NullGraphicsDevice,Entity} from 'playcanvas';
import {createTownSkyClouds,townSkyCloudSpec as sourceSpec} from '../../tools/voxel-tavern/town-blockout/town-sky-clouds';
import {createOriginalCloudState,createOriginalTownClouds,isOriginalMainCloudDomain,originalCloudShader,townSkyCloudSpec} from '../../src/client/engine/world/original-town-clouds';
import {townNightWeatherAt} from '../../src/shared/town-night-weather-cycle';
import type {TownOutdoorWeatherState} from '../../src/shared/town-outdoor-weather';
const epoch=Date.UTC(2026,11,11);
test('all original cloud and smoke poses and weather uniforms match the released source across day, night, wind and whiteout',()=>{
 assert.deepEqual(townSkyCloudSpec,sourceSpec);
 const old=createTownSkyClouds(),next=createOriginalCloudState();
 const m=new Matrix4(),v=new Vector3();let compared=0;
 try{
 for(let k=0;k<360;k++){
  const now=epoch+k*1700,weather:TownOutdoorWeatherState={weather:(['clear-snow','wind','whiteout'] as const)[Math.floor(k/120)]!,startedAt:epoch,nextChangeAt:epoch+1e6,windEast:.6,windNorth:.8,windStrength:.71};
  const sky=townNightWeatherAt(now,epoch),input={weather,night:!sky.daylight,sky};
  const a=old.update(now,input),b=next.update(now,input);
  for(const key of ['cover','altitudeScale','nightBlend'] as const)assert(Math.abs(a[key]-b[key])<1e-12);
  for(const [name,pts,tint,cover] of [['town-sky-drift-clouds',b.whitePositions,b.whiteTint,b.cover],['town-crater-smoke-clouds',b.smokePositions,b.smokeTint,b.smokeCover]] as const){
   const mesh=old.group.getObjectByName(name) as InstancedMesh,uniforms=(mesh.material as ShaderMaterial).uniforms;
   assert.equal(mesh.count*12,pts.length);assert(Math.abs(uniforms.cloudCover!.value-cover)<1e-12);
   assert(uniforms.cloudTint!.value.toArray().every((x:number,i:number)=>Math.abs(x-tint[i]!)<1e-7));
   if(uniforms.emberStrength)assert(Math.abs(uniforms.emberStrength.value-b.emberStrength)<1e-12);
   for(let i=0;i<mesh.count;i++){mesh.getMatrixAt(i,m);for(const [j,[x,y]] of [[-.5,-.5],[.5,-.5],[.5,.5],[-.5,.5]].entries()){
    v.set(x!,y!,0).applyMatrix4(m);
    for(const [p,value] of v.toArray().entries())assert(Math.abs(value-pts[i*12+j*3+p]!)<.0001);
    compared++;
   }}
  }
 }
 assert.equal(compared,64800);
 console.log('B_ORIGINAL_CLOUDS '+JSON.stringify({puffs:45,frames:360,vertexComparisons:compared,draws:2}));
 }finally{old.dispose();}
});
test('native PC cloud layer uses two batches and no buffer writes for repeated or hidden updates',()=>{
 const canvas={id:'cloud-test',width:64,height:64,style:{},addEventListener(){},removeEventListener(){},getBoundingClientRect(){return {width:64,height:64,left:0,top:0}}} as unknown as HTMLCanvasElement;
 const device=new NullGraphicsDevice(canvas),app=new Application(canvas,{graphicsDevice:device});
 const initial=new Set(device.buffers),clouds=createOriginalTownClouds(app);
 try{
  const env={epochMs:epoch,dawnEpoch:epoch};clouds.update(env,true);
  assert.deepEqual(clouds.stats(),{puffs:45,draws:2,uploads:1});
  const buffers=new Set(device.buffers);
  clouds.update(env,true);assert.equal(clouds.stats().uploads,1);
  clouds.update({...env,epochMs:epoch+1700},false);assert.equal(clouds.stats().draws,0);assert.equal(clouds.stats().uploads,1);
  clouds.update({...env,epochMs:epoch+3400},true);assert.equal(clouds.stats().uploads,2);assert.deepEqual(new Set(device.buffers),buffers);
  const root=app.root.findByName('original-town-sky-clouds') as Entity;assert.equal(root.children.length,2);
  for(const rise of [false,true]){
   const desc=originalCloudShader(rise);assert(desc.fragmentGLSL.includes('lobeField'));assert(desc.fragmentWGSL.includes('discard'));assert.equal(desc.fragmentWGSL.includes('uniform emberStrength'),rise);
  }
  clouds.destroy();assert.deepEqual(new Set(device.buffers),initial);
 }finally{clouds.destroy();app.destroy();}
});

test('the original main-scene puffs and industrial smoke do not disappear in the crater or front ridge',()=>{
 assert.deepEqual(['town','west','mountain','summit','sky','underground/mine','weiyang-hub','unknown'].map(isOriginalMainCloudDomain),
  [true,true,true,false,false,false,false,false]);
});
