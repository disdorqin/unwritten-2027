import {BufferGeometry,Color,DataTexture,Float32BufferAttribute,Group,Mesh,MeshLambertMaterial,NearestFilter,RepeatWrapping,SRGBColorSpace,Vector3} from 'three';
import type {CrystalCavernBlock} from './underground-crystal-cavern.js';
export function goalACrystalFloorReplaces(p:CrystalCavernBlock){return !p.solid&&p.name.startsWith('u3/floor/rock-tile-');}
/** One continuous faceted mineral bed in bounded chunks. This only replaces
 * the original non-solid underfloor tiles. Registered route slabs, low walls,
 * side branches, river, gates and collision remain their original owners. */
export function mountGoalACrystalFloor(parent:Group,trailEast:(n:number)=>number,trailHeight:(n:number)=>number){
 const root=new Group();root.name='goal-a/crystal/continuous-rock-bed';
 const size=64,pixels=new Uint8Array(size*size*4);
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){
  const grain=((x*17+y*23+x*y*7)%37)/36,plate=Math.sin(x*.23+Math.sin(y*.19)*1.7)*Math.cos(y*.31);
  const joint=(y+Math.floor(x/7)*2)%17;
  const value=Math.round(218+plate*19+grain*10-(joint===0?19:0));
  pixels.set([value,value,value,255],(y*size+x)*4);
 }
 const map=new DataTexture(pixels,size,size);map.colorSpace=SRGBColorSpace;map.wrapS=map.wrapT=RepeatWrapping;map.magFilter=map.minFilter=NearestFilter;map.needsUpdate=true;
 const material=new MeshLambertMaterial({map,vertexColors:true,flatShading:true,emissive:0x334747,emissiveMap:map,emissiveIntensity:.28});
 const patches=[[14,-1],[28,-1],[36,-1],[44,1],[88,-1],[94,1]].map(([n,s])=>({e:trailEast(n!)+s!*10.7,n:n!}));
 function knot(e:number,n:number){
  const near=Math.abs(e-trailEast(n)),river=e>=18&&e<=60&&n>=60&&n<=98;
  const rough=.5+.5*Math.sin(e*.47+n*.36)*Math.cos(n*.65-e*.16);
  const edge=Math.max(0,Math.min(1,(near-5)/5));
  const floor=trailHeight(n)-(river?.52:.28)-edge*.19*rough;
  return new Vector3(e,floor,-n);
 }
 function tint(e:number,n:number,y:number){
  const wave=.5+.5*Math.sin(e*.23+n*.33+Math.sin(n*.19)*1.5);
  const base=new Color(0x77766d).lerp(new Color(0x4d5455),wave*.8);
  let glow=0;
  for(const p of patches)glow=Math.max(glow,Math.exp(-((e-p.e)**2+(n-p.n)**2)/20));
  base.multiplyScalar(.92+.18*wave);base.lerp(new Color(0x6ca6a0),glow*.70);
  return base;
 }
 const meshes:Mesh[]=[];
 // 2m same-edge vertices, six modest culling regions; no separate support oracle.
 for(let ce=0;ce<3;ce++)for(let cn=0;cn<2;cn++){
  const es=-90+ce*60,ns=-10.5+cn*60,pos:number[]=[],uv:number[]=[],colors:number[]=[];
  function emit(a:Vector3,b:Vector3,c:Vector3){
   const m=a.clone().add(b).add(c).multiplyScalar(1/3),color=tint(m.x,-m.z,m.y);
   for(const v of [a,b,c]){pos.push(v.x,v.y,v.z);uv.push(v.x/3.8,-v.z/3.8);colors.push(color.r,color.g,color.b)}
  }
  for(let i=0;i<30;i++)for(let j=0;j<30;j++){
   const e=es+i*2,n=ns+j*2,a=knot(e,n),b=knot(e+2,n),c=knot(e+2,n+2),d=knot(e,n+2);
   // +Y normals. Shared knots ensure the chunk seam has no hole.
   if((i+j)%2){emit(a,b,d);emit(b,c,d)}else{emit(a,b,c);emit(a,c,d)}
  }
  const g=new BufferGeometry();g.setAttribute('position',new Float32BufferAttribute(pos,3));g.setAttribute('uv',new Float32BufferAttribute(uv,2));g.setAttribute('color',new Float32BufferAttribute(colors,3));g.computeVertexNormals();g.computeBoundingBox();g.computeBoundingSphere();
  const m=new Mesh(g,material);m.name='goal-a/crystal/rock-bed-'+ce+'-'+cn;m.userData={owner:'goal-a',domainId:'underground/crystal',spaceId:'cavern/underfloor',assetId:m.name,partId:'mesh',revision:'r1',state:'S0',kind:'static',resourceOwner:'goal-a/crystal-floor',supportId:'original-nonsolid-rock-bed',bounds:{min:g.boundingBox!.min.toArray(),max:g.boundingBox!.max.toArray()}};
  root.add(m);meshes.push(m);
 }
 parent.add(root);let disposed=false;return {root,meshes,dispose(){if(disposed)return;disposed=true;root.removeFromParent();meshes.forEach(m=>m.geometry.dispose());material.dispose();map.dispose();root.clear()}};
}
