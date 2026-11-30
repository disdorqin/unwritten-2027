import {Box3,BufferGeometry,Color,Float32BufferAttribute,Group,Mesh,MeshStandardMaterial,Vector3,DoubleSide} from 'three';
import type {GardenArtKit,GardenArtName} from './goal-b-garden-art-kit';
import type {GardenTerrainSupport} from './alien-world/geometry/floating-garden-isles';
type Point={east:number;north:number};
type Options={room:'dome'|'isles';kit:GardenArtKit;supportAt:GardenTerrainSupport;blocked:(e:number,n:number,y:number,r:number,h:number)=>boolean;route?:readonly Point[]};
const config={dome:{e:390,n:262,level:.34},isles:{e:338,n:466,level:.19}} as const;
const segmentDistance=(p:Point,a:Point,b:Point)=>{
 const x=b.east-a.east,z=b.north-a.north,d=x*x+z*z,t=d?Math.max(0,Math.min(1,((p.east-a.east)*x+(p.north-a.north)*z)/d)):0;
 return Math.hypot(p.east-a.east-x*t,p.north-a.north-z*t);
};
const point=(east:number,north:number)=>({east,north});
const islesRoute=[point(64,64),point(200,350),point(211,344),point(245,282),point(250,280),point(267.83,290.97),point(380,360),point(400,340),point(400,70),point(80,70),point(80,64)];
/** Art-only shallow wetland on the frozen GA21 sampler. A horizontal water
 * polygon is clipped against each sampled terrain triangle. Never support,
 * water physics, or a replacement ground mesh. Rock stacks have real
 * conservative blockers and all prototype meshes remain caller-owned. */
