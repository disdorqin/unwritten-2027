import {Color,Entity,StandardMaterial,type Application} from 'playcanvas';
import type {ZodiacView} from '../network/zodiac-activity-bridge';
import type {StarStoneLocation,ZodiacStarStoneId} from '../../../shared/zodiac-star-stones';

// The shared dragon stone (not the personal clocktower charm) uses the
// original authoritative starport survey and the original shared stone art.
export const originalDragonStand={layer:'mountain',east:324,north:655,height:347} as const;
const isDragonPoint=(p:StarStoneLocation,east:number)=>p.layer===originalDragonStand.layer&&
 p.east===east&&p.north===originalDragonStand.north&&p.height===originalDragonStand.height;
export function originalDragonOrigin(view:ZodiacView|undefined){
 if(view?.domainId!==originalDragonStand.layer)return;
 const site=view.sites.find(s=>s.id==='dragon');
 const stone=view.stones.find(s=>s.id==='dragon');
 return site&&stone?.phase==='origin'&&stone.origin&&site.available&&!site.authoredArt&&site.steps===0&&site.reach===1&&
  isDragonPoint(site.stand,originalDragonStand.east)&&isDragonPoint(site.origin,originalDragonStand.east+.65)&&
  isDragonPoint(stone.origin,originalDragonStand.east+.65)?stone.origin:undefined;
}
/** Reuse the old .25/.34/.14 golden shared-stone art. Never infer an
 * actionable authored site from a wire snapshot alone. */
export function createZodiacDropVisual(app:Application){
 const material=new StandardMaterial();
 material.diffuse=new Color(0xe8/255,0xbc/255,0x65/255);
 material.emissive=new Color(0x56/255,0x31/255,0);
 material.update();
 const group=new Entity('server-zodiac-stone-markers');
 app.root.addChild(group);
 const markers=new Map<ZodiacStarStoneId,Entity>();
 let dragon:Entity|undefined;
 let disposed=false;
 function sync(view:ZodiacView|undefined,ready:(p:StarStoneLocation)=>boolean,dragonSourceMounted=false){
  if(disposed)return;
  const dragonPoint=dragonSourceMounted?originalDragonOrigin(view):undefined;
  if(dragonPoint&&ready(originalDragonStand)&&ready(dragonPoint)){
   if(!dragon){
    dragon=new Entity('original-zodiac-dragon-stone');
    dragon.addComponent('render',{type:'box',material});
    dragon.setLocalScale(.25,.34,.14);group.addChild(dragon);
    dragon.setPosition(dragonPoint.east,dragonPoint.height+.55,-dragonPoint.north);
   }
  }else if(dragon){dragon.destroy();dragon=undefined;}
  const live=new Set<ZodiacStarStoneId>();
  for(const s of view?.stones??[]){
   const p=s.drop;
   if(s.phase!=='dropped'||!p||p.layer!==view?.domainId||!ready(p))continue;
   live.add(s.id);
   let marker=markers.get(s.id);
   if(!marker){
    marker=new Entity('zodiac-drop:'+s.id);
    marker.addComponent('render',{type:'box',material});
    marker.setLocalScale(.25,.34,.14);group.addChild(marker);markers.set(s.id,marker);
   }
   marker.setPosition(p.east,p.height+.16,-p.north);
  }
  for(const [id,marker] of markers)if(!live.has(id)){marker.destroy();markers.delete(id)}
 }
 return {sync,dragonReady:(p:StarStoneLocation)=>!!dragon?.enabled&&isDragonPoint(p,originalDragonStand.east),has:(id:ZodiacStarStoneId)=>markers.has(id),dispose(){if(disposed)return;disposed=true;markers.clear();group.destroy();material.destroy()}};
}
