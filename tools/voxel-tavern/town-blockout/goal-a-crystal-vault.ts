import {BufferGeometry,Color,DataTexture,Float32BufferAttribute,Group,Mesh,MeshLambertMaterial,NearestFilter,RepeatWrapping,SRGBColorSpace,Vector3} from 'three';
import type {CrystalCavernBlock} from './underground-crystal-cavern.js';

/** Replace only high, decorative original vault boxes. The actual low rock
 * walls, traversable floor, gates, quay and path collision remain canonical. */
export function goalAVaultReplaces(p:CrystalCavernBlock){
 return !p.solid&&p.name.startsWith('u3/vault/')&&p.center[1]>7.5;
}
const sections=Object.freeze([-1,-.94,-.86,-.76,-.65,-.53,-.40,-.27,-.14,0,.14,.27,.40,.53,.65,.76,.86,.94,1]);
const northStart=-12,northEnd=117,step=3;
const bands=Array.from({length:44},(_,i)=>Math.min(northEnd,northStart+i*step));
function knot(n:number,t:number){
 const s=(n+9)/5.18,twist=Math.sin(s*.48)*4.8;
 // Overlap the retained upper course of the original physical lower wall.
 const span=t<0?66.0+twist:69.0+twist;
 const ridge=Math.sin(n*.31+t*8)*.9+Math.sin(n*.17-t*15)*.7;
 const lift=8.0+19.0*Math.pow(Math.max(0,1-t*t),.63);
 const detail=(1-Math.abs(t))*(Math.sin(n*.21+t*13)*1.2+Math.cos(n*.47-t*8)*.55);
 return new Vector3(t*span+(1-Math.abs(t))*.95*ridge,lift+detail,-n+(1-Math.abs(t))*.72*Math.sin(n*.31+t*17));
}
function faceColor(a:Vector3,b:Vector3,c:Vector3,i:number,j:number,part:number){
 const mid=a.clone().add(b).add(c).multiplyScalar(1/3);
 const course=Math.floor((mid.y+Math.sin(mid.z*.24)*.8)/2.1);
 const stratum=[0x414c57,0x52606a,0x62696b,0x4a5360,0x59636a][(course%5+5)%5]!;
 const col=new Color(stratum);
 const normal=new Vector3().crossVectors(b.clone().sub(a),c.clone().sub(a)).normalize();
 const irregular=.84+.22*(.5+.5*Math.sin(i*17.19+j*8.7+part*1.3));
 const cold=.14*Math.exp(-Math.pow((mid.x+22)/24,2))*(.6+.4*Math.cos(mid.z*.14));
 col.multiplyScalar(irregular*(.87+.18*Math.abs(normal.y)));
 col.b+=cold;col.g+=cold*.58;
 return col;
}
/** A continuous faceted cavern cross section, not a stack of block panels.
 * Geometry is split into spatially bounded 15m sections for normal culling
 * and Friend1 static compilation. Each shared seam has identical vertices. */
export function mountGoalACrystalVault(parent:Group){
 const root=new Group();root.name='goal-a/crystal/continuous-vault';
 const size=64,texels=new Uint8Array(size*size*4);
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){
  const wave=Math.sin(x*.19)*1.4+Math.sin(x*.43)*.6;
  const band=((y+wave+64)%16),grain=((x*13+y*19+x*y*5)%23)/22;
  const coarse=.5+.5*Math.sin(x*.11+y*.28);
  const tone=Math.round(207+22*coarse+14*grain-(band<1.2?21:0));
  texels.set([tone,tone,tone,255],(y*size+x)*4);
 }
 const map=new DataTexture(texels,size,size);map.colorSpace=SRGBColorSpace;map.wrapS=map.wrapT=RepeatWrapping;map.minFilter=map.magFilter=NearestFilter;map.needsUpdate=true;
 const material=new MeshLambertMaterial({map,vertexColors:true,flatShading:true,emissive:0x293743,emissiveMap:map,emissiveIntensity:.30});
 const meshes:Mesh[]=[];
 for(let start=0;start<bands.length-1;start+=5){
  const pos:number[]=[],colors:number[]=[],uv:number[]=[];
  const end=Math.min(bands.length-1,start+5);
  const emit=(a:Vector3,b:Vector3,c:Vector3,i:number,j:number,part:number)=>{
   const col=faceColor(a,b,c,i,j,part);
   for(const p of [a,b,c]){pos.push(p.x,p.y,p.z);colors.push(col.r,col.g,col.b);uv.push(-p.z/6,(p.y+p.x*.075)/4)}
  };
  for(let i=start;i<end;i++)for(let j=0;j<sections.length-1;j++){
   const a=knot(bands[i]!,sections[j]!),b=knot(bands[i]!,sections[j+1]!),c=knot(bands[i+1]!,sections[j+1]!),d=knot(bands[i+1]!,sections[j]!);
   // Looking UP from inside the cave: normal must face downward.
   if((i+j)%2){emit(a,d,b,i,j,0);emit(b,d,c,i,j,1)}
   else{emit(a,c,b,i,j,0);emit(a,d,c,i,j,1)}
  }
  const g=new BufferGeometry();g.setAttribute('position',new Float32BufferAttribute(pos,3));g.setAttribute('color',new Float32BufferAttribute(colors,3));g.setAttribute('uv',new Float32BufferAttribute(uv,2));g.computeVertexNormals();g.computeBoundingBox();g.computeBoundingSphere();
  const mesh=new Mesh(g,material);mesh.name='goal-a/crystal/vault-segment-'+start;
  mesh.userData={owner:'goal-a',domainId:'underground/crystal',spaceId:'cavern',assetId:mesh.name,partId:'mesh',revision:'r3',state:'S0',kind:'static',resourceOwner:'goal-a/crystal-vault',supportId:'canonical-vault-shell',bounds:{min:g.boundingBox!.min.toArray(),max:g.boundingBox!.max.toArray()}};
  root.add(mesh);meshes.push(mesh);
 }
 parent.add(root);let disposed=false;
 return {root,meshes,dispose(){if(disposed)return;disposed=true;root.removeFromParent();meshes.forEach(m=>m.geometry.dispose());material.dispose();map.dispose();root.clear()}};
}
