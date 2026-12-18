import {BoxGeometry,Color,Group,InstancedMesh,MeshLambertMaterial,Object3D} from 'three';
import {frontRepairShape as shape,frontRepairKeys as keys,frontRepairStaticParts as staticParts,frontRepairDynamicParts as dynamicParts,type FrontRepairPart as Part} from '../../../src/shared/original-front-repair-parts';
import type {RepairAnchors} from './town-cable-repair-host';
import type {Za36CableRepairState} from './town-za36-cable-repair';
type SiteKey=keyof RepairAnchors;
type Foot=Readonly<{east:number;north:number;height:number}>;
type Site=Foot&{key:SiteKey;halfWidth:number;halfDepth:number;top:number;foundationDepth:number};
type Input={owner:Group;cablePath:readonly Foot[];anchors:RepairAnchors;supportAt:(e:number,n:number)=>number|undefined;blocked:(e:number,n:number,h:number,r:number,b:number)=>boolean};
/** Select a real supported fixture footprint near the authored repair area.
 * Return its actual interaction anchor; the host must consume this position
 * rather than retaining an obsolete action coordinate. Never guess elevation. */
export function mountNightBFrontRepairProps(input:Input){
 const sites:Site[]=[];
 if(input.cablePath.length<2||input.cablePath.some(p=>![p.east,p.north,p.height].every(Number.isFinite)))return {ready:false as const,reason:'repair-fixture-missing-cable-survey'};
 for(const key of keys){
  const a=input.anchors[key],s=shape[key];let found:Site|undefined;
  for(const distance of key==='weightFrame'?[1.05,1.3,1.5,1.75,2,2.5,3,3.5,4]:[1.05,1.3,1.5,1.75,2]){
   if(found)break;
   for(const [dx,dn] of [[1,0],[-1,0],[0,1],[0,-1],[.707,.707],[-.707,.707],[.707,-.707],[-.707,-.707]]){
    const east=a.east+distance*dx!,north=a.north+distance*dn!;
    if(sites.some(p=>Math.abs(p.east-east)<p.halfWidth+s.w/2+.35&&Math.abs(p.north-north)<p.halfDepth+s.d/2+.35))continue;
    const points=[[-s.w/2,-s.d/2],[-s.w/2,s.d/2],[s.w/2,-s.d/2],[s.w/2,s.d/2],[0,0]];
    const hs=points.map(([x,z])=>input.supportAt(east+x!,north+z!));
    if(hs.some(h=>h===undefined||!Number.isFinite(h)))continue;
    const low=Math.min(...hs as number[]),height=Math.max(...hs as number[]),foundationDepth=height-low;
    if(foundationDepth>(key==='cableWheel'?.6:.18))continue;
    if(points.some(([x,z],i)=>input.blocked(east+x!,north+z!,hs[i]!, .055,s.h+height-hs[i]!)))continue;
    // Include both actual cabin lanes, the 2.78m upper body and a .10m buffer.
    if(input.cablePath.some(p=>[-1.55,1.55].some(dx=>Math.abs(p.east+dx-east)<1.22+s.w/2&&Math.abs(p.north-north)<1.575+s.d/2&&p.height+2.88>low&&p.height-.10<height+s.h)))continue;
    found={key,east,north,height,halfWidth:s.w/2,halfDepth:s.d/2,top:s.h,foundationDepth};break;
   }
  }
  if(!found)return {ready:false as const,reason:'repair-fixture-site:'+key};
  sites.push(found);
 }
 const group=new Group();group.name='night-b-front-repair-fixtures';
 const cube=new BoxGeometry(),material=new MeshLambertMaterial({color:'#ffffff'}),obj=new Object3D(),tint=new Color();
 const entries=sites.map(site=>{
  const root=new Group();root.name='night-b-front-fault-'+site.key;root.position.set(site.east,site.height,-site.north);group.add(root);
  const staticList=staticParts(site.key,site.foundationDepth),dynamicList=dynamicParts(site.key,undefined);
  const fixed=new InstancedMesh(cube,material,staticList.length),moving=new InstancedMesh(cube,material,dynamicList.length);
  fixed.name='repair-body-and-tools';moving.name='repair-authoritative-parts';root.add(fixed,moving);
  function draw(mesh:InstancedMesh,parts:Part[]){
   parts.forEach((p,i)=>{obj.position.set(p.x,p.y,p.z);obj.rotation.set(p.pitch??0,p.yaw??0,0);obj.scale.set(p.w,p.h,p.d);obj.updateMatrix();mesh.setMatrixAt(i,obj.matrix);mesh.setColorAt(i,tint.set(p.color));});
   mesh.instanceMatrix.needsUpdate=true;if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;mesh.computeBoundingSphere();
  }
  draw(fixed,staticList);draw(moving,dynamicList);
  return {site,fixed,moving,draw};
 });
 input.owner.add(group);let disposed=false,version=-1,interrupted=false;
 function sync(s:Za36CableRepairState|undefined){
  if(disposed)return;
  if(!s){interrupted=true;return;} // keep last confirmed appearance during a transport gap
  if(s.line!==1||(!interrupted&&s.version<=version))return;
  interrupted=false;version=s.version;
  for(const e of entries)e.draw(e.moving,dynamicParts(e.site.key,s));
  group.userData.repairVersion=version;
 }
 function blocked(e:number,n:number,h:number,r=.27,b=1.8){
  return !disposed&&sites.some(s=>h+b>s.height-s.foundationDepth&&h<s.height+s.top&&Math.hypot(Math.max(0,Math.abs(e-s.east)-s.halfWidth),Math.max(0,Math.abs(n-s.north)-s.halfDepth))<r);
 }
 const anchors=Object.freeze(Object.fromEntries(sites.map(s=>[s.key,Object.freeze({east:s.east,north:s.north})]))) as RepairAnchors;
 return {ready:true as const,group,sites,anchors,sync,blocked,dispose(){if(disposed)return;disposed=true;group.removeFromParent();for(const e of entries){e.fixed.dispose();e.moving.dispose();}cube.dispose();material.dispose();group.clear();}};
}
