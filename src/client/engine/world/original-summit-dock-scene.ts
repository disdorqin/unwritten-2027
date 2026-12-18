import {Entity,StandardMaterial,type Application} from 'playcanvas';
import {summitDockFloor,summitDockFrame,summitDockRail} from '../../../shared/summit-dock-shape';
import type {SupportIndex} from '../physics/support';
import {createPinnedHorizonVisual,type PinnedHorizonPool} from './pinned-horizon-visual';
import receipt from './original-upper-dock-visual-pins.json';

type Foot={east:number;north:number;height:number};
/** Exact existing 3.6 deck and mounted equipment assets. Locally leased only
 * near a real summit world, so no false gates, cabin control or authority. */
export function createOriginalSummitDockScene(app:Application,pool:PinnedHorizonPool,index:SupportIndex,report:(error:unknown)=>void){
 const parts=receipt.docks.map(pin=>{
  const [x,h,z]=pin.local;
  const d={east:x!+summitDockFrame.east,north:summitDockFrame.north-z!,height:h!,yaw:pin.yaw,cabin:pin.id.endsWith('-0')?0:1};
  const anchor=new Entity('original-upper-dock-frame:'+pin.id,app);
  anchor.setLocalPosition(d.east,d.height,-d.north);anchor.setLocalEulerAngles(0,d.yaw*180/Math.PI,0);app.root.addChild(anchor);
  const visual=createPinnedHorizonVisual(anchor,pool,{assetId:'original-upper-public-dock:'+pin.id,
   uri:pin.uri,contentHash:pin.sha256,byteLength:pin.bytes,verifiedPins:[{uri:pin.uri,sha256:pin.sha256,bytes:pin.bytes,kind:'V'}]},report);
  let lease:(()=>void)|undefined,nightWas:boolean|undefined;
  const materials=new Map<StandardMaterial,StandardMaterial>();
  function clear(){
   lease?.();lease=undefined;
   visual.update(false);nightWas=undefined;
   for(const m of materials.values())m.destroy();materials.clear();
  }
  return {d,update(p:Foot|undefined,night:boolean){
   if(!p||Math.abs(p.height-d.height)>22||Math.hypot(p.east-d.east,p.north-d.north)>55){if(visual.isReady()||lease)clear();else visual.update(false);return;}
   visual.update(true);
   if(!visual.isReady())return;
   const id='original-upper-public-dock:'+pin.id;
   lease??=index.registerSurface({id,chunkId:id,domainId:'summit',bounds:{
    west:d.east-4,east:d.east+4,south:d.north-4,north:d.north+4,bottomH:d.height,topH:d.height+1.02},
    sample(e,n){const heightH=summitDockFloor(d,e,n);return heightH===undefined?null:{heightH,normal:[0,0,1]};},
    blocksBody:q=>summitDockRail(d,q.east,q.north,q.standH,q.radius,q.bodyHeight)});
   if(nightWas===night)return;nightWas=night;
   if(!materials.size)for(const c of anchor.findComponents('render'))for(const m of c.meshInstances){
    if(!(m.material instanceof StandardMaterial))continue;
    const origin=m.material;if(!pin.materials.some(p=>p.name===origin.name))continue;
    let clone=materials.get(origin);if(!clone){clone=origin.clone();materials.set(origin,clone);}m.material=clone;
   }
   for(const [origin,m] of materials){
    const slot=pin.materials.find(row=>row.name===origin.name)!;
    const [r,g,b]=(night?slot.night:slot.day) as [number,number,number];
    (slot.unlit?m.emissive:m.diffuse).set(r,g,b).gamma();m.update();
   }
  },destroy(){clear();visual.dispose();anchor.destroy();}};
 });
 return {update(p:Foot|undefined,night:boolean){for(const d of parts)d.update(p,night);},destroy(){for(const d of parts)d.destroy();}};
}
