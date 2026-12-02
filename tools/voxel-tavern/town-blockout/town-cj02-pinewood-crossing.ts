import {BoxGeometry,CylinderGeometry,Color,Group,InstancedMesh,Matrix4,Mesh,MeshLambertMaterial} from 'three';
import {makeCampGrain} from './town-c-r30-camp-art';
import type {Box} from './landmark-kit';
/** N470 original fallen-tree crossing, fitted to actual banks. No change
 * to water physics, terrain or the existing player movement rules. */
export function mountPinewoodLogCrossing(heightAt:(e:number,n:number)=>number){
 const group=new Group();group.name='cj02/pinewood/log-bridge';
 const west=224,east=255,north=470,width=1.64,top=5.72;
 const floors:Box[]=[],colliders:Box[]=[];
 const supported=[west,east].every(e=>[-.55,0,.55].every(d=>{
  const h=heightAt(e,north+d);return Number.isFinite(h)&&Math.abs(h-top)<=.40;
 }));
 if(!supported)return {group,floors,colliders,ready:false as const,dispose(){group.removeFromParent()}};
 const map=makeCampGrain('wood'),timber=new MeshLambertMaterial({map}),plank=new MeshLambertMaterial({map,color:0xd0b58d});
 const geo=new BoxGeometry(),logGeo=new CylinderGeometry(.39,.53,east-west,8),bark=new MeshLambertMaterial({map,color:0x755940});
 const log=new Mesh(logGeo,bark);log.rotation.z=Math.PI/2;log.position.set((west+east)/2,top-.70,-north);group.add(log);
 const core=new Mesh(geo,plank);core.position.set((west+east)/2,top-.108,-north);core.scale.set(east-west,.144,width);group.add(core);
 floors.push({min:[west,top-.18,-north-width/2],max:[east,top,-north+width/2]});
 const rows:{e:number;n:number;y:number;w:number;h:number;d:number;shade:number}[]=[];
 function box(e:number,n:number,y:number,w:number,h:number,d:number,shade:number,solid=false){
  rows.push({e,n,y,w,h,d,shade});if(solid)colliders.push({min:[e-w/2,y-h/2,-n-d/2],max:[e+w/2,y+h/2,-n+d/2]});
 }
 for(let e=west+1;e<east;e+=5.8)for(const side of [-1,1]){
  const n=north+side*.49,bed=heightAt(e,n),cap=top-.19;
  if(!Number.isFinite(bed)||bed>=cap)continue;
  const h=cap-bed+.12;box(e,n,cap-h/2,.29,h,.29,0x795c41);
 }
 for(const side of [-1,1]){
  const n=north+side*(width/2-.045);
  box((west+east)/2,n,top+.83,east-west-.5,.115,.13,0xa3835a,true);
  for(let e=west+.50;e<east-.25;e+=2.1)box(e,n,top+.45,.13,.90,.13,0x8b6d4c,true);
 }
 const count=Math.ceil((east-west)/.40);
 for(let i=0;i<count;i++){const l=(east-west)/count;box(west+(i+.5)*l,north,top-.018,l-.018,.036,width-.14,i%4?0xa6865e:0xbe9d74);}
 const batch=new InstancedMesh(geo,timber,rows.length),matrix=new Matrix4(),color=new Color();
 rows.forEach((p,i)=>{matrix.makeScale(p.w,p.h,p.d).setPosition(p.e,p.y,-p.n);batch.setMatrixAt(i,matrix);batch.setColorAt(i,color.setHex(p.shade))});
 batch.computeBoundingSphere();batch.name='cj02/pinewood/log-bridge-timber';batch.userData={owner:'C-J02',assetId:batch.name,spaceId:'pinewood/log-bridge',prototypeId:'wood/beam',kind:'instance',resourceOwner:'cj02/log-crossing',revision:'r1'};group.add(batch);
 let disposed=false;
 return {group,floors,colliders,ready:true as const,west,east,north,top,dispose(){if(disposed)return;disposed=true;group.removeFromParent();batch.dispose();geo.dispose();logGeo.dispose();timber.dispose();plank.dispose();bark.dispose();map.dispose();group.clear()}};
}

