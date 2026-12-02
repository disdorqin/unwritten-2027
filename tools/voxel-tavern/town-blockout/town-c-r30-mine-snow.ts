import {BufferAttribute,BufferGeometry,Color,Group,Mesh,MeshLambertMaterial,Raycaster,Vector3} from 'three';
import type {R30EncounterSite} from './town-c-r30-encounter-survey.js';
type Point=Readonly<{east:number;north:number;height:number}>;
type Foot=Point&Readonly<{domainId:string}>;
type Passage=Readonly<{floor:number;waterDepth:number}>;
export type R30MineSnowSite=Readonly<{id:string;domainId:'underground/mine';center:Point;radius:number}>;
const domain='underground/mine' as const, radius=.60;
const finite=(p:Point)=>[p.east,p.north,p.height].every(Number.isFinite);
const v=(p:Point)=>new Vector3(p.east,p.height,-p.north);
const world=(p:Vector3):Point=>({east:p.x,north:-p.z,height:p.y});
/** Six snow sources beside the six already surveyed snow-clump groups.
 * No spawn/inventory grant. The same mesh and measured support are available
 * to the server host and browser; these are shallow snow, not new terrain. */
export function mountR30MineSnow(parent:Group,groups:readonly R30EncounterSite[],passage:(e:number,n:number)=>Passage|undefined){
 const root=new Group();root.name='r30-mine-snow-sources';parent.add(root);
 parent.updateWorldMatrix(true,true);
 const inverse=parent.matrixWorld.clone().invert();
 const material=new MeshLambertMaterial({vertexColors:true});
 const sites:R30MineSnowSite[]=[], meshes:Mesh[]=[];
 for(const g of groups.filter(g=>g.species==='snow-clump')){
  let selected:Point|undefined;
  for(const d of [1.6,1.85,2.1]){if(selected)break;
   for(let i=0;i<16;i++){
    const a=i*Math.PI/8, e=g.center.east+d*Math.cos(a), n=g.center.north+d*Math.sin(a),q=passage(e,n);
    if(!q||q.waterDepth>0||Math.abs(q.floor-g.center.height)>.025||
      g.members.some(m=>Math.hypot(e-m.at.east,n-m.at.north)<radius+.55))continue;
    if(!Array.from({length:16},(_,k)=>{
     const t=k*Math.PI/8,p=passage(e+radius*Math.cos(t),n+radius*Math.sin(t));
     return !!p&&p.waterDepth===0&&Math.abs(p.floor-q.floor)<.025;
    }).every(Boolean))continue;
    selected={east:e,north:n,height:q.floor+.018};break;
   }
  }
  if(!selected)continue;
  const site=Object.freeze({id:'mine1/snow/'+g.id,domainId:domain,center:Object.freeze(selected),radius});
  const pos:number[]=[],colors:number[]=[],color=new Color();
  const put=(e:number,n:number,h:number,tint:number)=>{
   const p=v({east:e,north:n,height:h}).applyMatrix4(inverse);
   pos.push(p.x,p.y,p.z);color.setHex(tint);colors.push(color.r,color.g,color.b);
  };
  const points=Array.from({length:20},(_,i)=>{
   const a=i*Math.PI/10,r=radius*(.86+.12*Math.sin(i*2.1+g.center.east));
   return {e:site.center.east+r*Math.cos(a),n:site.center.north+r*Math.sin(a)};
  });
  for(let i=0;i<20;i++){
   const a=points[i],b=points[(i+1)%20];
   put(site.center.east,site.center.north,site.center.height+.009,0xd7e3ea);
   put(a.e,a.n,site.center.height,i%3?0xa6b4bf:0xb9c8d4);
   put(b.e,b.n,site.center.height,i%2?0xc8d4dd:0x9cabb8);
  }
  const geo=new BufferGeometry();geo.setAttribute('position',new BufferAttribute(new Float32Array(pos),3));geo.setAttribute('color',new BufferAttribute(new Float32Array(colors),3));geo.computeVertexNormals();geo.computeBoundingSphere();
  const mesh=new Mesh(geo,material);mesh.name=site.id;root.add(mesh);meshes.push(mesh);sites.push(site);
 }
 function supportsGather(foot:Foot,siteId:string){
  const site=sites.find(s=>s.id===siteId);
  if(!site||foot.domainId!==domain||!finite(foot)||Math.hypot(foot.east-site.center.east,foot.north-site.center.north)>1.8)return false;
  const q=passage(foot.east,foot.north);
  return !!q&&q.waterDepth===0&&Math.abs(q.floor-foot.height)<.035&&Math.abs(site.center.height-foot.height)<.15;
 }
 /** The first visible intersection has to be the actual snow mesh. */
 function aimedSite(foot:Foot,origin:Vector3,direction:Vector3){
  if(foot.domainId!==domain||!finite(foot)||![...origin.toArray(),...direction.toArray()].every(Number.isFinite)||Math.abs(direction.length()-1)>.001||direction.y>=0)return;
  if(origin.distanceTo(v({...foot,height:foot.height+1.65}))>.65)return;
  parent.updateWorldMatrix(true,true);
  const hit=new Raycaster(origin,direction,0,2.44).intersectObject(parent,true).find(h=>{for(let o:typeof h.object|null=h.object;o;o=o.parent)if(!o.visible)return false;return true;});
  if(!hit||!meshes.includes(hit.object as Mesh))return;
  const site=sites.find(s=>s.id===hit.object.name);
  return site&&supportsGather(foot,site.id)?{site,at:world(hit.point)}:undefined;
 }
 return {group:root,sites,supportsGather,aimedSite,dispose(){root.removeFromParent();meshes.forEach(m=>m.geometry.dispose());material.dispose();root.clear();}};
}
