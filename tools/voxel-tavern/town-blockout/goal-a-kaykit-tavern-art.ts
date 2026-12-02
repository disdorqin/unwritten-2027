import {Box3,BufferAttribute,BufferGeometry,Color,DataTexture,Group,InstancedMesh,Matrix4,MeshLambertMaterial,NearestFilter,RGBAFormat,SRGBColorSpace,Vector3} from 'three';
import barrel from '../../../assets-source/goal-world/underground/kaykit-tavern/barrel_small.json';
import bottleA from '../../../assets-source/goal-world/underground/kaykit-tavern/bottle_A_labeled_green.json';
import bottleB from '../../../assets-source/goal-world/underground/kaykit-tavern/bottle_B_brown.json';
import bottleC from '../../../assets-source/goal-world/underground/kaykit-tavern/bottle_C_green.json';
import plates from '../../../assets-source/goal-world/underground/kaykit-tavern/plate_stack.json';
import atlas from '../../../assets-source/goal-world/underground/kaykit-tavern/atlas.json';
import stool from '../../../assets-source/goal-world/underground/kaykit-tavern/stool.json';
import plate from '../../../assets-source/goal-world/underground/kaykit-tavern/plate.json';
import food from '../../../assets-source/goal-world/underground/kaykit-tavern/plate_food_A.json';
import candle from '../../../assets-source/goal-world/underground/kaykit-tavern/candle_lit.json';
import type {C2R30TavernPiece} from './town-c2-r30-tavern.js';

const sources={barrel,bottleA,bottleB,bottleC,plates,stool,plate,food,candle};
type Model=keyof typeof sources;
type MeshSource=typeof barrel;
const unpack=(s:string)=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
/** Original KayKit CC0 glTF vertex/index/normal/UV buffers, not voxelized substitutes. */
function geometry(source:MeshSource){
 const bytes=unpack(source.bin),g=new BufferGeometry(),p=source.primitives[0]!;
 function attr(index:number,size:number){
  const a=source.accessors[index]!,view=source.bufferViews[a.bufferView]!;
  const offset=view.byteOffset+(('byteOffset' in a?Number(a.byteOffset):0)||0);
  return new BufferAttribute(new Float32Array(bytes.buffer,offset,a.count*size).slice(),size);
 }
 g.setAttribute('position',attr(p.attributes.POSITION,3));
 g.setAttribute('normal',attr(p.attributes.NORMAL,3));
 g.setAttribute('uv',attr(p.attributes.TEXCOORD_0,2));
 const a=source.accessors[p.indices]!,view=source.bufferViews[a.bufferView]!;
 const idx=a.componentType===5125?new Uint32Array(bytes.buffer,view.byteOffset,a.count):new Uint16Array(bytes.buffer,view.byteOffset,a.count);
 g.setIndex(new BufferAttribute(idx.slice(),1));g.computeBoundingBox();
 return g;
}
function texture(){
 const data=unpack(atlas.rle),view=new DataView(data.buffer),rgba=new Uint8Array(atlas.size*atlas.size*4);
 let at=0;
 for(let i=0;i<data.length;i+=6){const count=view.getUint16(i,true);for(let n=0;n<count;n++){rgba.set(data.subarray(i+2,i+6),at);at+=4}}
 if(at!==rgba.length)throw Error('incomplete KayKit atlas');
 const tex=new DataTexture(rgba,atlas.size,atlas.size,RGBAFormat);
 tex.name='KayKit Dungeon 1.1 atlas / 256px nearest derivative';tex.colorSpace=SRGBColorSpace;
 tex.magFilter=tex.minFilter=NearestFilter;tex.flipY=false;tex.needsUpdate=true;
 return tex;
}
export function kaykitTavernReplaces(p:C2R30TavernPiece){
 return p.role==='barrel'||(p.zone==='bar'&&p.role==='prop')||
   (p.zone==='seating'&&p.role==='prop'&&p.y===1.72);
}
type Placement={model:Model;e:number;n:number;y:number;w:number;h:number;d:number;yaw:number;tint:number};
export function mountGoalAKaykitTavern(parent:Group,pieces:readonly C2R30TavernPiece[]){
 const rows:Placement[]=[];
 let i=0;
 for(const p of pieces){
  if(p.role==='barrel'&&p.solid){
   rows.push({model:'barrel',e:p.e,n:p.n,y:p.y,w:p.w,h:p.h,d:p.d,yaw:(i++%4)*Math.PI/2,tint:0xe1c4a3});
  }else if(p.zone==='bar'&&p.role==='prop'){
   const model:Model=(['bottleA','bottleB','bottleC','bottleA','plates'] as const)[i%5]!;
   rows.push({model,e:p.e,n:p.n,y:p.y-.12,w:p.w*(.86+(i%3)*.12),h:p.h*(.75+(i%4)*.17),d:p.d,yaw:i++*.83,tint:0xf2dec1});
  }else if(p.zone==='seating'&&p.role==='prop'&&p.y===1.72){
   rows.push({model:'bottleB',e:p.e,n:p.n,y:1.67,w:p.w,h:.30,d:p.d,yaw:i++*.9,tint:0xd8c9af});
  }
 }
 return mountPlacements(parent,rows,'props');
}
type ShellPiece={id:string;e:number;n:number;y:number;w:number;h:number;d:number;solid:boolean};
/** Replace only the old stool visuals and tableware. Keep original shell
 * collision boxes and table surfaces; food/candles are not loot or lights. */
