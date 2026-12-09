import {Color,Entity,StandardMaterial,type Application} from 'playcanvas';
import {zodiacStarStoneIds,type StarStoneLocation} from '../../../shared/zodiac-star-stones';
import type {ZodiacView} from '../network/zodiac-activity-bridge';
import type {loadOriginalTownOffice} from '../world/original-town-office';
type Office=Awaited<ReturnType<typeof loadOriginalTownOffice>>;
const exact=(a:StarStoneLocation|undefined,b:{east:number;north:number;height:number})=>!!a&&a.layer==='town'&&Math.hypot(a.east-b.east,a.north-b.north,a.height-b.height)<.001;
const ring={east:195.9,north:225,height:12.33};
export function createZodiacOfficeSite(app:Application,office:Office|undefined){
 const material=new StandardMaterial();material.diffuse=new Color(0xe8/255,0xbc/255,0x65/255);material.emissive=new Color(0x56/255,0x31/255,0);material.update();
 const group=new Entity('original-office-zodiac');app.root.addChild(group);
 const markers=new Map<string,Entity>();
 let sourceReady=false,mouseReady=false,ringReady=false;
 const marker=(id:string,p:{east:number;north:number;height:number},lift:number)=>{
  let e=markers.get(id);if(!e){e=new Entity(id);e.addComponent('render',{type:'box',material});e.setLocalScale(.25,.34,.14);group.addChild(e);markers.set(id,e);}
  e.setPosition(p.east,p.height+lift,-p.north);
 };
 function sync(view:ZodiacView|undefined,mounted:boolean,ground:(p:StarStoneLocation)=>boolean){
  const live=new Set<string>(),cellar=office?.envelope.cellar;
  sourceReady=!!office&&mounted&&view?.domainId==='town';
  ringReady=sourceReady&&exact(view?.ring,ring)&&ground(view!.ring);
  const site=view?.sites.find(s=>s.id==='mouse');
  mouseReady=!!cellar&&sourceReady&&!!site&&!site.authoredArt&&site.preparationKind==='guide'&&site.steps===1&&exact(site.stand,cellar.stand)&&exact(site.origin,cellar.stone)&&exact(site.prepareStand,cellar.guide)&&ground(site.stand)&&ground(site.prepareStand!);
  if(mouseReady&&view!.stones.some(s=>s.id==='mouse'&&s.phase==='origin')){
   marker('original-office-mouse-stone',cellar!.stone,.55);live.add('original-office-mouse-stone');
  }
  if(ringReady)for(const s of view!.stones){
   if(s.phase!=='ring')continue;
   const p=office!.envelope.socketPoints[zodiacStarStoneIds.indexOf(s.id)];
   if(!p)continue;
   const id='original-office-ring:'+s.id;marker(id,p,0);live.add(id);
  }
  for(const [id,e] of markers)if(!live.has(id)){e.destroy();markers.delete(id);}
 }
 return {sync,ready(point:StarStoneLocation,kind:'site'|'prepare-site'|'ring'){
  if(kind==='ring')return ringReady&&exact(point,ring);
  if(!mouseReady||!office||!markers.has('original-office-mouse-stone'))return false;
  return exact(point,kind==='site'?office.envelope.cellar.stand:office.envelope.cellar.guide);
 },dispose(){markers.clear();group.destroy();material.destroy();}};
}
