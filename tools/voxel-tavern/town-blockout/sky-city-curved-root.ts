import {BufferGeometry,CatmullRomCurve3,Float32BufferAttribute,Vector3} from 'three';
type Point=readonly [number,number,number];
/** Bark flute cross-sections and gently curved tapered original buttresses.
 * The caller retains its existing root anchors and collision owner. */
export function curvedSkyRoot(from:Point,to:Point,base:number,tip:number,bend:number,phase:number){
 const a=new Vector3(...from),b=new Vector3(...to),axis=b.clone().sub(a).normalize();
 const lateral=new Vector3(axis.z,0,-axis.x).normalize();
 const mid=a.clone().lerp(b,.5).addScaledVector(lateral,bend*1.5);
 // Slightly crooked shoulder without moving either surveyed root anchor.
 mid.y+=Math.min(.22,a.distanceTo(b)*.04)*Math.sin(phase+1.1);
 const curve=new CatmullRomCurve3([a,mid,b],false,'centripetal');
 const segments=8,sides=11,frames=curve.computeFrenetFrames(segments,false),length=curve.getLength();
 const p:number[]=[],uv:number[]=[],idx:number[]=[];
 for(let i=0;i<=segments;i++){
  const t=i/segments,c=curve.getPointAt(t),r=(base+(tip-base)*t)*(1+.055*Math.sin(Math.PI*t)*Math.sin(t*7+phase));
  for(let j=0;j<=sides;j++){
   const angle=j/sides*Math.PI*2,groove=1+.10*Math.sin(3*angle+phase+t*.9)+.045*Math.cos(5*angle-t*2);
   const rr=r*groove;
   const point=c.clone().addScaledVector(frames.normals[i]!,rr*Math.cos(angle)).addScaledVector(frames.binormals[i]!,rr*Math.sin(angle));
   p.push(point.x,point.y,point.z);uv.push(j/sides,t*length/2);
  }
  if(i>0)for(let j=0;j<sides;j++){const a=(i-1)*(sides+1)+j,b=a+1,c=a+sides+1,d=c+1;idx.push(a,b,c,b,d,c);}
 }
 const g=new BufferGeometry();g.setAttribute('position',new Float32BufferAttribute(p,3));g.setAttribute('uv',new Float32BufferAttribute(uv,2));g.setIndex(idx);g.computeVertexNormals();return g;
}
