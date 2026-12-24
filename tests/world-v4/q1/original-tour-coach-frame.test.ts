import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {GraphNode} from 'playcanvas';
import {createOriginalTourPassengerLook} from '../../../src/client/engine/player/original-tour-passenger-look';
import {applyWalkCamera} from '../../../src/client/engine/player/walk-sim';
import {originalTourTransport} from '../../../src/client/engine/network/original-tour-transport';
import {leaseOriginalTourArt,originalTourArtFor} from '../../../src/client/engine/world/original-tour-host-art';
import {originalTourClockSource,originalTourPackagePins} from '../../../src/shared/world-v4/original-tour-package';

test('one native coach and owned camera presentation stays together across a 2.69s dropped draw interval',()=>{
 const source=originalTourClockSource(readFileSync('assets-source/world-v4/legacy/q1/railway/q1-tour-rail.json'));
 const pin=originalTourPackagePins[2],glb=readFileSync('public'+pin.uri);
 const doc=JSON.parse(glb.toString('utf8',20,20+glb.readUInt32LE(12)));
 const nodes:GraphNode[]=doc.nodes.map((n:{name?:string})=>new GraphNode(n.name??'original'));
 doc.nodes.forEach((n:{children?:number[]},i:number)=>n.children?.forEach(c=>nodes[i]!.addChild(nodes[c]!)));
 const root=new GraphNode('original GLB scene');
 doc.scenes[doc.scene??0].nodes.forEach((i:number)=>root.addChild(nodes[i]!));
 const coach=root.findByName('tour-train-under-seat')!.parent!;
 const owner={};
 const release=leaseOriginalTourArt(owner,root,pin.sha256,source.clockAt);
 const art=originalTourArtFor(owner)!;
 let now=100;
 const transport=originalTourTransport(()=>now,()=>true),look=createOriginalTourPassengerLook();
 transport.join(0,true,false);
 assert.equal(art.eye(),undefined);
 const epoch=1797958762522, id='a'.repeat(32);
 const packet=(seq:number,ms:number,revision=0,rideId:string|null=id)=>transport.receive({
  type:'tour-rail-runtime',revision,sequence:seq,serverMs:ms,rideId,seat:rideId?source.clockAt(ms).seat:null
 });
 assert(art.observe(epoch,now)&&art.render(now));
 assert.equal(look(transport.passengerView(),undefined,art.eye()),undefined,'a visible train cannot confer passenger status');
 assert(!packet(1,epoch,1),'wrong world revision never owns the coach');
 assert(packet(1,epoch));
 const a=art.eye()!;
 const oldCamera={x:a.east,y:a.height,z:-a.north};
 // Network continues through an actual observed Chromium-scale draw gap.
 for(let i=1;i<=26;i++){now+=100;assert(packet(i+1,epoch+i*100));assert(art.observe(epoch+i*100,now));}
 now+=90;assert(packet(28,epoch+2690));assert(art.observe(epoch+2690,now));
 const newest=transport.passengerView()!.eye;
 assert(Math.hypot(oldCamera.x-newest.east,oldCamera.z+newest.north,oldCamera.y-newest.height)>26);
 assert.equal(art.eye(),a,'new authority packets alone do not move the painted coach');
 assert(art.render(now+50));
 let placed:number[]=[];
 const camera={setPosition:(...p:number[])=>{placed=p;},setEulerAngles:()=>{}};
 const seat=art.eye()!,p=coach.getPosition();
 applyWalkCamera(camera,look(transport.passengerView(),{lookDx:120,lookDy:0},seat)!);
 assert.deepEqual(placed,[seat.east,seat.height,-seat.north]);
 assert(Math.hypot(placed[0]!-p.x,placed[1]!-p.y-2.46,placed[2]!-p.z)<.0001);
 assert.notDeepEqual(seat,newest,'the network checkpoint and the sampled painted position are distinct');
 assert.deepEqual(transport.passengerView()!.eye,newest,'drawing cannot alter the authoritative seat');
 assert(art.render(now+320));const held=art.eye();
 assert(art.render(now+4000));assert.equal(art.eye(),held,'gateway clock still freezes after the original 200ms cap');
 assert(packet(29,epoch+2691,0,null));
 assert.equal(look(transport.passengerView(),undefined,art.eye()),undefined);
 assert.equal(transport.locked(),true,'a missing ticket never grants ordinary walking');
 release();
 assert.equal(art.eye(),undefined);
 assert.equal(originalTourArtFor(owner),undefined);
});