export function kaykitShellReplaces(p:ShellPiece){
 return /^tavern\/(stool(?:-seat)?|plate)\//.test(p.id);
}
export function mountGoalAKaykitFurniture(parent:Group,pieces:readonly ShellPiece[]){
 const rows:Placement[]=[];
 for(const p of pieces){
  if(p.id.startsWith('tavern/stool/')){
   const seat=pieces.find(q=>q.id==='tavern/stool-seat/'+p.id.split('/').at(-1));
   if(seat)rows.push({model:'stool',e:p.e,n:p.n,y:0,w:seat.w,h:seat.y+seat.h/2,d:seat.d,yaw:0,tint:0x9d8e78});
  }
  if(p.id.startsWith('tavern/table/')){
   const top=p.y+p.h/2;
   rows.push({model:p.n<18?'food':'plate',e:p.e-.28,n:p.n,y:top,w:.43,h:.28,d:.43,yaw:0,tint:0xffdfbc});
   rows.push({model:'candle',e:p.e+.39,n:p.n+.26,y:top,w:.12,h:.30,d:.12,yaw:0,tint:0xffe4c7});
   rows.push({model:'bottleB',e:p.e+.31,n:p.n-.24,y:top,w:.16,h:.28,d:.16,yaw:.5,tint:0xdfcaaf});
  }
 }
 return mountPlacements(parent,rows,'furniture');
}
function mountPlacements(parent:Group,rows:Placement[],space:string){
 const group=new Group();group.name='goal-a/kaykit-tavern-'+space;
 const map=texture(),mat=new MeshLambertMaterial({map,color:0xffffff});
 const owned:InstancedMesh[]=[];
 for(const model of Object.keys(sources) as Model[]){
  const items=rows.filter(p=>p.model===model);if(!items.length)continue;
  const g=geometry(sources[model] as MeshSource),b=g.boundingBox!,size=b.getSize(new Vector3()),centre=b.getCenter(new Vector3());
  g.translate(-centre.x,-b.min.y,-centre.z);g.computeBoundingBox();
  const batch=new InstancedMesh(g,mat,items.length);batch.name=group.name+'/'+model;
  const pose=new Matrix4(),scale=new Matrix4(),rot=new Matrix4(),color=new Color();
  items.forEach((p,index)=>{
   const factor=Math.min(p.w/size.x,p.h/size.y,p.d/size.z),fit=p.model==='barrel'||p.model==='stool';
   pose.makeTranslation(p.e,p.y,-p.n).multiply(rot.makeRotationY(p.yaw)).multiply(scale.makeScale(fit?p.w/size.x:factor,fit?p.h/size.y:factor,fit?p.d/size.z:factor));
   batch.setMatrixAt(index,pose);batch.setColorAt(index,color.setHex(p.tint));
  });
  batch.computeBoundingBox();batch.computeBoundingSphere();
  batch.userData={owner:'goal-a',domainId:'underground/warrior-city',spaceId:'tavern',assetId:'kaykit-tavern/'+space+'/'+model,partId:'mesh',prototypeId:'kaykit-dungeon-1.1/'+model,revision:'r1',state:'S1',kind:'instance',resourceOwner:'goal-a/kaykit-tavern',supportId:'c2-tavern-original-solid',bounds:{min:batch.boundingBox!.min.toArray(),max:batch.boundingBox!.max.toArray()},license:'CC0',source:'KayKit Dungeon 1.1 FREE by Kay Lousberg'};
  group.add(batch);owned.push(batch);
 }
 parent.add(group);let disposed=false;
 return {group,count:rows.length,dispose(){if(disposed)return;disposed=true;group.removeFromParent();owned.forEach(m=>{m.dispose();m.geometry.dispose()});mat.dispose();map.dispose();group.clear()}};
}
