import {Color,Entity,StandardMaterial,type Application} from 'playcanvas';
import {projectMirrorTigerCue} from '../../world-v4/legacy/q1/mirror-tiger-cue';
import type {ZodiacView} from '../network/zodiac-activity-bridge';
import type {StarStoneLocation} from '../../../shared/zodiac-star-stones';
export const tigerCircle={east:50,north:207,height:11.2,radius:2.65};
const stand={layer:'town',east:50,north:204.35,height:11.2},origin={...stand,north:205.55};
const match=(a:StarStoneLocation,b:StarStoneLocation)=>a.layer===b.layer&&Math.hypot(a.east-b.east,a.north-b.north,a.height-b.height)<.001;
export function createZodiacTigerSite(app:Application){
 const root=new Entity('original-mirror-tiger-cue');root.setPosition(50,10,-207);app.root.addChild(root);
 const material=new StandardMaterial();material.diffuse=new Color(.73,.95,.98);material.emissive=new Color(.35,.45,.46);material.update();
 const parts=Array.from({length:2},(_,i)=>{const e=new Entity('tiger-cue-'+i);e.addComponent('render',{type:'box',material});e.enabled=false;root.addChild(e);return e});
 let ready=false,orbit=false;
 function sync(view:ZodiacView|undefined,mounted:boolean,ground:(p:StarStoneLocation)=>boolean,foot:{east:number;north:number;height:number},night:boolean,epoch:number){
  const site=view?.sites.find(s=>s.id==='tiger');
  ready=mounted&&view?.domainId==='town'&&!!site&&site.preparationKind==='orbit'&&site.steps===3&&site.reach===.65&&!site.authoredArt&&match(site.stand,stand)&&match(site.origin,origin)&&ground(stand);
  orbit=ready&&site!.resting; // retain the speed cap until the server releases the orbit
  const poses=ready?projectMirrorTigerCue(view,night,foot,tigerCircle,epoch):[];
  for(const [i,e] of parts.entries()){const p=poses[i];e.enabled=!!p;if(p){e.setLocalPosition(...p.position);e.setLocalScale(...p.scale);e.setLocalEulerAngles(0,0,p.rotationZ*180/Math.PI)}}
 }
 return {sync,ready:(p:StarStoneLocation)=>ready&&match(p,stand),orbit:()=>orbit,dispose(){root.destroy();material.destroy()}};
}
