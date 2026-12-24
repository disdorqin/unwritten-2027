import assert from 'node:assert/strict';
import {test} from 'node:test';
import {Application,Entity,NullGraphicsDevice} from 'playcanvas';
import {createOriginalXiaoweiStory} from '../../src/client/engine/world/original-xiaowei-story';
import {createZodiacActivityBridge,findZodiacAction} from '../../src/client/engine/network/zodiac-activity-bridge';
import {prepareQ1FormalActivityIntent} from '../../src/client/world-v4/legacy/q1/activity-adapter';
import {zodiacStarStoneIds,type ZodiacStarStoneSave,type StarStoneLocation} from '../../src/shared/zodiac-star-stones';
import {createMountedZodiacRuntime} from '../../src/presence/mounted-zodiac-runtime';
import {townCeremonyMidnight} from '../../src/presence/ceremony-arrival';
import {createCableLineAuthority} from '../../src/presence/cable-line-authority';
import {townMascotParts} from '../../tools/voxel-tavern/town-blockout/town-mascot';
import {createMountedPresenceCablePolicy} from '../../tools/voxel-tavern/town-blockout/mounted-presence-cable-policy';

test('real mounted plaza witness uses original 3.6 Xiaowei model and 11/12 handoff, never a client grant',{timeout:180_000},async()=>{
 let time=townCeremonyMidnight-60_000;
 const now=()=>time,dawnEpoch=townCeremonyMidnight-432_000;
 const policy=await createMountedPresenceCablePolicy({authority:createCableLineAuthority(now),now,dawnEpoch,candidateRearConnector:true});
 const canvas={id:'original-xiaowei-story-test',width:32,height:32,style:{},addEventListener(){},removeEventListener(){},getBoundingClientRect(){return {width:32,height:32,left:0,top:0}}} as unknown as HTMLCanvasElement;
 const app=new Application(canvas,{graphicsDevice:new NullGraphicsDevice(canvas)}),art=createOriginalXiaoweiStory(app);
 try{
  const geometry=policy.zodiacGeometry;
  assert(geometry?.story);const witness=geometry.story.route[0]!;
  assert.equal(witness.layer,'town');assert(geometry.supports(witness));
  // Only the private unit-test save has the previous eleven earned. This
  // exercises the final real stage, not collection, partial rollout or a live save.
  let save:ZodiacStarStoneSave={version:1,now:time,goatRevealed:true,stones:zodiacStarStoneIds.map(id=>({id,revision:0,phase:id==='goat'?'sealed':'in-ring'}))};
  const runtime=createMountedZodiacRuntime({geometry,store:{load:()=>save,save:s=>{save=structuredClone(s);return undefined;}},now,nightOpen:()=>true});
  const contact=(p:StarStoneLocation=witness)=>({peerId:7,available:true,down:false,
   context:{principalId:'a'.repeat(32),domainId:p.layer,domainRevision:1,foot:{...p,yaw:0},now:time}});
  const bridge=createZodiacActivityBridge(now);bridge.join('town',1);
  const offer=(p=witness)=>findZodiacAction(bridge.read(),p,(q,id,kind)=>id==='goat'&&kind==='story'&&art.ready(q),now());
  const handoff={action:'handoff',id:'goat',revision:0} as const;
  runtime.observe([contact()]);assert(bridge.receive(runtime.snapshot(contact())));
  art.sync(bridge.read(),witness,time,geometry.supports);
  assert.equal(offer(),undefined);assert.equal(runtime.action(contact(),handoff),false,'before original arrival window');
  time=townCeremonyMidnight-9000;
  runtime.observe([contact()]);assert(bridge.receive(runtime.snapshot(contact())));
  art.sync(bridge.read(),witness,time,()=>false);assert.equal(offer(),undefined,'no mounted ground');
  art.sync(bridge.read(),witness,time,geometry.supports);
  const root=app.root.findByName('original-xiaowei-story');
  assert(root instanceof Entity&&root.enabled&&root.render?.meshInstances.length===1);
  assert.equal(root.render.meshInstances[0]!.mesh?.vertexBuffer?.numVertices,townMascotParts.length*24);
  assert.deepEqual(offer()?.intent,handoff);assert(bridge.permits(handoff));
  assert.equal(offer({...witness,east:witness.east+2}),undefined);
  const draft=prepareQ1FormalActivityIntent({semanticId:'zodiac.stone.deposit',operation:'handoff',stone:'goat',revision:0});
  assert.deepEqual(draft?.args[0],handoff);
  assert.equal(runtime.action(contact({...witness,east:witness.east+2}),handoff),false,'server own witness reach preserved');
  assert.equal(runtime.action(contact(),draft!.args[0]),true);
  assert.equal(runtime.snapshot(contact()).firstKeyLit,true);assert.equal(runtime.snapshot(contact()).ringCount,12);
  assert.equal(runtime.action(contact(),handoff),false,'durable final key cannot repeat');
  art.sync(undefined,witness,time,geometry.supports);
  assert.equal(app.root.findByName('original-xiaowei-story'),null);assert(!art.ready(witness));
 }finally{art.dispose();app.destroy();policy.dispose();}
});
