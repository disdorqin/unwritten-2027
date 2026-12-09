import {Color,Entity,StandardMaterial,type Application} from 'playcanvas';
import type {ZodiacView} from '../network/zodiac-activity-bridge';
import type {StarStoneLocation,ZodiacStarStoneId} from '../../../shared/zodiac-star-stones';

/** The old client creates a .25/.34/.14 golden box for dropped stones.
 * Reuse that exact dynamic art, not a substitute for authored stone sites
 * or the ring. The actual current-domain floor must be mounted. */
export function createZodiacDropVisual(app:Application){
 const material=new StandardMaterial();
 material.diffuse=new Color(0xe8/255,0xbc/255,0x65/255);
 material.emissive=new Color(0x56/255,0x31/255,0);
 material.update();
 const group=new Entity('server-zodiac-dropped-stones');
 app.root.addChild(group);
 const markers=new Map<ZodiacStarStoneId,Entity>();
 let disposed=false;
 function sync(view:ZodiacView|undefined,ready:(p:StarStoneLocation)=>boolean){
  if(disposed)return;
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
 return {sync,has:(id:ZodiacStarStoneId)=>markers.has(id),dispose(){if(disposed)return;disposed=true;markers.clear();group.destroy();material.destroy()}};
}
