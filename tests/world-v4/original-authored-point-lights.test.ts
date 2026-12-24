import assert from 'node:assert/strict';import {test} from 'node:test';import {readFileSync} from 'node:fs';import {createHash} from 'node:crypto';import {Color,type Entity} from 'playcanvas';
import {originalAuthoredPointLightPort,originalPointIntensity} from '../../src/client/engine/assets/original-authored-point-lights';
test('exact original static light GLBs restore linear radiance and enable only mounted clones',()=>{
 let count=0;
 for(const path of ['original-warrior-city-r1/forge.glb','original-town-office-r1/office.glb','original-river-ferry-r1/ferry.glb']){
  const uri='/models/world-v4/legacy/'+path,b=readFileSync('public'+uri),sha=createHash('sha256').update(b).digest('hex');
  const j=JSON.parse(b.toString('utf8',20,20+b.readUInt32LE(12))),lights=j.extensions.KHR_lights_punctual.lights;
  const port=originalAuthoredPointLightPort({uri,contentHash:sha,verifiedPins:[{uri,sha256:sha}]})!;
  assert(port);assert.equal(originalAuthoredPointLightPort({uri,contentHash:sha}),undefined);
  const components: {type:string;enabled:boolean;color:Color;intensity:number}[]=[];
  for(const gltf of lights){
   const l={type:'omni',enabled:false,color:new Color(...gltf.color),intensity:2};port.hook.postprocess(gltf,{light:l} as unknown as Entity);
   assert.equal(l.enabled,false,'decode prototype remains disabled');
   const c=l.color.clone().linear();assert(Math.abs(c.r-gltf.color[0])<1e-6&&Math.abs(c.g-gltf.color[1])<1e-6&&Math.abs(c.b-gltf.color[2])<1e-6);
   const effective=l.intensity<1?l.intensity**2.2:l.intensity;assert(Math.abs(effective*16-gltf.intensity)<1e-9);
   components.push(l);count++;
  }
  port.apply({findComponents:()=>components} as unknown as Entity);assert(components.every(l=>l.enabled));
 }
 assert.equal(count,6);assert.equal(originalAuthoredPointLightPort({uri:'/models/world-v4/legacy/original-river-near-r1/pump.glb'}),undefined);
});

test('every migrated native point light uses the same calibrated linear factor',()=>{
 for(const source of [0,2.4,9,11,14,27,46,62,70,90]){
  const v=originalPointIntensity(source),effective=v<1?v**2.2:v;
  assert(Math.abs(effective*16-source)<1e-10);
 }
});
