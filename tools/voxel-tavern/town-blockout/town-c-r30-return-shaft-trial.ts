import {BoxGeometry,BufferAttribute,BufferGeometry,Color,DoubleSide,Group,InstancedMesh,Matrix4,Mesh,MeshLambertMaterial,Vector3} from 'three';
import {buildBR30ReturnHeadframe} from './town-b-r30-return-headframe';
import {mountR30ReturnRelocationCandidate,r30ReturnRelocationCandidate as plan} from './town-c-r30-return-relocation-candidate';
import {r30ReturnBay} from '../../../src/shared/town-c-r30-return-bay';
import type {mountWestCraterRoad} from './town-za22-crater-road';
import {makeCampGrain} from './town-c-r30-camp-art';
type V={x:number;z:number;attributes:number[][]};
type Point=Readonly<{east:number;north:number;height:number}>;
/** Attribute-preserving split of the exact crater triangles at the return
 * opening. This prepares a detached candidate; never changes road.heightAt,
 * the live collision index, the source geometry or the first-fall mouth. */
export function cutR30ReturnSurface(mesh:Mesh,axis:Point,yaw:number){
 mesh.updateWorldMatrix(true,false);
 const source=mesh.geometry.index?mesh.geometry.toNonIndexed():mesh.geometry;
 const names=Object.keys(source.attributes),attrs=names.map(n=>source.getAttribute(n)),pi=names.indexOf('position');
 const output=attrs.map(()=>[] as number[]),v=new Vector3(),c=Math.cos(yaw),s=Math.sin(yaw);
 const vertex=(i:number):V=>{
  const data=attrs.map(a=>Array.from({length:a.itemSize},(_,j)=>a.getComponent(i,j)));
  const p=data[pi]!;v.set(p[0]!,p[1]!,p[2]!).applyMatrix4(mesh.matrixWorld);
  const de=v.x-axis.east,dn=-v.z-axis.north;
  return {x:c*de+s*dn,z:s*de-c*dn,attributes:data};
 };
 const clip=(poly:V[],dim:'x'|'z',bound:number,greater:boolean)=>{
  const result:V[]=[];
  for(let i=0;i<poly.length;i++){
   const a=poly[i]!,b=poly[(i+1)%poly.length]!,inside=(p:V)=>greater?p[dim]>=bound:p[dim]<=bound;
   if(inside(a))result.push(a);
   if(inside(a)!==inside(b)){
    const t=(bound-a[dim])/(b[dim]-a[dim]);
    result.push({x:a.x+(b.x-a.x)*t,z:a.z+(b.z-a.z)*t,attributes:a.attributes.map((row,k)=>row.map((u,j)=>u+(b.attributes[k]![j]!-u)*t))});
   }
  }return result;
 };
 const area=(p:V[])=>Math.abs(p.reduce((sum,a,i)=>{const b=p[(i+1)%p.length]!;return sum+a.x*b.z-b.x*a.z},0))/2;
 const emit=(p:V[])=>{
  let kept=0;
  for(let j=1;j+1<p.length;j++){
   const tri=[p[0]!,p[j]!,p[j+1]!],a=area(tri);if(a<1e-10)continue;
   kept+=a;for(const u of tri)u.attributes.forEach((row,k)=>output[k]!.push(...row));
  }return kept;
 };
 let removed=0,changed=0;
 for(let i=0;i<attrs[pi]!.count;i+=3){
  const t=[vertex(i),vertex(i+1),vertex(i+2)];
  // Unaffected faces, including vertical wall triangles, are copied exactly.
  if(t.every(p=>p.x<=-1.1)||t.every(p=>p.x>=1.1)||t.every(p=>p.z<=-1.1)||t.every(p=>p.z>=1.1)){
   for(const u of t)u.attributes.forEach((row,k)=>output[k]!.push(...row));continue;
  }
  const middle=clip(clip(t,'x',-1.1,true),'x',1.1,false);
  const inner=clip(clip(middle,'z',-1.1,true),'z',1.1,false),a=area(inner);
  if(a<1e-10){for(const u of t)u.attributes.forEach((row,k)=>output[k]!.push(...row));continue;}
  const kept=emit(clip(t,'x',-1.1,false))+emit(clip(t,'x',1.1,true))+emit(clip(middle,'z',-1.1,false))+emit(clip(middle,'z',1.1,true));
  if(Math.abs(area(t)-kept-a)>1e-6)throw Error('Return surface triangle lost outside aperture');
  removed+=a;changed++;
 }
 if(source!==mesh.geometry)source.dispose();
 if(Math.abs(removed-4.84)>.002)throw Error('Return surface does not contain one exact aperture: '+removed);
 const geometry=new BufferGeometry();
 names.forEach((n,k)=>geometry.setAttribute(n,new BufferAttribute(Float32Array.from(output[k]!),attrs[k]!.itemSize)));
 geometry.computeBoundingBox();geometry.computeBoundingSphere();
 return {geometry,removed,changed};
}
/** Cut exactly the old bay's west closing face, retaining its real floor,
 * roof and all other mine walls. Any unexpected source is refused. */
