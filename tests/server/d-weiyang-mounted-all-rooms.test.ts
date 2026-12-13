import assert from 'node:assert/strict';
import {test} from 'node:test';
import {performance} from 'node:perf_hooks';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {loadOriginalWeiyangRooms} from '../../src/client/engine/world/original-weiyang-rooms';
import {SupportIndex} from '../../src/client/engine/physics/support';
import {createGoalBMountedExpedition} from '../../tools/voxel-tavern/town-blockout/goal-b-mounted-expedition';

type Foot={east:number;north:number;height:number};
const hub='weiyang-hub';
const distance=(a:Foot,b:Foot)=>Math.hypot(a.east-b.east,a.north-b.north);

/** Real mounted source geometry; no scene alternatives or story fixture.
 * The survey starts on each authored deck, so it does not certify boarding,
 * vertical transport, visual consumption or a normal browser playthrough. */
test('actual mounted Weiyang: all authored rooms and navigation console have reversible capsule paths',async()=>{
 const world=createGoalBMountedExpedition(()=>false);
 const selection=await loadOriginalWeiyangRooms({fetchBytes:async url=>Uint8Array.from(readFileSync('public'+url.split('?')[0])).buffer});
 assert.equal(selection.manifest.assets.length,10);
 for(const asset of selection.manifest.assets){
  const bytes=readFileSync('public'+asset.uri);assert.equal(bytes.length,asset.bytes);assert.equal(createHash('sha256').update(bytes).digest('hex'),asset.sha256);
  assert.equal(bytes.toString('ascii',0,4),'glTF');
  const json=JSON.parse(bytes.toString('utf8',20,20+bytes.readUInt32LE(12)));
  assert.ok(!json.buffers?.some((b:{uri?:string})=>b.uri));assert.ok(!json.images?.some((b:{uri?:string})=>b.uri));
 }
 const index=new SupportIndex(),release=[...selection.sourceGridSurfaces.values()].map(s=>index.registerSurface(s));
 const failures:string[]=[],results:{id:string;steps:number;distance:number}[]=[],times:number[]=[];
 try{
  assert(await world.prepare(hub),world.failure());
  const survey=world.hubSurvey()!;
  assert.equal(survey.ports.length,5);assert.equal(survey.life.length,13);assert.equal(survey.zones.length,3);
  function segment(from:Foot,to:Foot){
   let p=from;const count=Math.max(1,Math.ceil(distance(from,to)/.16));
   for(let i=1;i<=count;i++){
    const t=performance.now();
    const next=world.step(hub,p,from.east+(to.east-from.east)*i/count,from.north+(to.north-from.north)*i/count);
    times.push(performance.now()-t);
    if(!next)throw Error('blocked at '+JSON.stringify({from:p,to:{east:from.east+(to.east-from.east)*i/count,north:from.north+(to.north-from.north)*i/count,height:from.height}}));
    const at={east:next.east,north:next.north,standH:next.height,radius:.28,domainId:hub};
    assert.equal(index.queryAuthoredWalk({...at,maxStep:.025}),next.height,'client S disagrees at '+JSON.stringify(next));
    assert.equal(index.bodyBlocked(at),false,'client body disagrees at '+JSON.stringify(next));
    p=next;
   }
   assert(Math.abs(p.height-to.height)<.025);return count;
  }
  function route(id:string,points:Foot[]){
   try{
    let steps=0,metres=0;
    for(const path of [points,[...points].reverse()])for(let i=1;i<path.length;i++){
     metres+=distance(path[i-1]!,path[i]!);steps+=segment(path[i-1]!,path[i]!);
    }
    results.push({id,steps,distance:metres});
   }catch(e){failures.push(id+': '+String(e));}
  }
  for(const {id,port} of survey.ports){
   const at=(x:number,n:number)=>({east:port.east+Math.cos(port.yaw+Math.PI)*x-Math.sin(port.yaw+Math.PI)*n,north:port.north+Math.sin(port.yaw+Math.PI)*x+Math.cos(port.yaw+Math.PI)*n,height:port.height});
   // Beyond threshold, use the original art review's accepted interior
   // poses, or the documented local side aisle around the broadcast console.
   const interior=id==='bridge'?[at(0,3.15)]:id==='captain'?[at(0,1.2),at(1.65,1.2),at(1.65,4.3)]:
    id==='broadcast'?[at(0,1.2),at(1.65,1.2),at(1.65,3.8)]:id==='reactor'?[at(0,3.2)]:[at(0,3.4)];
   route(id,[at(0,-1.5),at(0,.8),...interior]);
  }
  for(const room of survey.life){
   route('life/'+room.id,[{east:294.5,north:256,height:0},survey.lifeEntry,
    {east:room.approach.east,north:survey.lifeEntry.north,height:0},room.approach,room.entry,room.center]);
  }
  for(const a of survey.zones){
   const at=(x:number,z:number)=>({east:a.east+x*Math.cos(a.yaw)+z*Math.sin(a.yaw),north:a.north+x*Math.sin(a.yaw)-z*Math.cos(a.yaw),height:a.height});
   route(a.id,[at(0,-2.5),at(0,6),at(0,13)]);
  }
  const hall={...survey.expedition,north:survey.expedition.north-7.2};
  route('expedition-console',[{...survey.expedition,north:survey.expedition.north+1},survey.expedition,hall,{...hall,east:survey.console.east},survey.console]);
  const sorted=times.sort((a,b)=>a-b),p95=sorted[Math.floor(sorted.length*.95)];
  console.log('D_WEIYANG_MOUNTED_ROOMS '+JSON.stringify({passed:results.length,results,failures,steps:results.reduce((n,r)=>n+r.steps,0),p95Ms:p95}));
  assert.deepEqual(failures,[]);
  assert.equal(results.length,22);
 }finally{for(const dispose of release.reverse())dispose();world.dispose();assert.equal(index.diagnostics.analyticSurfaces,0);}
});
