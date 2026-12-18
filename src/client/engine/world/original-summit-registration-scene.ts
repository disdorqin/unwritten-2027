import {Entity,type Application,type LightComponent} from 'playcanvas';
import {originalCloudRegistration,originalSummitRegistration,originalSummitRegistrationBlocks} from '../../../shared/original-summit-registration-pin';
import furniturePin from '../../../shared/original-hut-furnishings-pin.json';
import type {SupportIndex} from '../physics/support';
import {createPinnedHorizonVisual,type PinnedHorizonPool} from './pinned-horizon-visual';
type Foot={east:number;north:number;height:number};
export function createOriginalSummitRegistrationScene(app:Application,pool:PinnedHorizonPool,index:SupportIndex,report:(e:unknown)=>void,cloudDeck=false){
 const source=cloudDeck?originalCloudRegistration:originalSummitRegistration;
 const [e,h,z]=source.position as [number,number,number],id=cloudDeck?'original-cloud-registration':'original-summit-registration';
 const root=new Entity(id+':world',app);root.setLocalPosition(e,h,z);app.root.addChild(root);
 const {uri,sha256,bytes}=source;
 const visual=createPinnedHorizonVisual(root,pool,{assetId:id,uri,contentHash:sha256,byteLength:bytes,verifiedPins:[{uri,sha256,bytes,kind:'V'}]},report);
 // Separate original 3.6 furniture owner; the registration GLB only
 // contains the shell. Preserve its canvas textures and authored local lamp.
 const furnishingId='original-summit-hut-furnishings';
 const furniture=cloudDeck?undefined:createPinnedHorizonVisual(root,pool,{
   assetId:furnishingId,uri:furniturePin.uri,contentHash:furniturePin.sha256,byteLength:furniturePin.bytes,
   verifiedPins:[{...furniturePin,kind:'V'}],
 },report);
 const min=(i:number)=>Math.min(...source.boxes.map(b=>b[i]!)),max=(i:number)=>Math.max(...source.boxes.map(b=>b[i]!));
 const bounds={west:min(0),east:max(3),south:-max(5),north:-min(2),bottomH:min(1),topH:max(4)};
 let release:(()=>void)|undefined,boundDomain:string|undefined;
 let lamp:LightComponent|undefined;
 const updateLamp=(night:boolean)=>{
   if(!furniture?.isReady()){lamp=undefined;return;}
   // The engine instantiates the authored glTF light as a disabled child
   // of its named node. Reuse that component and its photometric settings.
   if(!lamp){
     const node=root.findByName(furnishingId)?.findByName('hut-interior-lamp');
     if(node instanceof Entity){
       lamp=node.findComponent('light')??undefined;
       // glTF light colour is linear, but this component expects sRGB and
       // converts to linear again when rendering. Convert exactly once.
       if(lamp)lamp.color=lamp.color.clone().gamma();
     }
   }
   if(lamp&&lamp.enabled!==night)lamp.enabled=night;
 };
 const clear=()=>{release?.();release=undefined;boundDomain=undefined;visual.update(false);furniture?.update(false);lamp=undefined;};
 return {update(foot:Foot|undefined,domain=cloudDeck?'mountain':'summit',night=false){
   if(!foot||Math.abs(foot.height-h)>10||Math.hypot(foot.east-e,foot.north+z)>65){clear();return;}
   visual.update(true);if(!visual.isReady())return;
   furniture?.update(domain==='summit'&&Math.hypot(foot.east-e,foot.north+z)<45);
   updateLamp(night);
   if(boundDomain!==domain){release?.();release=undefined;boundDomain=domain;}
   release??=index.registerSurface({id,chunkId:id,domainId:domain,bounds,sample:()=>null,
     blocksBody:q=>originalSummitRegistrationBlocks(q.east,q.north,q.standH,q.radius,q.bodyHeight,cloudDeck)});
 },furnishingsMounted:()=>furniture?.isReady()===true&&!!root.findByName('hut-bed-frame')&&!!root.findByName('stove-firebox'),
  destroy(){clear();furniture?.dispose();visual.dispose();root.destroy();}};
}
