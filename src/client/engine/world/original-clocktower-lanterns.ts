import type {Application} from 'playcanvas';
import type {SupportIndex,SupportSurfaceProvider} from '../physics/support';
import source from '../../../shared/original-clocktower-east-lanterns-pin.json';

const key='original-clocktower-east-lanterns';
export const clocktowerLanternPosts=source.posts.map(({east,north,ground,radius}):SupportSurfaceProvider=>{
 // Original server streetscape.blocked uses the reserved pole radius + .26m.
 const r=radius+.26,top=ground+4.10;
 return {id:key+':'+north,domainId:'town',sourceResource:'inline',obstacleOnly:true,
  bounds:{west:east-r,east:east+r,south:north-r,north:north+r,bottomH:ground,topH:top},
  sample:()=>null,blocksBody:q=>q.standH+q.bodyHeight>ground&&q.standH<top&&Math.hypot(q.east-east,q.north-north)<r};
});
// Both original blockers are leased only with a successful native mesh upload.
export function createOriginalClocktowerLanterns(app:Application,support:Pick<SupportIndex,'registerSurface'>,error:(e:unknown)=>void){
 let generation=0, pending=false, resident:(()=>void)|undefined, retryAt=0, disposed=false;
 function clear(){
  if(pending){generation++;pending=false;}
  const retire=resident;resident=undefined;retire?.();
 }
 return {
  update(ready:(east:number,north:number,height:number)=>boolean){
   if(disposed)return;
   if(!source.posts.every(p=>ready(p.east,p.north,p.ground))){clear();return;}
   if(resident||pending||performance.now()<retryAt)return;
   const ticket=++generation;pending=true;
   void import('./original-clocktower-lantern-native').then(({buildOriginalClocktowerLanternNative})=>{
    if(disposed||ticket!==generation)return;
    const visual=buildOriginalClocktowerLanternNative(app.graphicsDevice);
    const release:(()=>void)[]=[];
    try{
     for(const post of clocktowerLanternPosts)release.push(support.registerSurface(post));
     app.root.addChild(visual.root);
     resident=()=>{visual.dispose();for(const retire of release)retire();};
    } catch(e){visual.dispose();for(const retire of release)retire();throw e;}
   }).catch(e=>{if(ticket===generation){retryAt=performance.now()+5000;error(e);}})
      .finally(()=>{if(ticket===generation)pending=false;});
  },
  dispose(){disposed=true;clear();},
 };
}
