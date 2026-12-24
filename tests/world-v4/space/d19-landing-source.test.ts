import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Application,NullGraphicsDevice} from 'playcanvas';
import {SupportIndex} from '../../../src/client/engine/physics/support';
import {readD19LandingSource,d19LandingProviders,D19_STOWED_GEAR_SHA256} from '../../../src/shared/world-v4/space/d19-landing-source';
import {createRampMotion,expeditionFoldPose} from '../../../tools/asset-pipeline/import-source/sky-space-core/ramp-motion';
import {prepareD19LandingPresentation} from '../../../src/client/engine/world/d19-landing-presentation';
const read=async(p:string)=>Uint8Array.from(await readFile(p.startsWith('/models/')?'public'+p:p)).buffer;
test('D19 exact original revised deck, stowed gear and compressed ramp mount real V/S and preserve static dock across lift/fold',async()=>{
 const s=await readD19LandingSource(read);
 assert.equal(s.gearStowedSha256,D19_STOWED_GEAR_SHA256);assert.equal(s.components.length,16);
 assert(s.components.every(x=>!x.contactCandidate));
 const catalog=createRampMotion(JSON.parse(await readFile('assets-source/world-v4/review-d6-pre/d19-ramp-motion-survey.json','utf8')).rows.find((x:{site:string;role:string})=>x.site==='candidate-x01'&&x.role==='expedition'));
 const fold=expeditionFoldPose(catalog,[64,64,25.82],1).transform,unfold=expeditionFoldPose(catalog,[64,64,25.82],0).transform;
 const ground=d19LandingProviders(s,0,fold),high=d19LandingProviders(s,434,unfold);
 assert.equal(ground.deck[0]!.sample(274,425)?.heightH,-6);
 assert.equal(high.deck[0]!.sample(274,425)?.heightH,-6);
 assert.equal(ground.ship[0]!.sample(274,444),null);assert(ground.ship.every(p=>p.obstacleOnly));
 assert.equal(high.ship[0]!.bounds.bottomH-ground.ship[0]!.bounds.bottomH,434);
 assert(Math.abs(ground.rampTransform.position[1]-434)<2);
 const canvas={id:'d19-landing-test',width:64,height:64,style:{},addEventListener(){},removeEventListener(){},getBoundingClientRect(){return{width:64,height:64,left:0,top:0}}} as unknown as HTMLCanvasElement;
 const app=new Application(canvas,{graphicsDevice:new NullGraphicsDevice(canvas)}),index=new SupportIndex();
 const previous=Object.getOwnPropertyDescriptor(globalThis,'document');
 Object.defineProperty(globalThis,'document',{configurable:true,value:{baseURI:'http://fixture.invalid/'}});
 try{
  const v=await prepareD19LandingPresentation(app,index,s);assert.equal(v.readback(),undefined);
  v.mount(app.root,fold);assert.deepEqual(v.readback(),{height:0,roots:3,activeS:5,gearPin:D19_STOWED_GEAR_SHA256});
  const before=v.roots[0]!.getLocalPosition().clone();assert(v.update(434,unfold));
  assert.equal(v.readback()?.height,434);assert(v.roots[0]!.getLocalPosition().equals(before));
  assert.equal(v.roots[1]!.getLocalPosition().y,428);
  v.roots[1]!.setLocalPosition(0,0,0);assert.equal(v.readback(),undefined);
  v.retire();assert.equal(index.diagnostics.analyticSurfaces,0);assert.equal(v.readback(),undefined);
 }finally{if(previous)Object.defineProperty(globalThis,'document',previous);else Reflect.deleteProperty(globalThis,'document');app.destroy();}
});

