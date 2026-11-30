import {BufferGeometry,Color,Float32BufferAttribute,Group,Points,PointsMaterial} from 'three';
/** Finite, deterministic distant stars owned by the isolated region.
 * No new light, terrain, collision, transfer, or rendering engine. */
export function createSilentStarfield(){
 const group=new Group();group.name='goal-a/silent/distant-starfield';
 let seed=0x73b9316e;
 const next=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/0x100000000};
 const batches:Points[]=[];
 for(const [count,size] of [[650,1.15],[64,2.0]] as const){
  const pos:number[]=[],colors:number[]=[];
  for(let i=0;i<count;i++){
   const az=next()*Math.PI*2,sinElevation=.04+next()*.96,cosElevation=Math.sqrt(1-sinElevation*sinElevation);
   const radius=870+next()*30;
   pos.push(256+Math.cos(az)*cosElevation*radius,34+sinElevation*radius,-256+Math.sin(az)*cosElevation*radius);
   const col=new Color(i%11===0?0xb3bce2:i%17===0?0xd7c7ae:0xcdd9e7);
   col.multiplyScalar(.48+next()*.45);
   colors.push(col.r,col.g,col.b);
  }
  const geo=new BufferGeometry();geo.setAttribute('position',new Float32BufferAttribute(pos,3));geo.setAttribute('color',new Float32BufferAttribute(colors,3));geo.computeBoundingBox();geo.computeBoundingSphere();
  const material=new PointsMaterial({size,sizeAttenuation:false,vertexColors:true,transparent:true,opacity:.84,depthWrite:false,fog:false});
  const points=new Points(geo,material);points.name=group.name+'/'+count;points.frustumCulled=false;
  points.userData.assetDescriptor={owner:'goal-a',assetId:points.name,partId:'stars',spaceId:'environment',prototypeId:'silent-star-points',renderClass:'S0',kind:'environment-points',coverageRequired:false,geometryRev:'deterministic-starfield-r1',materialRev:'stellar-points-r1',resourceOwner:'silent-starfield',collision:false,bounds:{min:geo.boundingBox!.min.toArray(),max:geo.boundingBox!.max.toArray()}};
  batches.push(points);group.add(points);
 }
 let disposed=false;
 return {group,dispose(){if(disposed)return;disposed=true;group.removeFromParent();for(const p of batches){p.geometry.dispose();(p.material as PointsMaterial).dispose()}group.clear()}};
}
