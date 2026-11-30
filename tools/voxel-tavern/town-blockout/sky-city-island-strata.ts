import {BufferGeometry,Color,Float32BufferAttribute,Mesh,MeshLambertMaterial,Vector3,DoubleSide,CatmullRomCurve3} from 'three';
type Point=readonly [number,number,number];
type Quad=(a:Point,b:Point,c:Point,d:Point,color:Color)=>void;
const tau=Math.PI*2;
const palette=['#53625b','#647169','#77796a','#898474','#6a705c','#9a9078'].map(c=>new Color(c));
const hash=(n:number)=>{const s=Math.sin(n*91.793+13.47)*43758.5453;return s-Math.floor(s);};
/** Weathered strata between original survey rings. Fixed panel edges,
 * original turf, aperture and support. Relief is internal to each panel. */
export function sculptSkyCliffPanel(quad:Quad,a:Point,b:Point,c:Point,d:Point,sector:number,ring:number){
 const rows=5,cols=5;
 function point(i:number,j:number):Point{
  const u=i/cols,v=j/rows;
  const x=(1-v)*(a[0]*(1-u)+b[0]*u)+v*(d[0]*(1-u)+c[0]*u);
  const y=(1-v)*(a[1]*(1-u)+b[1]*u)+v*(d[1]*(1-u)+c[1]*u);
  const z=(1-v)*(a[2]*(1-u)+b[2]*u)+v*(d[2]*(1-u)+c[2]*u);
  const taper=Math.sin(Math.PI*u)*Math.sin(Math.PI*v);
  const band=.62+.43*hash(sector*13+ring*71);
  const ledge=(j%2===0?band:-.18-.14*hash(sector+ring*3))+.30*Math.sin(sector*.73+i*.81+ring*1.7);
  const radial=Math.max(1,Math.hypot(x,z));
  return [x+x/radial*ledge*taper,y+.24*taper*Math.sin(i*1.7+ring*.9),z+z/radial*ledge*taper];
 }
 for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
  const shade=palette[(ring*2+Math.floor(j/2))%palette.length]!.clone();
  shade.multiplyScalar(.86+.18*hash(sector*37+ring*19+Math.floor(i/2)));
  // Weathering follows discontinuous seams, not identical bands.
  const seam=hash(sector*11+ring*67+Math.floor(i/2)*3);
  if(seam>.70&&j<3)shade.lerp(new Color('#8f826a'),.22);
  if(seam<.23&&ring<2)shade.lerp(new Color('#4d6847'),.30);
  if(j===1||j===3)shade.multiplyScalar(.85);
  if(ring===0&&j<2)shade.lerp(new Color('#647947'),.44);
  quad(point(i,j),point(i+1,j),point(i+1,j+1),point(i,j+1),shade);
 }
}
/** Below-datum woody root network. No new floor or collision. */
export function buildSkyIslandHangingRoots(){
 const pos:number[]=[],colors:number[]=[],indices:number[]=[];
 const bark=['#504437','#66533e','#82714e','#96936a'].map(c=>new Color(c));
 function root(controls:Point[],radius:number,seed:number){
  const points=new CatmullRomCurve3(controls.map(p=>new Vector3(...p)),false,'centripetal').getPoints(18).map(p=>p.toArray() as Point);
  const sides=9,offset=pos.length/3;
  for(let i=0;i<points.length;i++){
   const p=points[i]!,before=points[Math.max(0,i-1)]!,after=points[Math.min(points.length-1,i+1)]!;
   const axis=new Vector3(after[0]-before[0],after[1]-before[1],after[2]-before[2]).normalize();
   const u=new Vector3(0,0,1).cross(axis).normalize(),v=axis.clone().cross(u).normalize();
   const t=i/(points.length-1),r=radius*Math.pow(1-t,.72)+.035;
   for(let j=0;j<sides;j++){
    const angle=j*tau/sides,rr=r*(.84+.26*hash(seed+j*17+i*9));
    const p2=new Vector3(...p).addScaledVector(u,Math.cos(angle)*rr).addScaledVector(v,Math.sin(angle)*rr);
    pos.push(p2.x,p2.y,p2.z);
    const tint=bark[(j+seed)%bark.length]!.clone().multiplyScalar(.86+.18*hash(seed+i*11+j));
    colors.push(tint.r,tint.g,tint.b);
   }
   if(i>0)for(let j=0;j<sides;j++){
    const a=offset+(i-1)*sides+j,b=offset+(i-1)*sides+(j+1)%sides,c=offset+i*sides+j,d=offset+i*sides+(j+1)%sides;
    indices.push(a,b,c,b,d,c);
   }
  }
 }
 for(let i=0;i<22;i++){
  const a=i*tau/22+.08;
  // Begin below the original root-vault and deliberately avoid waterfall angles.
  if([4,22,36,43].some(k=>Math.abs(Math.atan2(Math.sin(a-k*tau/48),Math.cos(a-k*tau/48)))<.20))continue;
  const rr=44.5+hash(i*3)*5.5;
  const start:Point=[Math.cos(a)*rr,-13.5-hash(i)*2,Math.sin(a)*rr];
  const shoulder:Point=[Math.cos(a+.04)*37,-22.8,Math.sin(a+.04)*37];
  const elbow:Point=[Math.cos(a+.09)*26,-32.5,Math.sin(a+.09)*26];
  const knee:Point=[Math.cos(a+.14)*18,-40.5-hash(i*5)*2,Math.sin(a+.14)*18];
  const tipRadius=8+hash(i*19)*7;
  const tip:Point=[Math.cos(a+.08)*tipRadius,-44-hash(i*7)*12,Math.sin(a+.08)*tipRadius];
  root([start,shoulder,elbow,knee,tip],1.05+hash(i*11)*.65,i);
  root([elbow,[elbow[0]*.92,-37.6,elbow[2]*.92],[knee[0]*1.16,-44.5,knee[2]*1.16],[tip[0]*1.16,tip[1]+2,tip[2]*1.16]],.28+hash(i*13)*.28,i+3);
 }
 const geometry=new BufferGeometry();geometry.setAttribute('position',new Float32BufferAttribute(pos,3));geometry.setAttribute('color',new Float32BufferAttribute(colors,3));geometry.setIndex(indices);geometry.computeVertexNormals();
 const mesh=new Mesh(geometry,new MeshLambertMaterial({vertexColors:true,side:DoubleSide}));mesh.name='sky-island-hanging-root-network';
 mesh.userData={visualOnly:true,support:false,authority:false};return mesh;
}
