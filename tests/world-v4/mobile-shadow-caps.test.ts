import assert from 'node:assert/strict';
import test from 'node:test';
import {EventEmitter} from 'node:events';
import type {Application} from 'playcanvas';
import {RenderPipeline,type FrameSampler} from '../../src/client/engine/rendering/pipeline';

test('mobile shadows cap original casters, never enable decorative lights, include late lights and restore originals',()=>{
 const events=new EventEmitter(),lightEvents=new EventEmitter();
 const decorative={castShadows:false,shadowResolution:512,numCascades:1,type:'omni'};
 const sun={castShadows:true,shadowResolution:4096,numCascades:4,type:'directional'};
 const small={castShadows:true,shadowResolution:512,numCascades:1,type:'spot'};
 const app={graphicsDevice:{maxPixelRatio:1,renderer:'real device fixture'},scene:{lighting:{}},
  root:{findComponents:()=>[decorative,sun,small]},systems:{light:lightEvents},autoRender:true,renderNextFrame:false,
  on:events.on.bind(events),off:events.off.bind(events),updateCanvasSize(){}};
 const pipeline=new RenderPipeline(app as unknown as Application,{clusteredLighting:true,shadows:true,dayNight:false,weather:'none',backend:'webgl2'});
 const sampler={samplingPhase:'active',latestFrame:{frameMs:16.67}} as unknown as FrameSampler;
 const install=pipeline.installMobileQuality(sampler,{active:()=>true,facts:{webgpu:false,webgl2:true,softwareRenderer:false,
  rendererString:'ANGLE (ARM, Mali-G610 MC6, OpenGL ES 3.2)',hardwareConcurrency:8,deviceMemoryGb:8,coarsePointer:true,
  devicePixelRatio:3,screenWidth:390,screenHeight:844,maxTextureSize:16384}});
 assert.equal(install.decision.tier,'high');assert('budgetWiring' in install);
 assert.equal(decorative.castShadows,false);assert.equal(sun.shadowResolution,1536);assert.equal(sun.numCascades,3);assert.equal(small.shadowResolution,512);
 const late={castShadows:true,shadowResolution:2048,numCascades:1,type:'omni'};
 lightEvents.emit('add',{},late);assert.equal(late.shadowResolution,1536);events.emit('update');
 assert.equal(install.budgetWiring.items.shadows.status,'verified');
 const removed={castShadows:false,shadowResolution:2048,numCascades:1,type:'omni'};
 lightEvents.emit('add',{},removed);lightEvents.emit('beforeremove',{},removed);
 pipeline.destroy();assert.equal(sun.shadowResolution,4096);assert.equal(sun.numCascades,4);assert.equal(late.shadowResolution,2048);
 assert.equal(decorative.castShadows,false);assert.equal(lightEvents.listenerCount('add'),0);assert.equal(lightEvents.listenerCount('beforeremove'),0);
});
