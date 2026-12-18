import {Color,Entity,StandardMaterial,type Application} from 'playcanvas';
import type {ZodiacView} from '../network/zodiac-activity-bridge';
import type {StarStoneLocation,ZodiacStarStoneId} from '../../../shared/zodiac-star-stones';

// These are the original shared star stone surveys, not the personal charms.
export const originalDragonStand={layer:'mountain',east:324,north:655,height:347} as const;
export const originalRabbitStand={layer:'town',east:444.2,north:522.4,height:140} as const;
const originalSites={dragon:{stand:originalDragonStand,steps:0},rabbit:{stand:originalRabbitStand,steps:1}} as const;
type SharedOrigin=keyof typeof originalSites;
const atSite=(p:StarStoneLocation,id:SharedOrigin,de=0)=>{
 const stand=originalSites[id].stand;
 return p.layer===stand.layer&&p.east===stand.east+de&&p.north===stand.north&&p.height===stand.height;
};
export function originalSharedOrigin(view:ZodiacView|undefined,id:SharedOrigin){
 const {stand,steps}=originalSites[id];
 if(view?.domainId!==stand.layer)return;
 const site=view.sites.find(s=>s.id===id);
 const stone=view.stones.find(s=>s.id===id);
 return site&&stone?.phase==='origin'&&stone.origin&&site.available&&!site.authoredArt&&!site.prepareStand&&!site.preparationKind&&
  site.steps===steps&&site.reach===1&&atSite(site.stand,id)&&atSite(site.origin,id,.65)&&atSite(stone.origin,id,.65)?stone.origin:undefined;
}
export const originalDragonOrigin=(view:ZodiacView|undefined)=>originalSharedOrigin(view,'dragon');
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
 let originMarker:Readonly<{id:SharedOrigin;node:Entity}>|undefined;
 let disposed=false;
 function sync(view:ZodiacView|undefined,ready:(p:StarStoneLocation)=>boolean,source?:SharedOrigin){
  if(disposed)return;
  const origin=source?originalSharedOrigin(view,source):undefined;
  const originalMounted=source&&origin&&ready(originalSites[source].stand)&&ready(origin);
  if(originMarker&&(!originalMounted||originMarker.id!==source)){originMarker.node.destroy();originMarker=undefined;}
  if(source&&origin&&originalMounted&&!originMarker){
   const node=new Entity('original-zodiac-'+source+'-stone');
   node.addComponent('render',{type:'box',material});
   node.setLocalScale(.25,.34,.14);group.addChild(node);
   node.setPosition(origin.east,origin.height+.55,-origin.north);
   originMarker={id:source,node};
  }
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
 return {sync,originReady:(id:SharedOrigin,p:StarStoneLocation)=>originMarker?.id===id&&originMarker.node.enabled&&atSite(p,id),has:(id:ZodiacStarStoneId)=>markers.has(id),dispose(){if(disposed)return;disposed=true;markers.clear();group.destroy();material.destroy()}};
}
