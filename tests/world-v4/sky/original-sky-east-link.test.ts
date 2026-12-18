import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {createOriginalSkyEastStatic} from '../../../src/server/original-sky-east-static';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {SupportIndex} from '../../../src/client/engine/physics/support';
import {parseCollisionSidecar,toSupportColliders} from '../../../src/client/engine/physics/collision-sidecar';
import {createOriginalSkyCorePolicy} from '../../../src/client/engine/physics/original-sky-core';
import {originalSkyAnnexLinkPieces} from '../../../src/shared/original-sky-annex-link-pins';
import {LocalWalkSim} from '../../../src/client/engine/player/walk-sim';
import {createOriginalSkyEastRimSupport,originalSkyAnnexLinkSelection,originalSkyEastLinkOwnsRimFoot,originalSkyEastLinkPieces,originalSkyEastLinkSelection} from '../../../src/client/engine/world/original-sky-east-link';
import {createMountedPresenceSky} from '../../../tools/voxel-tavern/town-blockout/mounted-presence-sky';
import {loadOriginalSkyEastSupport} from '../../../src/client/engine/physics/original-sky-east-support';
const hash=(b:Uint8Array)=>createHash('sha256').update(b).digest('hex');

test('the exact authored sky bridge and receiving apron form a bounded pair rather than an arbitrary flight route',()=>{
 const index=new SupportIndex();
 for(const p of originalSkyEastLinkPieces){
  const v=readFileSync('public'+p.visual.uri),s=readFileSync(p.support.source);
  assert.equal(v.length,p.visual.bytes);assert.equal(hash(v),p.visual.sha256);
  assert.equal(s.length,p.support.bytes);assert.equal(hash(s),p.support.sha256);
  const resolved=toSupportColliders(parseCollisionSidecar(JSON.parse(s.toString()),p.id),p.instanceId,
   {position:[...p.position],rotation:[0,0,0,1],scale:[1,1,1]},{domainId:'sky'});
  for(const row of [...resolved.floors,...resolved.blockers])index.insert({...row,chunkId:p.chunkId});
  for(const row of resolved.surfaces)index.registerSurface({...row,chunkId:p.chunkId,instanceId:p.instanceId});
 }
 const pair=originalSkyEastLinkSelection();
 assert.deepEqual(pair.registry.chunks.map(c=>c.chunkId),originalSkyEastLinkPieces.map(p=>p.chunkId));
 assert.equal(pair.visualDependencies.size,2);
 const data=JSON.parse(readFileSync('assets-source/world-v4/legacy/runtime/c-original-sky-core-policy-r1.json','utf8'));
 const core=createOriginalSkyCorePolicy(data);
 let apronMounted=true;
 const rim=createOriginalSkyEastRimSupport(index,id=>id===originalSkyEastLinkPieces[0].chunkId||apronMounted);
 const providers=createOriginalSkyCorePolicy(data,rim).providers('sky','original-sky-core-r1'),[recovered]=providers;
 const [old]=core.providers('sky','original-sky-core-r1');
 assert(core.supports(42.5,5),'original west anchor is still a real walkable foot');
 for(const e of [43.2,45,50,60,65,69,72,90,94.9,95.08,97]){
  const q={east:e,north:-5,domainId:'sky'};
  const hit=index.query({...q,heightH:752.5,maxDrop:3});assert(hit,'authored support at '+e);
  assert(!index.bodyBlocked({...q,standH:hit.topH,supportHeight:hit.topH,radius:.27}),'unchanged actual structural clearance at '+e);
  if(e===65){
   const foot={...q,standH:hit.topH,radius:.27,bridgeMounted:true,apronMounted:true,hit};
   assert(old!.blocksBody!({...foot,bodyHeight:1.8}),'old core outer wall vetoes the verified bridge position');
   assert(originalSkyEastLinkOwnsRimFoot(foot));
   assert(!recovered!.blocksBody!({...foot,bodyHeight:1.8}),'formal core provider lifts only its abstract perimeter');
   apronMounted=false;
   assert(recovered!.blocksBody!({...foot,bodyHeight:1.8}),'loss of receiving V/S closes the perimeter');
   apronMounted=true;
   assert(!originalSkyEastLinkOwnsRimFoot({...foot,apronMounted:false}));
   assert(!originalSkyEastLinkOwnsRimFoot({...foot,bridgeMounted:false}));
   assert(!originalSkyEastLinkOwnsRimFoot({...foot,north:-3.55}));
   assert(!originalSkyEastLinkOwnsRimFoot({...foot,standH:hit.topH+1}));
   assert(!originalSkyEastLinkOwnsRimFoot({...foot,hit:{...hit,instanceId:'different-floor'}}));
  }
  if(e===97)assert.equal(hit.chunkId,originalSkyEastLinkPieces[1].chunkId,'receiving terrain is the other exact owner');
 }
 for(const p of providers)index.registerSurface(p);
 const sim=new LocalWalkSim({east:42.6,north:-5,height:750},index);
 const input={forward:1,right:0,lookDx:0,lookDy:0,jumpPressed:false,sprintHeld:false};
 sim.setDomainId('sky');sim.restoreHeading(Math.PI/2);
 for(let k=0;k<510&&sim.pose.east<98;k++)sim.update(1/60,input);
 assert(sim.pose.grounded&&sim.pose.east>=98,'production locomotion takes the authored treads, not the legacy flat selector: '+JSON.stringify(sim.pose));
 sim.restoreHeading(3*Math.PI/2);
 for(let k=0;k<510&&sim.pose.east>42.7;k++)sim.update(1/60,input);
 assert(sim.pose.grounded&&sim.pose.east<=42.7,'production locomotion returns onto the original island: '+JSON.stringify(sim.pose));
});