export function cutR30ReturnBayWall(source:BufferGeometry){
 const raw=source.index?source.toNonIndexed():source,p=raw.getAttribute('position'),out:number[]=[];
 let removed=0,count=0;
 for(let i=0;i<p.count;i+=3){
  const t=Array.from({length:3},(_,j)=>[p.getX(i+j),p.getY(i+j),p.getZ(i+j)]);
  if(t.every(v=>Math.abs(v[0]!-r30ReturnBay.minX)<1e-5&&v[2]!>=r30ReturnBay.minZ-1e-5&&v[2]!<=r30ReturnBay.maxZ+1e-5)){
   const [a,b,c]=t;removed+=Math.abs((b![1]!-a![1]!)*(c![2]!-a![2]!)-(b![2]!-a![2]!)*(c![1]!-a![1]!))/2;count++;
  }else for(const v of t)out.push(...v);
 }
 if(raw!==source)raw.dispose();
 if(Math.abs(removed-11.2)>.001||count!==2)throw Error('Unexpected old bay wall: '+removed+'/'+count);
 const geometry=new BufferGeometry();geometry.setAttribute('position',new BufferAttribute(Float32Array.from(out),3));geometry.computeVertexNormals();return {geometry,removed,count};
}
type Piece={at:[number,number,number];size:[number,number,number];color:number};
function batch(parent:Group,name:string,parts:Piece[],family:'rock'|'iron'|'wood'){
 const g=new BoxGeometry(),map=makeCampGrain(family),m=new MeshLambertMaterial({map}),mesh=new InstancedMesh(g,m,parts.length),mat=new Matrix4(),color=new Color();
 parts.forEach((p,i)=>{mat.makeScale(...p.size).setPosition(...p.at);mesh.setMatrixAt(i,mat);mesh.setColorAt(i,color.setHex(p.color));});
 mesh.computeBoundingBox();mesh.computeBoundingSphere();mesh.name=name;parent.add(mesh);
 return {mesh,dispose(){mesh.removeFromParent();mesh.dispose();g.dispose();map.dispose();m.dispose();}};
}
/** Detached, physically joined return-shaft candidate. Two real cut
 * geometries, relocated room, 65m shaft and one rigid moving cabin.
 * No production action, collision mutation, or authority grant here. */
