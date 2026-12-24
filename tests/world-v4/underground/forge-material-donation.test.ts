import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {originalDeepInteraction,originalForgeSockets} from '../../../src/client/engine/world/original-deep-interaction';
import {deepGameplayIntent,readDeepGameplay} from '../../../src/client/engine/network/underground-deep-gameplay';
import {createSceneInteractionHud} from '../../../src/client/engine/player/scene-interaction-hud';
import {loadOriginalWarriorCity,originalWarriorCityChunk,originalWarriorCityPins} from '../../../src/client/engine/world/original-warrior-city';

const city='underground/warrior-city',place=originalForgeSockets.place;
const raw={domainId:city,forge:{heat:undefined,phase:'materials',core:'unformed',revision:0,ownBatch:false,boosterOwned:false,
 acceptsHeatingStoke:false,stock:{carried:2,stored:3,publicStock:0}}};
test('original mounted table keeps store and deliberate donation distinct without relaxing owned stock or foot checks',async()=>{
 const forge=originalWarriorCityPins.visual.find(v=>v.id==='forge')!,bytes=await readFile('public'+forge.uri);
 assert.equal(bytes.length,forge.bytes);assert.equal(createHash('sha256').update(bytes).digest('hex'),forge.sha256);
 const j=JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)).toString()) as {nodes:{name?:string}[]};
 const selection=await loadOriginalWarriorCity(new AbortController().signal,async u=>Uint8Array.from(await readFile('public'+u.split('?')[0])).buffer);
 const support=selection.sourceGridSurfaces.get(originalWarriorCityChunk)!;
 const pose={...place.foot,yaw:Math.atan2(place.aim.east-place.foot.east,place.aim.north-place.foot.north),grounded:true};
 const view=readDeepGameplay(raw,city);
 const o={domain:city,pose,view,certified:()=>support.sample(pose.east,pose.north)?.heightH===pose.height&&
  !support.blocksBody?.({...pose,standH:pose.height,radius:.27,bodyHeight:1.8}),
  mounted:(node:string)=>j.nodes.some(n=>n.name===node),requestId:()=>'stock-action-001',
  cameraDirection:{east:0,north:1,height:0}};
 assert.equal(originalDeepInteraction(o)?.intent.operation,'store');
 const d={...o,donateStored:true};
 const offer=originalDeepInteraction(d);assert.equal(offer?.label,'E · 捐入公账 3 片');
 assert.deepEqual(offer?.intent,{action:'material-stock',operation:'donate',requestId:'stock-action-001'});
 assert.deepEqual(deepGameplayIntent(offer?.intent,city,view),offer?.intent);
 const empty=readDeepGameplay({...raw,forge:{...raw.forge,stock:{carried:2,stored:0,publicStock:30}}},city);
 assert.equal(originalDeepInteraction({...d,view:empty}),undefined,'carried and public stock cannot be donated');
 assert.equal(deepGameplayIntent(offer?.intent,city,empty),undefined);
 assert.equal(originalDeepInteraction({...d,certified:()=>false}),undefined);
 assert.equal(originalDeepInteraction({...d,mounted:()=>false}),undefined);
 assert.equal(originalDeepInteraction({...d,pose:{...pose,east:pose.east+2}}),undefined);
 assert.equal(originalDeepInteraction({...d,pose:{...pose,yaw:pose.yaw+Math.PI}}),undefined);
 assert.equal(originalDeepInteraction({...d,domain:'underground/palace'}),undefined);
});
test('mobile donor label is an explicit secondary tap, never replaces the original store or transport hold',()=>{
 class Probe {
  hidden=true;textContent='';aria='';
  style={setProperty(){}};
  setAttribute(_k:string,v:string){this.aria=v;}
 }
 const a=new Probe(),b=new Probe(),r=new Probe(),asButton=(v:Probe)=>v as unknown as HTMLButtonElement;
 let mobile=true;
 const paint=createSceneInteractionHud(asButton(a),asButton(b),asButton(r),()=>mobile);
 paint('E · 存入冰晶碎片',undefined,'winch','E · 捐入公账 3 片');
 assert.equal(a.hidden,false);assert.equal(a.textContent,'存入冰晶碎片');
 assert.equal(b.hidden,false);assert.equal(b.aria,'捐入公账 3 片');assert.equal(r.hidden,false);
 paint('',1,'pump','E · 捐入公账 3 片');
 assert.equal(a.hidden,true);assert.equal(b.textContent,'按住排水机');assert.match(b.aria,/长按排水机/);
 mobile=false;paint('E · 捐入公账 3 片',undefined,'winch','E · 捐入公账 3 片');
 assert.equal(b.hidden,true);assert.equal(a.textContent,'E · 捐入公账 3 片');
 paint('',undefined,'winch');assert(a.hidden&&b.hidden&&r.hidden);
});
