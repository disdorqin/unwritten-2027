import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {SupportIndex} from '../../src/client/engine/physics/support';
import {parseCollisionSidecar,toSupportColliders} from '../../src/client/engine/physics/collision-sidecar';
import {createIcePalacePuzzleAuthority,createIcePalacePuzzleStore} from '../../src/presence/ice-palace-puzzle-authority';
import {icePuzzleSource as source,icePuzzleBlocked,readIcePuzzleState,palaceBlockPosition,type PalaceFoot} from '../../src/shared/ice-palace-puzzle';
import core from '../../src/shared/original-ice-palace-core-pin.json';
const sha=(b:Buffer)=>createHash('sha256').update(b).digest('hex');
test('forecourt derivative only splits exact old authored snow block nodes, original BIN unchanged',()=>{
 const original=readFileSync('assets-source/world-v4/legacy/glb/uw.mirror-lake.ice-palace.forecourt.01.glb'),v=readFileSync('public'+source.visual.uri);
 const get=(b:Buffer)=>{const n=b.readUInt32LE(12);return {doc:JSON.parse(b.subarray(20,20+n).toString()),bin:b.subarray(20+n+8)};};
 const a=get(original),b=get(v);
 assert.equal(sha(original),source.originalForecourtSha256);assert.equal(sha(a.bin),source.originalBinSha256);assert.deepEqual(a.bin,b.bin);
 assert.equal(sha(v),source.visual.sha256);assert.equal(v.length,source.visual.bytes);
 assert.deepEqual(a.doc.meshes,b.doc.meshes);assert.deepEqual(a.doc.materials,b.doc.materials);
 assert.equal(b.doc.nodes.filter((x:any)=>x.name?.startsWith('original-ice-palace-block-')).length,3);
 for(const row of source.blocks){const n=b.doc.nodes.find((x:any)=>x.name===row.name);assert.deepEqual(n.translation,row.sourceTranslation);assert.deepEqual(n.scale,row.sourceScale);}
});
test('source fixture exact authored forecourt support: same principal pushes original pressure block, steps to key, original throne opens and durable rejoin; other principal denied',()=>{
 const dir=mkdtempSync(join(tmpdir(),'ice-puzzle-source-')),a='a'.repeat(32),b='b'.repeat(32);
 const index=new SupportIndex();
 const fore=JSON.parse(readFileSync('assets-source/world-v4/legacy/runtime/c-ice-palace-forecourt-r2.collision.json','utf8'));
 const palace=JSON.parse(readFileSync('public'+core.support.uri,'utf8'));
 // Stage-specific moving doors belong to the candidate authority; the source
 // fixtures retain all actual static floors and body blockers.
 palace.colliders=palace.colliders.slice(0,core.staticBlockers);
 for(const [raw,id]of [[fore,'forecourt'],[palace,'core']] as const){
  const r=toSupportColliders(parseCollisionSidecar(raw,raw.assetId),id,undefined,{domainId:'town'});for(const c of [...r.floors,...r.blockers])index.insert(c);
 }
 const supported=(p:PalaceFoot)=>{
  const h=index.query({east:p.east,north:p.north,heightH:p.height+.018,maxDrop:.1,domainId:'town'});
  return !!h&&Math.abs(h.topH-p.height)<.03&&!index.bodyBlocked({east:p.east,north:p.north,standH:p.height,radius:.27,domainId:'town'});
 };
 let now=1000,foot:PalaceFoot={east:506.25,north:47.75,height:12.12},otherFoot=source.key,connected=true;
 const store=createIcePalacePuzzleStore(dir);
 const host=()=>({store,now:()=>now,contact:(id:string)=>connected?{id,foot:id===a?foot:otherFoot,revision:7,acceptedAt:now,grounded:true}:undefined,mounted:supported});
 let auth=createIcePalacePuzzleAuthority(host());
 try{
  assert(supported(foot),'actual pressure-block contact');
  assert.equal(auth.view(a)?.offer?.kind,'push');assert.equal(auth.view(b)?.offer,null);
  assert(!auth.action(b,0,{kind:'key'}));assert(!auth.action(a,0,{kind:'throne'}));
  assert(auth.action(a,0,{kind:'push',index:0}));assert(!auth.action(a,0,{kind:'push',index:0}));
  for(let i=0;i<8;i++){now+=50;auth.view(a);}
  const opened=auth.view(a)!;assert(opened.grottoOpen&&opened.platePressed);assert.deepEqual(opened.positions[0],palaceBlockPosition(0,1));assert(readIcePuzzleState(opened));
  assert.equal(auth.view(b)?.grottoOpen,false);
  // Exact static maze and dynamic blocker queries lead the same test
  // visitor along a physically valid sampled source route to the key.
  const step=.15,origin=foot,start=[0,0],queue=[start],seen=new Map<string,number[]>([['0,0',[]]]);
  const coord=([x,n]:number[])=>({east:origin.east+x!*step,north:origin.north+n!*step,height:12.12});
  const clear=(p:PalaceFoot)=>supported(p)&&!icePuzzleBlocked(p,opened);
  let end:number[]|undefined;
  for(let q=0;q<queue.length&&q<20000;q++){
   const u=queue[q]!,p=coord(u);if(Math.hypot(p.east-source.key.east,p.north-source.key.north)<.18){end=u;break;}
   for(const [dx,dn]of [[1,0],[-1,0],[0,1],[0,-1]]){
    const v=[u[0]!+dx!,u[1]!+dn!],key=v.join(','),next=coord(v);
    if(seen.has(key)||next.east<483||next.east>508||next.north<39||next.north>53||!clear(next))continue;
    seen.set(key,u);queue.push(v);
   }
  }
  assert(end,'exact open grotto route to key');
  const route=[];for(let v=end;v.length;v=seen.get(v.join(','))!)route.unshift(coord(v));
  for(const p of route){assert(auth.permitsStep(a,foot,p));foot=p;now+=100;}
  const keyOffer=auth.view(a)!;assert.equal(keyOffer.offer?.kind,'key');assert(auth.action(a,keyOffer.revision,{kind:'key'}));
  assert.equal(auth.view(a)?.key,true);assert.equal(auth.view(b)?.key,false);
  // The same test principal's original throne contact is independently
  // source certified here, not a claim of a full ordinary town traversal.
  foot={east:504,north:79.4,height:12.15};assert(supported(foot),'actual throne approach support');
  const throneOffer=auth.view(a)!;assert.equal(throneOffer.offer?.kind,'throne');assert(auth.action(a,throneOffer.revision,{kind:'throne'}));
  assert(auth.view(a)?.throne);assert(!auth.view(b)?.throne);
  const final=auth.view(a)!;assert(final.key&&final.throne);
  connected=false;auth.disconnect(a);connected=true;
  const reopened=createIcePalacePuzzleAuthority({...host(),store:createIcePalacePuzzleStore(dir)});
  assert(reopened.view(a)?.key&&reopened.view(a)?.throne);assert(!reopened.view(b)?.throne);
  console.log('ICE_PUZZLE_SOURCE '+JSON.stringify({steps:route.length,stage:2,revision:final.revision,otherDenied:true,durable:true,scope:'isolated source fixture; genuine source-supported maze path and independent original throne contact, no mounted game wire'}));
 }finally{rmSync(dir,{recursive:true,force:true});}
});
