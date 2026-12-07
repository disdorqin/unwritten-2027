/** Actual generated worker, same public terrain adapter/queue/SupportIndex. */
import {Application,NullGraphicsDevice} from 'playcanvas';
import {CosmosTerrainRuntime,type CosmosPrepared} from '../../../src/client/engine/world/cosmos-runtime';
import {direction,type Vec,type Region} from '../../../src/client/engine/world/cosmos-selection.generated.js';
import {StreamingResources} from '../../../src/client/engine/world/streaming';
import {SupportIndex} from '../../../src/client/engine/physics/support';
const assert=(v:unknown,m:string)=>{if(!v)throw Error(m)};
const cross=(a:Vec,b:Vec):Vec=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const dot=(a:Vec,b:Vec)=>a.reduce((n,x,i)=>n+x*b[i],0);
const scale=(a:Vec,n:number):Vec=>[a[0]*n,a[1]*n,a[2]*n];
const unit=(a:Vec)=>scale(a,1/Math.hypot(...a));
const denied=async(f:()=>Promise<unknown>)=>{let ok=false;try{await f()}catch{ok=true}assert(ok,'expected refusal')};
export async function run(canvas?:HTMLCanvasElement){
 if(!canvas){canvas=document.createElement('canvas');document.body.appendChild(canvas);canvas.width=320;canvas.height=180;}
 const app=new Application(canvas,{graphicsDevice:new NullGraphicsDevice(canvas)}),support=new SupportIndex();
 const streaming=new StreamingResources<unknown>({cacheBytes:32*1024*1024,frameBudget:{ms:8,bytes:1024*1024}});
 const timer=setInterval(()=>streaming.drainFrame(),4);
 const parent:Region={face:4,level:11,i:1024,j:1024},d=direction(parent,.5,.5),up=unit([d.x,d.y,d.z]),east=unit(cross([0,1,0],up)),north=cross(up,east),origin=scale(up,500000);
 const domainId='lab-new-pc-terrain-runtime',frame={origin,east,north,up};
 let oldDenied=false;try{new CosmosTerrainRuntime({app,support,streaming,domainId:'alien-red-landing',planetId:'red-gravel',frame})}catch{oldDenied=true}
 assert(oldDenied,'original domain not protected');
 const runtime=new CosmosTerrainRuntime({app,support,streaming,domainId,planetId:'red-gravel',frame}),base=app.root.children.length;
 const count=()=>({active:runtime.active,support:support.diagnostics.analyticSurfaces,entities:app.root.children.length-base,bytes:runtime.bytes,revision:runtime.revision});
 const verify=()=>{
  const v=runtime.query(up);assert(v?.kind==='native','canonical selected support absent');
  const delta=v!.bodyFixed.map((x,i)=>x-origin[i]) as Vec;
  const en=[dot(delta,east),dot(delta,north),dot(delta,up)];
  const hit=support.query({domainId,east:en[0],north:en[1],heightH:en[2]+.05,maxDrop:.1});
  assert(hit&&Math.abs(hit.topH-en[2])<.002,'actual rendered triangle vs canonical support mismatch');
  return Math.abs(hit!.topH-en[2]);
 };
 try{
  await runtime.initialize();
  const p=await runtime.prepare(parent,1);
  assert(count().entities===0&&count().support===0,'preparation leaked into live scene');
  await runtime.install([p]);const first=count(),error1=verify();assert(first.active===1&&first.support===1,'parent V/S missing');
  const children:CosmosPrepared[]=[];
  for(const i of [0,1])for(const j of [0,1])children.push(await runtime.prepare({face:4,level:12,i:parent.i*2+i,j:parent.j*2+j},2));
  await denied(()=>runtime.split(parent,children.slice(0,3)));
  assert(count().active===1&&count().support===1&&count().revision===first.revision,'partial children mutated parent');
  await runtime.split(parent,children);const split=count(),error2=verify();
  assert(split.active===4&&split.support===4&&split.entities===4,'atomic four-child V/S failed');
  const rollback=await runtime.prepare(parent,3);
  await denied(()=>runtime.restore(rollback,[],1));assert(count().active===4&&count().support===4,'occupied rollback mutated selection');
  await runtime.restore(rollback,[],0);const restored=count(),error3=verify();
  assert(restored.active===1&&restored.support===1&&restored.entities===1,'coarse V/S rollback failed');
  const abort=new AbortController();abort.abort();await denied(()=>runtime.prepare(parent,4,[],abort.signal));
  await denied(()=>runtime.dispose(1));await runtime.dispose(0);
  assert(count().active===0&&count().support===0&&count().entities===0&&count().bytes===0&&!runtime.query(up),'terrain release leaked');
  return {first,split,restored,released:count(),maxSDeltaM:Math.max(error1,error2,error3),oldDenied,frameBudget:streaming.frameBudgetSummary,backend:'NullGraphicsDevice (actual Worker, Mesh/Entity and S; no GPU pixels)'};
 }finally{await runtime.dispose(0);clearInterval(timer);app.destroy()}
}
if(typeof window!=='undefined')Object.assign(window,{runCosmosPc:run});
