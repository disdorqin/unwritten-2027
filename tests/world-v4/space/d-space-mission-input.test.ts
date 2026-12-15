import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createSpaceMissionInput,spaceMissionSceneReady,spaceMissionHud,type SpaceMissionSceneLease} from '../../../src/client/engine/player/space-mission-input';
import type {SpaceMissionPresentation} from '../../../src/client/engine/network/space-mission-bridge';
import type {SpaceMissionPilot} from '../../../src/presence/mounted-space-mission';
import {spaceMissionDepartureOffer} from '../../../src/client/engine/network/space-mission-bridge';

const z={x:0,y:0,z:0},q={...z,w:1};
test('X01 launch affordance requires the live hub console, certified grounded foot and server support',()=>{
 const base={enabled:true,domain:'weiyang-hub',anchor:{east:254,north:209.1,height:0},foot:{east:254,north:209.1,height:0},worldGroundReady:true,grounded:true,certified:true};
 assert.equal(spaceMissionDepartureOffer(base),true);
 assert.equal(spaceMissionDepartureOffer({...base,domain:'town'}),false);
 assert.equal(spaceMissionDepartureOffer({...base,enabled:false}),false);
 assert.equal(spaceMissionDepartureOffer({...base,foot:{east:257.01,north:209.1,height:0}}),false);
 assert.equal(spaceMissionDepartureOffer({...base,worldGroundReady:false}),false);
 assert.equal(spaceMissionDepartureOffer({...base,grounded:false}),false);
 assert.equal(spaceMissionDepartureOffer({...base,certified:false}),false);
 assert.equal(spaceMissionDepartureOffer({...base,anchor:undefined}),false);
});
const makeOwner=():SpaceMissionPresentation=>({domainId:'weiyang-hub',domainRevision:1,missionId:'m1',shipId:'s1',generation:1,departureEventId:'d1',outcome:'active',inputSequence:0,hostTick:10,missionTick:1,role:'expedition',fuel:12,body:{frame:'uw-system-01',position:z,velocity:z,orientation:q,angularVelocity:z},actors:[{id:'player',role:'expedition',team:'allied',position:z,orientation:q,shield:7,hull:20}],bolts:[],wave:1});
function setup(){
 let owner:SpaceMissionPresentation|undefined=makeOwner(),scene:SpaceMissionSceneLease|undefined={...owner,ready:()=>true},allowed=true,releases=0;
 const sent:SpaceMissionPilot[]=[];
 const input=createSpaceMissionInput({owner:()=>owner,scene:()=>scene,allowed:()=>allowed,send:p=>{sent.push(p);return true;},release:()=>{releases++;return true;}});
 return {input,sent,setOwner:(o:typeof owner)=>owner=o,setScene:(s:typeof scene)=>scene=s,setAllowed:(v:boolean)=>allowed=v,get releases(){return releases;}};
}
test('mission requires matching live scene and explicit gesture; full six-axis keyboard input',()=>{
 const s=setup(),i=s.input;assert.equal(i.update(),false);
 s.setScene(undefined);assert.equal(i.keyDown('KeyW'),false);
 s.setScene({...makeOwner(),generation:2,ready:()=>true});assert.equal(i.arm(),false);
 s.setScene({...makeOwner(),ready:()=>false});assert.equal(i.arm(),false);
 s.setScene({...makeOwner(),ready:()=>true});
 for(const key of ['KeyW','KeyD','KeyR','ArrowUp','ArrowLeft','KeyZ','Space'])assert.ok(i.keyDown(key));
 assert.ok(i.update());assert.deepEqual(s.sent.at(-1),{move:{x:1,y:1,z:1},turn:{x:1,y:1,z:1},fire:true});
 assert.equal(i.keyDown('KeyW',true),false);assert.equal(i.keyDown('KeyE'),false);
 for(const key of ['KeyW','KeyD','KeyR','ArrowUp','ArrowLeft','KeyZ','Space'])assert.ok(i.keyUp(key));
 assert.ok(i.update());assert.deepEqual(s.sent.at(-1),{move:z,turn:z,fire:false});
});
test('blur, resource loss, stale snapshot and generation change never replay held input',()=>{
 const s=setup(),i=s.input;i.keyDown('Space');i.update();s.setAllowed(false);
 assert.equal(i.update(),false);assert.equal(s.releases,1);assert.equal(i.armed(),false);
 s.setAllowed(true);assert.equal(i.update(),false);i.keyDown('KeyW');assert.ok(i.update());
 s.setScene(undefined);assert.equal(i.update(),false);assert.equal(s.releases,2);
 s.setScene({...makeOwner(),ready:()=>true});assert.equal(i.update(),false);i.keyDown('Space');
 s.setOwner(undefined);assert.equal(i.update(),false);assert.equal(s.releases,2);
 s.setOwner(makeOwner());assert.equal(i.update(),false);i.keyDown('Space');i.update();
 const next={...makeOwner(),generation:2};
 s.setOwner(next);s.setScene({...next,ready:()=>true});assert.equal(i.update(),false);assert.equal(s.releases,2);
 assert.ok(i.keyDown('KeyS'));assert.ok(i.update());assert.deepEqual(s.sent.at(-1),{move:{x:0,y:0,z:-1},turn:z,fire:false});
 s.setOwner({...next,outcome:'victory'});assert.equal(i.update(),false);assert.equal(i.armed(),false);
});
test('HUD is authority-only; terminal and stale states do not imply rewards or free movement',()=>{
 const o=makeOwner();assert.equal(spaceMissionHud(false,o,false,false),undefined);
 assert.match(spaceMissionHud(true,undefined,false,false)!,/等待权威同步/);
 assert.match(spaceMissionHud(true,o,false,false)!,/控制锁定/);
 assert.match(spaceMissionHud(true,{...o,outcome:'victory'},true,true)!,/等待服务端结算/);
 assert.equal(spaceMissionSceneReady({...o,outcome:'defeat'},{...o,ready:()=>true}),false);
});