export function mountR30ReturnShaftTrial(o:{road:ReturnType<typeof mountWestCraterRoad>;mineRock:Mesh}){
 const top=buildBR30ReturnHeadframe(o.road,{joinedTrial:true}),root=new Group();root.name='return-shaft-joined-trial-not-production';
 const surface=o.road.group.getObjectByName('meteor-crater-walk-mesh') as Mesh;
 const surfaceCut=cutR30ReturnSurface(surface,top.survey.axis,top.survey.yaw),mineCut=cutR30ReturnBayWall(o.mineRock.geometry);
 // The exact source transforms are copied to a detached common world root.
 o.mineRock.updateWorldMatrix(true,false);surface.updateWorldMatrix(true,false);
 const rockMaterial=new MeshLambertMaterial({color:0x54565a,side:DoubleSide});
 const ground=new Mesh(surfaceCut.geometry,surface.material),mine=new Mesh(mineCut.geometry,rockMaterial);
 for(const [dest,src] of [[ground,surface],[mine,o.mineRock]] as const){dest.matrixAutoUpdate=false;dest.matrix.copy(src.matrixWorld);root.add(dest);}
 const mineRoot=new Group();mineRoot.matrixAutoUpdate=false;mineRoot.matrix.copy(o.mineRock.matrixWorld);root.add(mineRoot);
 const room=mountR30ReturnRelocationCandidate(mineRoot,{joinedTrial:true});
 root.add(top.group);
 const axis=top.survey.axis,bottom=room.survey.world,span=axis.height-bottom.height;
 if(room.survey.axisError>1e-7||Math.abs(bottom.height-top.survey.dockHeight)>.001||span<60||span>70)throw Error('Return shaft endpoints do not share axis');
 const shaft=new Group();shaft.name='return-shaft-lined-axis';shaft.position.set(axis.east,bottom.height,-axis.north);shaft.rotation.y=top.survey.yaw;root.add(shaft);
 const liner:Piece[]=[],guides:Piece[]=[];
 // Bore walls start at the sloping receiving ceiling, not on its doorway.
 // Interior opening stays 2.2m; rails live outside the 1.86m cage envelope.
 const lower=plan.ceiling-.055,depth=span-lower;
 const count=Math.ceil(depth/1.6),dh=depth/count;
 for(let i=0;i<count;i++){
  const y=lower+dh*(i+.5);
  for(const x of [-1.25,1.25])liner.push({at:[x,y,0],size:[.30,dh+.008,2.8],color:i%3?0x54565a:0x484b4d});
  for(const z of [-1.25,1.25])liner.push({at:[0,y,z],size:[2.2,dh+.008,.30],color:i%3?0x404449:0x53565b});
  for(const z of [-1.065,1.065])for(const x of [-.78,.78])guides.push({at:[x,y,z],size:[.05,dh+.008,.05],color:0x80563d});
 }
 const bore=batch(shaft,'return-65m-rock-liner',liner,'rock'),rail=batch(shaft,'return-continuous-guides',guides,'iron');
 const cage=new Group();cage.name='return-rigid-cage';shaft.add(cage);
 const floors:Piece[]=Array.from({length:8},(_,i)=>({at:[(i-3.5)*.25,-.06,0],size:[.25,.12,2.04],color:0x70543e}));
 const bars:Piece[]=[];
 for(const x of [-.87,.87])for(const z of [-.87,.87])bars.push({at:[x,1.08,z],size:[.10,2.16,.10],color:0x80563d});
 for(const z of [-.87,.87])for(let i=0;i<8;i++)bars.push({at:[(i-3.5)*.22,1.03,z],size:[.055,1.85,.055],color:0x505258});
 for(const z of [-.87,.87])bars.push({at:[0,2.12,z],size:[1.84,.12,.14],color:0x80563d});
 const deck=batch(cage,'return-cage-deck',floors,'wood'),frame=batch(cage,'return-cage-iron',bars,'iron');
 const roof=batch(cage,'return-cage-roof',[{at:[0,2.22,0],size:[1.86,.12,1.86],color:0x604735}], 'wood');
 const doors=[-1,1].map(sign=>{
  const gate=new Group();gate.position.set(sign*.87,0,0);cage.add(gate);
  const parts:Piece[]=Array.from({length:8},(_,i)=>({at:[0,1.02,(i-3.5)*.22],size:[.05,1.85,.05],color:0x505258}));
  for(const y of [.2,1.1,1.94])parts.push({at:[0,y,0],size:[.08,.08,1.76],color:0x80563d});
  return {gate,art:batch(gate,'return-cage-gate/'+sign,parts,'iron')};
 });
 const hatch=batch(shaft,'return-surface-safety-cover',[{at:[0,span-.045,0],size:[2.20,.09,2.20],color:0x5a5349}],'iron');
 const guard=batch(shaft,'return-surface-boarding-guard',[
  ...Array.from({length:9},(_,i):Piece=>({at:[1.18,span+.67,-.96+i*.24],size:[.08,1.30,.055],color:0x505258})),
  {at:[1.18,span+1.28,0],size:[.09,.12,2.30],color:0x80563d}
 ],'iron');
 function present(direction:'up'|'down',progress:number){
  if(!Number.isFinite(progress)||progress<0||progress>1)throw Error('Invalid return trial progress');
  const t=Math.max(0,Math.min(1,(progress*25000-650)/23700)),ease=t*t*(3-2*t);
  const y=span*(direction==='up'?ease:1-ease);
  cage.position.y=y;
  // Retract the safety cover before the 2.28m cabin roof reaches it.
  // Keep the upper entrance physically guarded until the deck is docked.
  hatch.mesh.visible=y<span-2.6;guard.mesh.visible=y<span-.025;
  for(const d of doors)d.gate.visible=progress*25000>650&&progress*25000<24350;
  return {height:bottom.height+y,arrived:progress===1};
 }
 present('up',0);
 return {root,top,room,ground,mine,shaft,bore:bore.mesh,cage,deck:deck.mesh,hatch:hatch.mesh,guard:guard.mesh,present,surfaceCut,mineCut,span,productionReady:false as const,
  dispose(){root.removeFromParent();top.dispose();room.dispose();for(const b of [bore,rail,deck,frame,roof,hatch,guard,...doors.map(d=>d.art)])b.dispose();surfaceCut.geometry.dispose();mineCut.geometry.dispose();rockMaterial.dispose();root.clear();}};
}
