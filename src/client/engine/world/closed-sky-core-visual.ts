import {Entity,type Application,type RenderComponent} from 'playcanvas';
import {ContainerRegistry,type LoadKey,type LoadedContainer} from '../assets/registry';
import {warmParent} from './closed-hlod-intake';
const pin={uri:'/models/world-v4/sky/original-core-r1/original-core.glb',sha256:'437d2ba81b8d35bdca719eeaed7abf9986b79f3167daab98e4f19f870e380d9b',bytes:8319756,kind:'V'} as const;
/** Isolated visual probe only. No collider, support, portal, world-domain or
 * player entity is created. Existing ContainerRegistry owns all resources. */
export async function prepareClosedSkyCoreVisual(app:Application,containers:ContainerRegistry,signal:AbortSignal,identity:{backendGeneration:string;deviceGeneration:number}){
 const key:LoadKey={assetId:'diagnostic:original-sky-core-r1',revision:pin.sha256,uri:pin.uri,contentHash:pin.sha256,byteLength:pin.bytes,verifiedPins:[pin],...identity};
 let entry:LoadedContainer|undefined,visual:Entity|undefined,parent:Entity|undefined,acquired=false;
 try{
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
  return {id:'d-p01-core-visual' as const,chunks:0,instances:0,colliders:0,blockers:0,probes:[],entryAllowed:false as const,authority:'none' as const,
   diagnostic:{scope:'original-visual-only',encodedBytes:pin.bytes,sha256:pin.sha256,renderComponents:renders.length,meshInstances,pixels,closedDoorPreserved:true,playerEntry:false}};
 }finally{
  if(entry&&visual)containers.disposeInstance(entry,visual);parent?.destroy();
  if(acquired)containers.release(key);
  if(entry)containers.unload(key);
 }
}
