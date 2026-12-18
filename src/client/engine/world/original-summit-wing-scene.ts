import {Entity,type Application} from 'playcanvas';
import {originalWingRackFrameBlocks,originalWingRackPin,originalWingRackPosition} from '../../../shared/original-summit-wing-frame';
import type {SupportIndex} from '../physics/support';
import {createPinnedHorizonVisual,type PinnedHorizonPool} from './pinned-horizon-visual';

type Foot={east:number;north:number;height:number};
export function createOriginalSummitWingScene(app:Application,pool:PinnedHorizonPool,index:SupportIndex,report:(e:unknown)=>void){
 const [east,height,z]=originalWingRackPosition,id='original-summit-wing-rack';
 const root=new Entity(id+':world',app);root.setLocalPosition(east,height,z);app.root.addChild(root);
 const {uri,sha256,bytes}=originalWingRackPin;
 const visual=createPinnedHorizonVisual(root,pool,{assetId:id,uri,contentHash:sha256,byteLength:bytes,
   verifiedPins:[{uri,sha256,bytes,kind:'V'}]},report);
 let release:(()=>void)|undefined;
 const clear=()=>{release?.();release=undefined;visual.update(false);};
 return {update(foot:Foot|undefined,claimed:boolean){
   if(!foot||Math.abs(foot.height-800)>8||Math.hypot(foot.east-east,foot.north+z)>34){clear();return;}
   visual.update(true);if(!visual.isReady())return;
   const cloth=root.findByName('snow-wing-rack-cloth');
   if(cloth&&cloth.enabled===claimed)cloth.enabled=!claimed;
   release??=index.registerSurface({id,chunkId:id,domainId:'summit',
     bounds:{west:367.3,east:368.5,south:1690.3,north:1693.9,bottomH:800,topH:802.4},sample:()=>null,
     blocksBody:q=>originalWingRackFrameBlocks(q.east,q.north,q.standH,q.radius,q.bodyHeight)});
 },destroy(){clear();visual.dispose();root.destroy();}};
}
