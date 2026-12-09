import {Entity,type Application,type RenderComponent} from 'playcanvas';
import {ContainerRegistry,type LoadKey,type LoadedContainer} from '../assets/registry';
import {warmParent} from './closed-hlod-intake';
import type {SupportIndex} from '../physics/support';
import {leaseOriginalSkyCoreSupport,verifyOriginalSkyCorePolicy,originalSkyCorePolicyPin} from '../physics/original-sky-core';
import {exactPortalLanding} from './domain-portal-transfer';
const pin={uri:'/models/world-v4/sky/original-core-r1/original-core.glb',sha256:'437d2ba81b8d35bdca719eeaed7abf9986b79f3167daab98e4f19f870e380d9b',bytes:8319756,kind:'V'} as const;
/** Isolated paired original V/S preparation on the existing host. The sky
 * domain is not admitted by this diagnostic; the active town guest remains
 * untouched. Both leases retire together, including failures/cancellation. */
export async function prepareClosedSkyCoreVisual(app:Application,containers:ContainerRegistry,support:SupportIndex,signal:AbortSignal,identity:{backendGeneration:string;deviceGeneration:number}){
 const key:LoadKey={assetId:'diagnostic:original-sky-core-r1',revision:pin.sha256,uri:pin.uri,contentHash:pin.sha256,byteLength:pin.bytes,verifiedPins:[pin],...identity};
 let entry:LoadedContainer|undefined,visual:Entity|undefined,parent:Entity|undefined,acquired=false,releaseSupport:(()=>void)|undefined;
 const domainId='sky',chunkId='d-original-core-closed';
 try{
  signal.throwIfAborted();
  const response=await fetch('/vertical-slice/runtime/c-original-sky-core-policy-r1.json',{signal,cache:'no-store'});
  if(!response.ok)throw Error('original sky S policy HTTP '+response.status);
  const policy=await verifyOriginalSkyCorePolicy(await response.arrayBuffer());
  if(policy.reviewedDerivedVisualSha!==pin.sha256||originalSkyCorePolicyPin.visualSha256!==pin.sha256)throw Error('original sky V/S mismatch');
  signal.throwIfAborted();entry=await containers.load(key,{generation:containers.currentGeneration,signal});signal.throwIfAborted();
  if(!containers.acquire(key))throw Error('original sky visual lease unavailable');acquired=true;
  visual=entry.instantiate('d-p01-original-core-visual');
  parent=new Entity('d-p01-original-core-diagnostic');parent.enabled=false;parent.addChild(visual);app.root.addChild(parent);
  const renders=visual.findComponents('render') as RenderComponent[];
  const meshInstances=renders.reduce((n,r)=>n+(r.meshInstances?.length??0),0);
  if(renders.length<200||meshInstances<200)throw Error('original core decoded mesh closure too small');
  const door=visual.findByName('solid-door-surface');
  if(!door)throw Error('original core door absent');
  const pixels=await warmParent(app,parent,signal);
  signal.throwIfAborted();
  releaseSupport=leaseOriginalSkyCoreSupport(support,policy,domainId,chunkId);
  const landing=(east:number,north:number,height:number,domain=domainId)=>exactPortalLanding(height,
   (heightH,maxDrop)=>{const hit=support.query({east,north,heightH,maxDrop,domainId:domain});return hit?.chunkId===chunkId?hit:undefined},
   standH=>!support.bodyBlocked({east,north,standH,supportHeight:standH,radius:.27,domainId:domain}));
  const arrivals=[[-14,-37,750],[-14,-52,750],[0,34.65,763.8]] as const;
  const certified=arrivals.map(([east,north,height])=>({east,north,height,ready:landing(east,north,height)===height}));
  const rejected=[{east:0,north:36.75,height:763.8},{east:0,north:0,height:750},{east:-14,north:-250,height:796}].map(foot=>({...foot,ready:landing(foot.east,foot.north,foot.height)!==undefined}));
  const wrongDomain=landing(-14,-37,750,'town')!==undefined;
  if(certified.some(p=>!p.ready)||rejected.some(p=>p.ready)||wrongDomain)throw Error('original sky exact landing/closed gate mismatch');
  signal.throwIfAborted();
  releaseSupport();releaseSupport=undefined;
  const residualSupport=arrivals.some(([e,n,h])=>landing(e,n,h)!==undefined);
  if(residualSupport)throw Error('original sky S remained after retirement');
  return {id:'d-p01-core-visual' as const,chunks:0,instances:0,colliders:0,blockers:0,probes:[],entryAllowed:false as const,authority:'none' as const,
   diagnostic:{scope:'original-paired-closed-vs',encodedBytes:pin.bytes,sha256:pin.sha256,policySha256:originalSkyCorePolicyPin.sha256,policyBytes:originalSkyCorePolicyPin.bytes,renderComponents:renders.length,meshInstances,pixels,certified,rejected,wrongDomain,residualSupport,closedDoorPreserved:true,playerEntry:false}};
 }finally{
  releaseSupport?.();
  if(entry&&visual)containers.disposeInstance(entry,visual);parent?.destroy();
  if(acquired)containers.release(key);
  if(entry)containers.unload(key);
 }
}