export function buildGardenWetland(o:Options){
 const c=config[o.room],base=o.supportAt(c.e,c.n);
 if(base===undefined)throw Error('Wetland requires canonical basin support');
 const level=base+c.level,group=new Group();group.name='garden-'+o.room+'-wetland';
 const positions:number[]=[],indices:number[]=[],colors:number[]=[];
 const shallow=new Color('#91bba5'),deep=new Color(o.room==='dome'?'#286d67':'#347985');
 const route=o.room==='dome'?o.route??[]:islesRoute;
 const safe=(e:number,n:number,r:number)=>!route.some((p,i)=>i>0&&segmentDistance(point(e,n),route[i-1]!,p)<r+4);
 const sample=(e:number,n:number)=>{const y=o.supportAt(e,n);if(y===undefined||!Number.isFinite(y))throw Error('Missing wetland support');return {e,n,y};};
 // Survey a 24m square, clip each half-cell polygon to the water plane.
 // Require a dry closed border; if the basin no longer exists, fail closed.
 const extent=12,step=.5;
 for(let i=-extent;i<=extent;i+=step)for(const [e,n] of [[c.e+i,c.n-extent],[c.e+i,c.n+extent],[c.e-extent,c.n+i],[c.e+extent,c.n+i]])if(sample(e!,n!).y<=level)throw Error('Wetland basin boundary is not dry');
 let maxDepth=0;
 function clip(tri:ReturnType<typeof sample>[]){
  const polygon:ReturnType<typeof sample>[]=[];
  for(let i=0;i<3;i++){
   const a=tri[i]!,b=tri[(i+1)%3]!;
   if(a.y<=level){polygon.push(a);maxDepth=Math.max(maxDepth,level-a.y);}
   if((a.y<=level)!==(b.y<=level)){const t=(level-a.y)/(b.y-a.y);polygon.push({e:a.e+(b.e-a.e)*t,n:a.n+(b.n-a.n)*t,y:level});}
  }
  if(polygon.length<3)return;
  const offset=positions.length/3;
  for(const p of polygon){positions.push(p.e,level+.012,-p.n);const color=shallow.clone().lerp(deep,Math.min(1,Math.max(0,(level-p.y)/c.level)));
   color.multiplyScalar(.94+.06*Math.sin(p.e*.83+p.n*.64));colors.push(color.r,color.g,color.b);}
  for(let i=1;i<polygon.length-1;i++)indices.push(offset,offset+i,offset+i+1);
 }
 for(let e=c.e-extent;e<c.e+extent;e+=step)for(let n=c.n-extent;n<c.n+extent;n+=step){
  const a=sample(e,n),b=sample(e+step,n),d=sample(e,n+step),f=sample(e+step,n+step);
  clip([a,b,d]);clip([b,f,d]);
 }
 if(indices.length===0||maxDepth>.65||!safe(c.e,c.n,extent))throw Error('Unsafe wetland location');
 const geo=new BufferGeometry();geo.setAttribute('position',new Float32BufferAttribute(positions,3));geo.setAttribute('color',new Float32BufferAttribute(colors,3));geo.setIndex(indices);geo.computeVertexNormals();
 const mat=new MeshStandardMaterial({color:'#ffffff',vertexColors:true,roughness:.24,metalness:.16,transparent:true,opacity:.84,depthWrite:false,side:DoubleSide});
 const water=new Mesh(geo,mat);water.name='canonical-shallow-water-visual';water.userData={visualOnly:true,support:false,collision:false,level,maxDepth};group.add(water);
 const blockers:{minE:number;maxE:number;minN:number;maxN:number;minY:number;maxY:number}[]=[];
 const place=(name:GardenArtName,e:number,n:number,y:number,w:number,h:number,d:number,yaw:number,uniform:boolean,rootInGround=false)=>{
  const src=o.kit.models.get(name);if(!src)throw Error('Missing art '+name);
  const root=new Group(),fit=new Group(),model=src.clone(true);
  if(rootInGround&&(name==='Houseplant_6'||name==='Houseplant_3')){model.getObjectByName(name+'_1')?.removeFromParent();model.getObjectByName(name+'_2')?.removeFromParent();}
  fit.rotation.y=yaw;fit.add(model);fit.updateMatrixWorld(true);
  const box=new Box3().setFromObject(fit),s=box.getSize(new Vector3()),center=box.getCenter(new Vector3());
  const scaled=new Group();const sizes=[w/s.x,h/s.y,d/s.z];if(uniform)scaled.scale.setScalar(Math.min(...sizes));else scaled.scale.set(...sizes as [number,number,number]);
  fit.position.set(-center.x,-box.min.y,-center.z);scaled.add(fit);root.add(scaled);root.position.set(e,y,-n);root.name='wetland-'+name;root.userData={source:'existing Quaternius CC0',visualOnly:uniform};return root;
 };
 let reeds=0,pillars=0,groundCover=0;
 try{
  for(let i=0;i<44;i++){
   const a=i*2.399963,rr=5+(i%8)*.85,e=c.e+Math.cos(a)*rr,n=c.n+Math.sin(a)*rr,y=sample(e,n).y;
   if(y<level-.10||y>level+.65||!safe(e,n,1)||o.blocked(e,n,y,.6,1.8))continue;
   // Low flora is visual only, does not create invisible blockers.
   const name:GardenArtName=i%3===0?'Flower_4':i%3===1?'Plant_3':'Plant_5';
   group.add(place(name,e,n,y-.04,1.25,1.35,1.25,a,true));reeds++;
  }
  // Low foliage islands on the dry transition strip, deliberately denser
  // on one shore rather than uniformly encircling the pool.
  for(let i=0;i<54;i++){
   const a=(o.room==='dome'?1.1:-.6)+(i%9)*.23+Math.floor(i/9)*.045;
   const rr=5.6+Math.floor(i/9)*1.05,e=c.e+Math.cos(a)*rr,n=c.n+Math.sin(a)*rr,y=sample(e,n).y;
   if(y<level-.025||y>level+.55||!safe(e,n,1)||o.blocked(e,n,y,.45,1.8))continue;
   group.add(place(i%4===0?'Mushroom_3':'Lettuce_4',e,n,y-.025,.64,.38,.65,a+i*.3,true));groundCover++;
  }
  // Cluster existing low broadleaf assets at the wet/dry edge.
  for(let i=0;i<36;i++){
   const a=(o.room==='dome'?-.7:1.4)+(i%9)*.17,rr=6.2+Math.floor(i/9)*.78;
   const e=c.e+Math.cos(a)*rr,n=c.n+Math.sin(a)*rr,y=sample(e,n).y;
   if(y<level-.07||y>level+.55||!safe(e,n,1)||o.blocked(e,n,y,.5,1.8))continue;
   const name:GardenArtName=i%5===0?'Flower_4':i%2?'Plant_5':'Lettuce_4';
   group.add(place(name,e,n,Math.max(y-.025,level-.035),.70,.52+(i%3)*.14,.72,a+i*.71,true));groundCover++;
  }
  // Three irregular banks of mature broadleaf vegetation. Keep these low,
  // rooted in actual soil and clear of the existing routes and rock collision.
  for(const [k,angle] of (o.room==='dome'?[.32,2.65,4.4]:[.4,2.15,5.15]).entries()){
   for(let j=0;j<10;j++){
    const a=angle+(j%5-2)*.105,rr=7.2+Math.floor(j/5)*1.12;
    const e=c.e+Math.cos(a)*rr,n=c.n+Math.sin(a)*rr,y=sample(e,n).y;
    if(y<level-.025||y>level+.85||!safe(e,n,1.2)||o.blocked(e,n,y,.65,1.8))continue;
    const name:GardenArtName=(j+k)%3===0?'Houseplant_3':'Houseplant_6';
    group.add(place(name,e,n,y-.045,1.25,.68+(j%3)*.12,1.2,a+j*1.7,true,true));groundCover++;
   }
  }
  // Three asymmetrical rock outcrops; choose dry supported sites outside the
  // water and route. Preserve real mesh shape with uniform scale per piece.
  for(const [j,angle] of [0.45,2.1,3.2].entries()){
   const e=c.e+Math.cos(angle)*15,n=c.n+Math.sin(angle)*15,y=sample(e,n).y;
   if(!safe(e,n,4)||y<=level||o.blocked(e,n,y,3,1.8))continue;
   const perimeter=[[e-1.5,n],[e+1.5,n],[e,n-1.5],[e,n+1.5]] as const;
   if(perimeter.some(([x,z])=>Math.abs(sample(x,z).y-y)>.6||o.blocked(x,z,sample(x,z).y,.5,1.8)))continue;
   const stack=new Group();stack.name='wetland-rock-outcrop-'+j;
   // A tall weathered monolith and two interlocking shoulder rocks, rather
   // than a stack of separated cairn stones. Retain the real faceted moss
   // rock surface; the main component is deliberately fitted vertically.
   const primary=place('Rock_Moss_4',e,n,y-.46,3.4,5.4+j*.65,3.0,angle,false);
   primary.userData.visualOnly=false;stack.add(primary);
   for(let k=0;k<2;k++){
    const a=angle+(k?2.25:-.75),x=e+Math.cos(a)*1.12,z=n+Math.sin(a)*1.12;
    const root=place('Rock_Moss_4',x,z,sample(x,z).y-.42,2.8,2.8-k*.35,2.6,angle+k*.64,true);
    root.userData.visualOnly=false;stack.add(root);
   }
   group.add(stack);const b=new Box3().setFromObject(stack);
   blockers.push({minE:b.min.x,maxE:b.max.x,minN:-b.max.z,maxN:-b.min.z,minY:b.min.y,maxY:b.max.y});pillars++;
  }
  if(!reeds||!pillars)throw Error('Wetland requires actual flora and rock support');
 }catch(err){geo.dispose();mat.dispose();group.clear();throw err;}
 let disposed=false;
 return {group,water,center:point(c.e,c.n),level,maxDepth,reeds,pillars,groundCover,blockers,
  blocked(e:number,n:number,y:number,r=.28,h=1.8){return !disposed&&blockers.some(b=>e>=b.minE-r&&e<=b.maxE+r&&n>=b.minN-r&&n<=b.maxN+r&&y<b.maxY&&y+h>b.minY);},
  dispose(){if(disposed)return;disposed=true;group.removeFromParent();group.clear();geo.dispose();mat.dispose();}};
}