test('the same immutable S pair accepts the real bridge stairs in both directions and no off-bridge flight',async()=>{
 const read=async(uri:string)=>{
  const p=originalSkyEastLinkPieces.find(x=>x.support.uri===uri);assert(p);
  return Uint8Array.from(readFileSync(p.support.source)).buffer;
 };
 const core=createOriginalSkyCorePolicy(JSON.parse(readFileSync('assets-source/world-v4/legacy/runtime/c-original-sky-core-policy-r1.json','utf8')));
 const east=await loadOriginalSkyEastSupport(read,p=>p.east<=70&&core.blocked(p.east,-p.north,p.height-750,.27));
 let bridgeAccepted=0;
 const host=createMountedPresenceSky((...args)=>{const yes=east.canStep(...args);if(yes)bridgeAccepted++;return yes;});
 const validCore=(p:{east:number;north:number;height:number})=>Math.abs(p.height-750)<=.035&&core.supports(p.east,-p.north,.27)&&!core.blocked(p.east,-p.north,0,.27);
 let prev={east:42.9,north:-5,height:750},count=0;
 for(let e=43.04;e<=99.95;e+=.14){
  const h=east.sampled(e,-5,prev.height,.43);
  assert(h!==undefined,'missing pinned foot '+e);
  const next={east:e,north:-5,height:h};
  assert(east.canStep(prev,next,validCore),'forward '+e);
  assert(east.canStep(next,prev,validCore),'return '+e);
  if(e>60&&e<97){assert(host.supportsStep(prev,next),'formal sky movement forward '+e);assert(host.supportsStep(next,prev),'formal sky movement return '+e);}
  prev=next;count++;
 }
 assert(count>400);
 assert(bridgeAccepted>0,'production host consumes the bridge authority');
 assert(!host.supportsStep(prev,{...prev,height:prev.height+6}));
 host.dispose();
 assert(!east.canStep(prev,{east:prev.east,north:-3.45,height:prev.height},validCore));
 assert(!east.canStep(prev,{...prev,height:prev.height+.2},validCore));
 assert(!east.canStep(prev,{east:prev.east+6,north:-5,height:prev.height},validCore));
 await assert.rejects(loadOriginalSkyEastSupport(async()=>new ArrayBuffer(3)),/S size/);
 await assert.rejects(loadOriginalSkyEastSupport(async uri=>{const b=await read(uri);new Uint8Array(b)[0]^=1;return b;}),/S hash/);
});

test('the annex shares exact authored transforms, both directions and no support off its short bridge',async()=>{
 const serve=await createOriginalSkyEastStatic(process.cwd(),true),annex=await loadOriginalSkyEastSupport(serve.supportBytes,undefined,true);
 const selection=originalSkyAnnexLinkSelection();
 assert.equal(selection.registry.chunks.length,2);
 assert.deepEqual(selection.registry.chunks[0]?.instances.find(x=>x.instanceId==='annex-bridge-8m')?.transform.scale,[.125,1,1]);
 const points=[[101,-5],[101,32],[135,32]] as const;
 let count=0;
 for(let i=1;i<points.length;i++){
  const [a,b]=[points[i-1]!,points[i]!],n=Math.ceil(Math.hypot(a[0]-b[0],a[1]-b[1])/.14);
  let from:{east:number;north:number;height:number}={east:a[0],north:a[1],height:750};
  for(let j=1;j<=n;j++){
   const to={east:a[0]+(b[0]-a[0])*j/n,north:a[1]+(b[1]-a[1])*j/n,height:750};
   assert(annex.canStep(from,to,()=>false));assert(annex.canStep(to,from,()=>false));from=to;count++;
  }
 }
 assert(count>500);
 assert(!annex.canStep({east:119.5,north:23,height:750},{east:121,north:23,height:750},()=>true));
 for(const p of originalSkyAnnexLinkPieces)assert.equal(hash(new Uint8Array(await serve.supportBytes(p.support.uri))),p.support.sha256);
});

test('the isolated sky east router serves only the four exact V/S bytes',async()=>{
 const serve=await createOriginalSkyEastStatic(process.cwd());
 const server=createServer((req,res)=>{const p=new URL(req.url??'/','http://127.0.0.1').pathname;if(!serve(req,res,p))res.writeHead(404).end();});
 try{
  await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));
  const address=server.address();assert(address&&typeof address==='object');
  const base='http://127.0.0.1:'+address.port;
  for(const row of originalSkyEastLinkPieces)for(const p of [row.visual,row.support]){
   const u=base+p.uri,get=await fetch(u),body=Buffer.from(await get.arrayBuffer());
   assert.equal(get.status,200);assert.equal(body.length,p.bytes);assert.equal(hash(body),p.sha256);
   const head=await fetch(u,{method:'HEAD'});assert.equal(head.status,200);assert.equal(Number(head.headers.get('content-length')),p.bytes);
   const cached=await fetch(u,{headers:{'if-none-match':head.headers.get('etag')!}});assert.equal(cached.status,304);
   const post=await fetch(u,{method:'POST'});assert.equal(post.status,405);
  }
  assert.equal((await fetch(base+'/models/world-v4/sky/east-link-exact-r1/unverified.json')).status,404);
 }finally{server.closeAllConnections();await new Promise<void>(r=>server.close(()=>r()));}
});
