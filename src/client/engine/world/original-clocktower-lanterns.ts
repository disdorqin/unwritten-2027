import type {Entity} from 'playcanvas';
import {createPinnedHorizonVisual,type PinnedHorizonPool} from './pinned-horizon-visual';
import type {SupportIndex,SupportSurfaceProvider} from '../physics/support';
import source from '../../../shared/original-clocktower-east-lanterns-pin.json';

const key='original-clocktower-east-lanterns';
const pin={uri:source.uri,sha256:source.sha256,bytes:source.bytes,kind:'V'} as const;
export const clocktowerLanternPosts=source.posts.map(({east,north,ground,radius}):SupportSurfaceProvider=>{
 // Original server streetscape.blocked uses the reserved pole radius + .26m.
 const r=radius+.26,top=ground+4.10;
 return {id:key+':'+north,domainId:'town',sourceResource:'inline',obstacleOnly:true,
  bounds:{west:east-r,east:east+r,south:north-r,north:north+r,bottomH:ground,topH:top},
  sample:()=>null,blocksBody:q=>q.standH+q.bodyHeight>ground&&q.standH<top&&Math.hypot(q.east-east,q.north-north)<r};
});
export function createOriginalClocktowerLanterns(world:Entity,pool:PinnedHorizonPool,support:Pick<SupportIndex,'registerSurface'>,error:(e:unknown)=>void){
 const visual=createPinnedHorizonVisual(world,pool,{assetId:key,uri:pin.uri,contentHash:pin.sha256,byteLength:pin.bytes,verifiedPins:[pin]},error);
 let releases:(()=>void)[]=[];
 const release=()=>{for(const retire of releases.splice(0))retire();};
 return {
  update(ready:(east:number,north:number,height:number)=>boolean){
   const active=source.posts.every(p=>ready(p.east,p.north,p.ground));
   if(!active){release();visual.update(false);return;}
   if(!visual.isReady()){visual.update(true,false);return;}
   if(!releases.length){
    try{for(const post of clocktowerLanternPosts)releases.push(support.registerSurface(post));}
    catch(e){release();visual.update(false);error(e);return;}
   }
   visual.update(true,true);
  },
  dispose(){release();visual.dispose();},
 };
}
