import {BoxGeometry,Group,Mesh,MeshLambertMaterial,OctahedronGeometry} from 'three';
import {palaceStoneMap} from './goal-a-palace-masonry.js';

type Point=Readonly<{east:number;north:number;height:number}>;
type Solid=Readonly<{e:number;n:number;y:number;w:number;d:number;h:number}>;
const floor=-2.4;
// Reuse the original U-11 vault reserve (N128..166), not a new realm.
// The 7.2m opening, wall shoulders and original datum stay unchanged.
export const r30VaultEnvelope=Object.freeze({minEast:-10,maxEast:10,minNorth:126,maxNorth:167});
export const r30NavigationCoreSocket=Object.freeze({
 id:'vault/navigation-core',foot:{east:0,north:142.8,height:floor},
 aim:{east:0,north:144,height:floor+1.02},
});
const horizontal=(p:Solid,e:number,n:number,r:number)=>Math.hypot(Math.max(0,Math.abs(e-p.e)-p.w/2),Math.max(0,Math.abs(n-p.n)-p.d/2))<r;
export function mountR30VaultInterior(parent:Group,readOpen:()=>boolean){
 const group=new Group();group.name='r30-vault-interior';parent.add(group);
 const geo=new BoxGeometry(),crystalGeo=new OctahedronGeometry(.34,0),map=palaceStoneMap();
 const rock=new MeshLambertMaterial({color:0x51515a,map});
 const dark=new MeshLambertMaterial({color:0x313942,map});
 const metal=new MeshLambertMaterial({color:0x9b8157,map});
 const crystal=new MeshLambertMaterial({color:0x96c7ca,emissive:0x153436});
 const solids:Solid[]=[];
 function block(name:string,e:number,n:number,y:number,w:number,d:number,h:number,mat:MeshLambertMaterial,solid=false){
  const mesh=new Mesh(geo,mat);mesh.name=name;mesh.position.set(e,y+h/2,-n);mesh.scale.set(w,h,d);group.add(mesh);
  if(solid)solids.push({e,n,y,w,d,h});return mesh;
 }
 // The reserve's decorative tiles are not the walking slab; this continuous
 // foundation bridges the old forecourt seam, exactly at the real floor.
 block('vault-threshold-floor',0,127,floor-.25,7.2,2,.25,rock);
 block('vault-chamber-floor',0,147.5,floor-.25,19,39,.25,rock);
 for(const e of [-3.85,3.85])block('vault-threshold-wall',e,127,floor,.5,2,9,rock,true);
 for(const e of [-9.75,9.75])block('vault-side-wall',e,147.5,floor,.5,39,11.5,rock,true);
 for(const e of [-6.65,6.65])block('vault-entry-shoulder',e,128,floor,6.1,.50,11.5,rock,true);
 // The core chamber is a visible, solid blind rear wall; never a shortcut.
 block('vault-core-chamber-sealed-back',0,166.75,floor,20,.5,11.5,dark,true);
 block('vault-threshold-ceiling',0,127,floor+9,7.2,2,.28,rock);
 block('vault-chamber-ceiling',0,147.5,floor+11.5,19,39,.3,rock);
 // Existing U-11 sealed display bases and central dais need real solids.
 for(const e of [-6.5,6.5])for(const n of [137,146,155])
  block('vault-display-base',e,n,floor,2.8,2.3,1.15,rock,true);
 block('vault-central-dais-base',0,154,floor,5.3,5.3,1.55,rock,true);
 // Navigation core is the original three-part aircraft's cyan crystal and
 // metal cradle. It is a visual only until the vault authority grants it.
 block('vault-navigation-core-plinth',0,144,floor,.9,.9,.62,dark,true);
 block('vault-navigation-core-cradle',0,144,floor+.62,.72,.72,.12,metal);
 const core=new Mesh(crystalGeo,crystal);core.name='vault/navigation-core';
 core.position.set(0,floor+1.02,-144);group.add(core);
 let disposed=false;
 function isOpen(){return !disposed&&readOpen()===true;}
 function floorAt(e:number,n:number){
  if(!isOpen()||![e,n].every(Number.isFinite))return;
  if(n>=126&&n<=128&&Math.abs(e)<=3.6||n>=128&&n<=167&&Math.abs(e)<=9.5)return floor;
 }
 function blocks(e:number,n:number,radius:number,height:number){
  if(!isOpen())return n+radius>126;
  return solids.some(s=>s.y<floor+height&&s.y+s.h>floor&&horizontal(s,e,n,radius));
 }
 function clearanceAt(n:number){return n<128?9:11.5;}
 function sync(){group.visible=isOpen();}
 sync();
 return {group,core,site:r30NavigationCoreSocket,floorAt,blocks,clearanceAt,sync,
  dispose(){if(disposed)return;disposed=true;group.removeFromParent();geo.dispose();crystalGeo.dispose();map.dispose();for(const m of [rock,dark,metal,crystal])m.dispose();group.clear();}};
}
