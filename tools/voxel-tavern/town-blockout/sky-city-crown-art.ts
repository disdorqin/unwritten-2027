import {BufferGeometry,Color,DoubleSide,Float32BufferAttribute,Mesh,MeshLambertMaterial,Vector3} from 'three';
type Point=readonly [number,number,number];
type Bough={tip:Point;spread:number};
const palette=['#3d6049','#53784d','#70935b','#8ba867','#a6b879'].map(c=>new Color(c));
const rand=(i:number)=>{const v=Math.sin(i*78.233+12.97)*43758.5453;return v-Math.floor(v);};
/** Original stylized broadleaf geometry on the existing branch endpoints. */
export function buildSkyCrownArt(boughs:readonly Bough[]){
 const pos:number[]=[],rgb:number[]=[],idx:number[]=[];
 const up=new Vector3(0,1,0);
 function leaf(center:Vector3,angle:number,tilt:number,length:number,width:number,tint:Color){
  const forward=new Vector3(Math.cos(angle),tilt,Math.sin(angle)).normalize();
  const right=up.clone().cross(forward).normalize();
  const normal=forward.clone().cross(right).normalize();
  const start=pos.length/3;
  for(let j=0;j<=4;j++){
   const t=j/4,shape=Math.sin(t*Math.PI);
   for(let k=-1;k<=1;k++){
    const p=center.clone().addScaledVector(forward,(t-.5)*length).addScaledVector(right,k*width*shape).addScaledVector(normal,shape*(k===0?.10:-.02)*length);
    pos.push(p.x,p.y,p.z);const c=tint.clone().multiplyScalar(k===0?1.08:.92+.08*t);rgb.push(c.r,c.g,c.b);
   }
   if(j<4){const a=start+j*3,b=a+3;idx.push(a,b,a+1,a+1,b,b+1,a+1,b+1,a+2,a+2,b+1,b+2);}
  }
 }
 for(const [i,{tip,spread}] of boughs.entries()){
  for(let j=0;j<160;j++){
   const s=i*997+j*31,a=j*2.399963+i*.3;
   const lobe=1+.23*Math.sin(a*3+i*1.7)+.13*Math.sin(a*5-i);
   const r=spread*Math.sqrt(rand(s))*1.4*lobe;
   const center=new Vector3(tip[0]+Math.cos(a)*r,tip[1]-12+(rand(s+2)-.48)*spread*1.45,tip[2]+Math.sin(a)*r*.88);
   const length=.58+rand(s+3)*.91,width=length*(.23+rand(s+4)*.15);
   leaf(center,a+rand(s+5)*2,(rand(s+6)-.5)*1.4,length,width,palette[(i+j)%palette.length]!);
  }
 }
 const geometry=new BufferGeometry();geometry.setAttribute('position',new Float32BufferAttribute(pos,3));geometry.setAttribute('color',new Float32BufferAttribute(rgb,3));geometry.setIndex(idx);geometry.computeVertexNormals();
 const mesh=new Mesh(geometry,new MeshLambertMaterial({vertexColors:true,side:DoubleSide}));mesh.name='sky-city-broadleaf-crown-surface';mesh.userData={visualOnly:true,sharedDreamGeometry:true,leafCount:boughs.length*160};return mesh;
}
