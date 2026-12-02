import {BufferGeometry,Float32BufferAttribute,Color,CylinderGeometry,IcosahedronGeometry,Mesh,MeshLambertMaterial,Vector3,Quaternion} from 'three';
type Kind='pine'|'rime'|'plum'|'reeds';
/** Authored faceted winter vegetation; one vertex-coloured mesh per site.
 * Original site footprints and all gameplay/support remain with their hosts.
 * No light, transparent billboard, external dependency or new world authority. */
export function winterPlantLocalGround(heightAt:(e:number,n:number)=>number,east:number,north:number,yaw=0){
 const base=heightAt(east,north),c=Math.cos(yaw),s=Math.sin(yaw);
 return (x:number,z:number)=>{
  const h=heightAt(east+c*x+s*z,north+s*x-c*z);
  return Number.isFinite(h)&&Number.isFinite(base)?h-base:0;
 };
}
export function winterBotany(kind:Kind,height:number,radius:number,seed:number,ground:(x:number,z:number)=>number=()=>0){
 const position:number[]=[],color:number[]=[];
 const tint=new Color(),up=new Vector3(0,1,0);
 let i=0;
 const rnd=()=>{const x=Math.sin((seed+ ++i)*127.1+31.7)*43758.5453;return x-Math.floor(x)};
 function emit(g:BufferGeometry,hex:number,a:Vector3,scale:Vector3,q?:Quaternion){
  const v=g.index?g.toNonIndexed():g;
  v.scale(scale.x,scale.y,scale.z);if(q)v.applyQuaternion(q);v.translate(a.x,a.y,a.z);
  const p=v.getAttribute('position');
  for(let j=0;j<p.count;j+=3){
   tint.setHex(hex).multiplyScalar(.88+.16*rnd());
   for(let k=0;k<3;k++){position.push(p.getX(j+k),p.getY(j+k),p.getZ(j+k));color.push(tint.r,tint.g,tint.b)}
  }
  v.dispose();if(v!==g)g.dispose();
 }
 function branch(a:Vector3,b:Vector3,r1:number,r2:number,hex:number){
  const d=b.clone().sub(a);emit(new CylinderGeometry(r2,r1,1,6),hex,a.clone().lerp(b,.5),new Vector3(1,d.length(),1),new Quaternion().setFromUnitVectors(up,d.normalize()));
 }
 function cluster(x:number,y:number,z:number,w:number,h:number,d:number,hex:number){
  emit(new IcosahedronGeometry(1,0),hex,new Vector3(x,y,z),new Vector3(w,h,d));
 }
 function v(x:number,y:number,z:number){return new Vector3(x,y,z)}
 if(kind==='pine'||kind==='rime'){
  const ice=kind==='rime',trunk=ice?.09:height*.017;
  const base=v(0,-.18,0),mid=v(.02*radius,height*.54,-.02*radius),tip=v(.04*radius,height*.98,-.04*radius);
  branch(base,mid,trunk,trunk*.54,0x59483b);branch(mid,tip,trunk*.54,trunk*.055,0x695443);
  for(let k=0;k<(ice?3:5);k++){
   const a=k*1.256,r=trunk*(ice?2.4:2.1),x=Math.cos(a)*r,z=Math.sin(a)*r;
   branch(v(0,.38,0),v(x,ground(x,z)-.055,z),trunk*.47,trunk*.12,0x594638);
  }
  const layers=ice?5:7;
  for(let j=0;j<layers;j++){
   const t=j/(layers-1),y=height*(.36+t*.57),reach=radius*(.91-.69*t),arms=ice?5:6;
   for(let k=0;k<arms;k++){
    const a=k*2*Math.PI/arms+j*.49+rnd()*.18,rr=reach*(.80+.19*rnd()),x=Math.cos(a)*rr,z=Math.sin(a)*rr;
    branch(v(0,y+.05,0),v(x*.86,y-height*.025,z*.86),trunk*.25,trunk*.055,ice?0x99b8c1:0x624f3b);
    const h=height*(ice?.075:.035);
    cluster(x*.60,y,z*.60,reach*.45,h,reach*.42,ice?0xb8dbe4:0x35574e);
    cluster(x*.70,y+h*.64,z*.70,reach*.34,h*.52,reach*.32,ice?0xecf3f4:0xd7e4e8);
   }
  }
  cluster(.04*radius,height*.96,0,radius*.16,height*.055,radius*.15,ice?0xd5eef4:0x49685d);
 }else if(kind==='plum'){
  const a=v(0,-.08,0),b=v(-.11,.75,0),c=v(.06,1.38,.08);
  branch(a,b,.15,.105,0x463b37);branch(b,c,.106,.074,0x57443b);
  // The plum belt lies on an inclined bank. Each exposed root continues
  // down to its own terrain point rather than ending at a flat local y=0.
  for(let k=0;k<5;k++){
   const ang=k*2*Math.PI/5+seed*.17,x=Math.cos(ang)*.39,z=Math.sin(ang)*.39;
   branch(v(0,.16,0),v(x,ground(x,z)-.05,z),.066,.016,0x59453d);
  }
  for(let k=0;k<5;k++){
   const ang=k*2.39996+seed*.23,r=radius*(.56+.14*rnd()),tip=v(Math.cos(ang)*r,1.62+.45*rnd(),Math.sin(ang)*r),joint=v(tip.x*.46,1.43,tip.z*.46);
   branch(k%2?b:c,joint,.075,.043,0x59453d);branch(joint,tip,.043,.014,0x674a42);
   for(let f=0;f<3;f++){
    const theta=ang+f*1.6,stem=v(tip.x*.84+Math.cos(theta)*.17,tip.y+.13,tip.z*.84+Math.sin(theta)*.17);
    branch(tip,stem,.018,.008,0x655047);
    cluster(stem.x,stem.y,stem.z,.19+.10*rnd(),.12+.08*rnd(),.18+.09*rnd(),[0xaa334d,0xc85b70,0xe396a0][(k+f)%3]!);
   }
  }
 }else{
  for(let k=0;k<19;k++){
   const a=k*2.39996,r=radius*.64*Math.sqrt(rnd()),x=Math.cos(a)*r,z=Math.sin(a)*r,h=.65+.68*rnd(),dx=(rnd()-.35)*.45,dz=(rnd()-.5)*.35;
   const y=ground(x,z),start=v(x,y-.045,z),joint=v(x+dx*.35,y+h*.54,z+dz*.35),tip=v(x+dx,y+h,z+dz);
   branch(start,joint,.019,.012,0xa19777);branch(joint,tip,.012,.006,0xc5bda0);
   const head=tip.clone().add(v(dx*.10,.10,dz*.10));
   branch(tip,head,.032,.023,0x816e51);
   const leaf=joint.clone().add(v(Math.cos(a)*.19,.12,Math.sin(a)*.19));branch(joint,leaf,.015,.002,0xc8c1ac);
  }
 }
 const geometry=new BufferGeometry();geometry.setAttribute('position',new Float32BufferAttribute(position,3));geometry.setAttribute('color',new Float32BufferAttribute(color,3));geometry.computeVertexNormals();geometry.computeBoundingBox();geometry.computeBoundingSphere();
 const mesh=new Mesh(geometry,new MeshLambertMaterial({vertexColors:true,flatShading:true}));mesh.name='cj02/winter-botany/'+kind;
 mesh.userData={owner:'C-J02',kind:'static',prototypeId:'cj02/winter-botany/'+kind,resourceOwner:'cj02/site-local',revision:'r1'};
 return mesh;
}

