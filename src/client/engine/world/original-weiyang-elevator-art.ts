import {Entity,StandardMaterial,Color} from 'playcanvas';
import type {ElevatorPacket,ElevatorDeck} from '../../../shared/goal-b-elevator-wire';
import {weiyangDeckHeights,weiyangElevatorPose} from '../../../shared/weiyang-elevator-presentation';
/** Native reproduction of the original ring builder's exact shaft, car,
 * jambs, leaves and retractable sill dimensions (X=east,Z=-north).
 * No local passenger, timer, or transport authority. */
export function createOriginalWeiyangElevatorArt(parent:Entity){
 const root=new Entity('weiyang-central-elevator-core');root.setPosition(256,0,-256);root.enabled=false;parent.addChild(root);
 const material=(rgb:number,metalness:number,roughness:number)=>{
  const m=new StandardMaterial();m.diffuse=new Color(((rgb>>16)&255)/255,((rgb>>8)&255)/255,(rgb&255)/255);
  m.useMetalness=true;m.metalness=metalness;m.gloss=1-roughness;m.update();return m;
 };
 const hull=material(0x374553,.24,.83),patch=material(0x56616a,.12,.9),deck=material(0x313c44,.08,.94),brass=material(0xb39a72,.42,.68),lamp=material(0x9bcdd9,0,.8);
 lamp.emissive=new Color(.4,.65,.7);lamp.update();
 const box=(p:Entity,name:string,m:StandardMaterial,x:number,y:number,z:number,w:number,h:number,d:number)=>{
  const e=new Entity(name);e.addComponent('render',{type:'box',material:m});e.setLocalPosition(x,y,z);e.setLocalScale(w,h,d);p.addChild(e);return e;
 };
 for(const [x,z] of [[-2.15,0],[2.15,0],[0,-2.15],[-1.25,2.15],[1.25,2.15]])box(root,'weiyang-elevator-open-shaft-guide',hull,x,1.62,z,.12,15.4,.12);
 const car=new Entity('weiyang-elevator-open-car');root.addChild(car);
 box(car,'weiyang-elevator-car-platform',deck,0,-.06,0,3,.12,3);
 box(car,'weiyang-elevator-car-back-wall',patch,0,1.15,-1.46,2.9,2.3,.08);
 box(car,'weiyang-elevator-car-left-wall',patch,-1.46,1.15,0,.08,2.3,2.9);
 box(car,'weiyang-elevator-car-right-wall',patch,1.46,1.15,0,.08,2.3,2.9);
 const landings=new Map<ElevatorDeck,{left:Entity;right:Entity;sill:Entity}>();
 for(const id of ['lower','middle','upper'] as const){
  const y=weiyangDeckHeights[id];
  box(root,'weiyang-'+id+'-elevator-jamb-left',brass,-1.02,y+1.35,1.33,.18,2.7,.18);
  box(root,'weiyang-'+id+'-elevator-jamb-right',brass,1.02,y+1.35,1.33,.18,2.7,.18);
  const left=box(root,'weiyang-'+id+'-elevator-door-left',patch,-.6,y+1.35,1.62,1.2,2.7,.12);
  const right=box(root,'weiyang-'+id+'-elevator-door-right',patch,.6,y+1.35,1.62,1.2,2.7,.12);
  const sill=box(root,'weiyang-'+id+'-elevator-threshold',brass,0,y-.06,1.95,1.8,.12,.94);
  box(root,'weiyang-'+id+'-elevator-call-light',lamp,1.22,y+1.6,1.33,.08,.3,.08);
  landings.set(id,{left,right,sill});
 }
 let prior:ElevatorPacket|undefined,shown=false;
 return {sync(visible:boolean,packet:ElevatorPacket|undefined){
  if(shown!==visible){root.enabled=visible;shown=visible;prior=undefined;}
  if(!visible||packet===prior&&packet!==undefined)return;
  prior=packet;const pose=weiyangElevatorPose(packet);car.enabled=!!pose;
  if(pose)car.setLocalPosition(0,pose.height,0);
  for(const [id,{left,right,sill}] of landings){const f=pose?.doors[id]??0,y=weiyangDeckHeights[id];left.setLocalPosition(-.6-f*1.2,y+1.35,1.62);right.setLocalPosition(.6+f*1.2,y+1.35,1.62);sill.enabled=pose?.dock===id;}
 },dispose(){root.destroy();for(const m of [hull,patch,deck,brass,lamp])m.destroy();}};
}
