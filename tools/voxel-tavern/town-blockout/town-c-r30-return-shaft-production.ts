import {Mesh,Group} from 'three';
import type {mountWestCraterRoad} from './town-za22-crater-road';
import {mountR30ReturnShaftTrial} from './town-c-r30-return-shaft-trial';
import type {ReturnDomain,ReturnPoint,ReturnSnapshot} from '../../../src/presence/underground-return-transport';
type State=Pick<ReturnSnapshot,'dock'|'ride'|'ownRide'>;
export function mountProductionReturnShaft(o:{road:ReturnType<typeof mountWestCraterRoad>;mine:Group;parent:Group;installMineCut:(v:Float32Array)=>boolean;read:()=>State|undefined;now:()=>number}){
 const rock=o.mine.getObjectByName('underground-mine-rock'),surface=o.road.group.getObjectByName('meteor-crater-walk-mesh');
 if(!(rock as Mesh)?.isMesh||!(surface as Mesh)?.isMesh)return;
 const ground=surface as Mesh,t=mountR30ReturnShaftTrial({road:o.road,mineRock:rock as Mesh}),original=ground.geometry;
 const top=t.top.survey.axis,bottom=t.room.survey.world,yaw=t.top.survey.yaw,c=Math.cos(yaw),s=Math.sin(yaw);
 const upper=t.top.survey.approach,lower=t.room.survey.call;
 const foot=(d:ReturnDomain)=>d==='west'?upper:lower;
 if(!o.installMineCut(Float32Array.from(t.mineCut.geometry.getAttribute('position').array))){t.dispose();return;}
 ground.geometry=t.surfaceCut.geometry;
 t.root.updateMatrixWorld(true);
 const surfaceParent=o.road.group.parent??o.parent;
 surfaceParent.attach(t.top.group);surfaceParent.attach(t.shaft);o.mine.attach(t.room.group);
 t.ground.removeFromParent();t.mine.removeFromParent();
 function blocksSurface(a:ReturnPoint,b:ReturnPoint){
  const n=Math.max(1,Math.ceil(Math.hypot(b.east-a.east,b.north-a.north)/.08));
  for(let i=0;i<=n;i++){
   const f=i/n,e=a.east+(b.east-a.east)*f,k=a.north+(b.north-a.north)*f,h=a.height+(b.height-a.height)*f;
   const de=e-top.east,dn=k-top.north,x=c*de+s*dn,z=s*de-c*dn;
   if(Math.abs(x)<1.37&&Math.abs(z)<1.37)return true;
   if(t.top.worldBoxes.some(box=>h<box.max[1]&&h+1.8>box.min[1]&&e>box.min[0]-.27&&e<box.max[0]+.27&&-k>box.min[2]-.27&&-k<box.max[2]+.27))return true;
  }return false;
 }
 function supportsDeparture(p:ReturnPoint&{domainId:string}){
  if(p.domainId!=='west'&&p.domainId!=='underground/mine')return false;
  const q=foot(p.domainId);return Math.hypot(q.east-p.east,q.north-p.north)<=.4&&Math.abs(q.height-p.height)<=.035&&(p.domainId!=='west'||!blocksSurface(p,p));
 }
 function sync(){
  const state=o.read(),r=state?.ride,elapsed=r?Math.max(0,Math.min(25000,o.now()-r.departedAt)):0;
  const direction=r?r.toDomain==='west'?'up':'down':state?.dock==='west'?'down':'up';
  const p=t.present(direction,elapsed/25000);
  if(!r||!state?.ownRide)return;
  const a=foot(r.fromDomain),b=foot(r.toDomain),entry=Math.min(1,elapsed/650),exit=Math.max(0,(elapsed-24350)/650);
  return {arrived:elapsed===25000,progress:elapsed/25000,eye:{east:top.east+(a.east-top.east)*(1-entry)+(b.east-top.east)*exit,north:top.north+(a.north-top.north)*(1-entry)+(b.north-top.north)*exit,height:p.height+1.65+(a.height-(r.fromDomain==='west'?top.height:bottom.height))*(1-entry)+(b.height-(r.toDomain==='west'?top.height:bottom.height))*exit}};
 }
 return {foot,room:t.room,blocksSurface,supportsDeparture,sync,dispose(){ground.geometry=original;t.shaft.removeFromParent();t.dispose();}};
}
