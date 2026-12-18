import {Color,Entity,StandardMaterial,type Application} from 'playcanvas';
import type {ZodiacView} from '../network/zodiac-activity-bridge';
import type {StarStoneLocation,ZodiacStarStoneId} from '../../../shared/zodiac-star-stones';

// These are the original shared star stone surveys, not the personal charms.
export const originalDragonStand={layer:'mountain',east:324,north:655,height:347} as const;
export const originalRabbitStand={layer:'town',east:444.2,north:522.4,height:140} as const;
export const originalPigStand={layer:'summit',east:357.53,north:1691.55,height:800} as const;
export const originalPigBed={layer:'summit',east:358.15,north:1685.4,height:800} as const;
const originalSites={
 dragon:{stand:originalDragonStand,origin:{...originalDragonStand,east:originalDragonStand.east+.65},steps:0,reach:1,bed:undefined},
 rabbit:{stand:originalRabbitStand,origin:{...originalRabbitStand,east:originalRabbitStand.east+.65},steps:1,reach:1,bed:undefined},
 pig:{stand:originalPigStand,origin:{...originalPigStand,north:1692.42},steps:1,reach:.65,bed:originalPigBed},
} as const;
type SharedOrigin=keyof typeof originalSites;
const samePoint=(a:StarStoneLocation,b:StarStoneLocation)=>
 a.layer===b.layer&&a.east===b.east&&a.north===b.north&&a.height===b.height;
export function originalSharedOrigin(view:ZodiacView|undefined,id:SharedOrigin){
 const {stand,origin,steps,reach,bed}=originalSites[id];
 if(view?.domainId!==stand.layer)return;
 const site=view.sites.find(s=>s.id===id);
 const stone=view.stones.find(s=>s.id===id);
 const preparation=site&&(bed?site.preparationKind==='overnight'&&site.prepareStand&&samePoint(site.prepareStand,bed):!site.preparationKind&&!site.prepareStand);
 return site&&stone?.phase==='origin'&&stone.origin&&site.available&&!site.authoredArt&&preparation&&
  site.steps===steps&&site.reach===reach&&samePoint(site.stand,stand)&&samePoint(site.origin,origin)&&samePoint(stone.origin,origin)?stone.origin:undefined;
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
 function sync(view:ZodiacView|undefined,ready:(p:StarStoneLocation)=>boolean,source?:SharedOrigin,dropReady=ready){
  if(disposed)return;
  const origin=source?originalSharedOrigin(view,source):undefined;
  const pin=source?originalSites[source]:undefined;
  // The pig stone sits in the stove; only its surveyed bed and pickup
  // stands must support a foot. Never certify the decorated stove itself.
  const originalMounted=pin&&origin&&ready(pin.stand)&&ready(pin.bed??origin);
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
   if(s.phase!=='dropped'||!p||p.layer!==view?.domainId||!dropReady(p))continue;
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
 return {sync,originReady:(id:SharedOrigin,p:StarStoneLocation,preparing=false)=>{const exact=preparing?originalSites[id].bed:originalSites[id].stand;return !!exact&&originMarker?.id===id&&originMarker.node.enabled&&samePoint(p,exact)},has:(id:ZodiacStarStoneId)=>markers.has(id),dispose(){if(disposed)return;disposed=true;markers.clear();group.destroy();material.destroy()}};
}
