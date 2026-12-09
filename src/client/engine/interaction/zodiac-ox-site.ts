import {Color,Entity,StandardMaterial,type Application} from 'playcanvas';
import type {SupportIndex} from '../physics/support';
import type {ZodiacView} from '../network/zodiac-activity-bridge';
import type {StarStoneLocation} from '../../../shared/zodiac-star-stones';

/** Original pine-camp zodiac chop site only. V dimensions/colours copied
 * from buildChopProps (town-forest-campfire.ts blob eadc0290b9460da7b961d235d9cc396131cd5998).
 * S is the original mounted-presence-cable-policy outdoorSupport cylinder
 * (blob 2bc341d53def01d5371dd82806475e323178bb47), leased through the sole index.
 * No local wood inventory or progress counter; all five beats are server-owned. */
export const oxSource={stand:{layer:'town',east:416.5,north:229,height:20.68010139465332},origin:{layer:'town',east:415.05,north:229,height:20.714629650115967},reach:.58,steps:5,radius:.72} as const;
export const oxPropBoxes=[
 [0,.23,-.26,.49,.46,.45,'795643'],[0,.475,-.26,.49,.03,.45,'b79768'],
 [.02,.56,-.27,.33,.14,.16,'9d7650'],[0,.06,.24,.82,.12,.53,'4e4651'],
 [-.36,.28,.24,.11,.47,.55,'71523d'],[.36,.28,.24,.11,.47,.55,'71523d'],
] as const;
const matches=(a:StarStoneLocation,b:StarStoneLocation)=>a.layer===b.layer&&Math.hypot(a.east-b.east,a.north-b.north,a.height-b.height)<.001;
export function originalOxSite(view:ZodiacView|undefined){
 const s=view?.sites.find(x=>x.id==='ox');
 return view?.domainId==='town'&&s&&s.steps===5&&s.reach===.58&&!s.authoredArt&&!s.prepareStand&&!s.preparationKind&&matches(s.stand,oxSource.stand)&&matches(s.origin,oxSource.origin)?s:undefined;
}
export function oxSourceBlocksFoot(east:number,north:number,standH:number){
 const p=oxSource.origin;
 return Math.abs(standH-p.height)<.9&&Math.hypot(east-p.east,north-p.north)<oxSource.radius;
}
export function createZodiacOxSite(app:Application,support:SupportIndex){
 let root:Entity|undefined,stone:Entity|undefined,release:(()=>void)|undefined,materials:StandardMaterial[]=[];
 const material=(hex:string,glow=false)=>{
  const m=new StandardMaterial(),rgb=parseInt(hex,16);
  m.diffuse=new Color((rgb>>16&255)/255,(rgb>>8&255)/255,(rgb&255)/255);
  if(glow)m.emissive=new Color(0x56/255,0x31/255,0);
  m.update();materials.push(m);return m;
 };
 const clear=()=>{release?.();release=undefined;root?.destroy();root=stone=undefined;for(const m of materials)m.destroy();materials=[]};
 function sync(view:ZodiacView|undefined,groundReady:(p:StarStoneLocation,requireClear:boolean)=>boolean){
  const site=originalOxSite(view);
  if(!site){clear();return 'missing-source' as const}
  if(!groundReady(site.stand,true)){clear();return 'stand-not-ready' as const}
  if(!groundReady(site.origin,false)){clear();return 'origin-not-ready' as const}
  if(!root){
   const p=site.origin,owner='zodiac:original-ox:pine-chop';
   const parent=new Entity(owner);
   try{
    parent.setPosition(p.east,p.height,-p.north);
    for(const [i,[x,y,z,w,h,d,c]] of oxPropBoxes.entries()){
     const box=new Entity('original-ox-prop-'+i);box.addComponent('render',{type:'box',material:material(c)});
     box.setLocalPosition(x,y,z);box.setLocalScale(w,h,d);parent.addChild(box);
    }
    const marker=new Entity('original-ox-stone');marker.addComponent('render',{type:'box',material:material('e8bc65',true)});
    marker.setLocalPosition(0,.55,0);marker.setLocalScale(.25,.34,.14);parent.addChild(marker);
    release=support.registerSurface({id:owner,domainId:'town',chunkId:'town-core',bounds:{west:p.east-.72,east:p.east+.72,south:p.north-.72,north:p.north+.72,bottomH:p.height-.9,topH:p.height+.9},sample:()=>null,blocksBody:q=>oxSourceBlocksFoot(q.east,q.north,q.standH)});
    app.root.addChild(parent);root=parent;stone=marker;
   }catch(e){parent.destroy();clear();throw e}
  }
  stone!.enabled=view!.stones.some(s=>s.id==='ox'&&s.phase==='origin');
  return 'mounted' as const;
 }
 return {sync,ready:(point:StarStoneLocation)=>!!root?.enabled&&!!stone?.enabled&&matches(point,oxSource.stand),dispose:clear};
}
