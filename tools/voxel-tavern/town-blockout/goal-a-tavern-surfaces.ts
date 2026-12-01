import {BoxGeometry,Color,DataTexture,ExtrudeGeometry,Group,Mesh,MeshLambertMaterial,MeshBasicMaterial,NearestFilter,PlaneGeometry,RepeatWrapping,Shape,SRGBColorSpace,Vector3,BufferGeometry,Float32BufferAttribute,CylinderGeometry} from 'three';
type Surface='wood'|'darkWood'|'stone'|'floor'|'panel';
/** Consistent, broad wood grain and stone faces: no brick pattern inside
 * every actual brick, no high-frequency black noise. Pixel edges stay crisp. */
export function tavernSurfaceTexture(family:Surface,size=64){
 const data=new Uint8Array(size*size*4);
 const base=new Color(family==='wood'||family==='panel'?0x906745:family==='darkWood'?0x4e3728:family==='floor'?0x6f513a:0x726d64);
 const rgb=base.getHex();const channels=[rgb>>16,rgb>>8&255,rgb&255];
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){
  const nx=x/size,ny=y/size,grain=((x*31+y*17+x*y*3)%53)/53;
  let factor:number;
  if(family==='stone'){
   const mineral=.5+.5*Math.sin(nx*9+Math.sin(ny*5)*.8);
   const seam=Math.abs(ny-(.61+.08*Math.sin(nx*5.5)+.035*Math.sin(nx*15)));
   factor=.72+.22*mineral+.06*grain+(seam<.025?-.10:seam<.045?.06:0);
   // A narrow darker lower course and bevel read as one dressed stone.
   if(y<2||x<1)factor*=.79;
  }else{
   const ring=.5+.5*Math.sin((nx*20+.12*Math.sin(ny*7)+.09*Math.sin(ny*13))*Math.PI);
   factor=.79+.18*ring+.045*grain;
   if(family==='panel'){
    // Each UV repeat is one recessed cabinet panel. Contact/bevel shading
    // is baked into the existing facing, not an extra wall or light.
    const edge=Math.min(nx,1-nx,ny,1-ny);
    factor*=edge<.055?.60:edge<.095?1.08:edge<.145?.72:.94;
    if(ny<.18)factor*=.80;
   }
   if(family==='floor'){
    const board=Math.floor(nx*8),seam=x%Math.max(1,Math.floor(size/8))===0;
    factor*=.86+.10*((board*7)%5)/4;
    if(seam||(y+board*11)%size<1)factor*=.55;
   }
  }
  data.set([...channels.map(c=>Math.round(c*factor)),255],(y*size+x)*4);
 }
 const t=new DataTexture(data,size,size);t.colorSpace=SRGBColorSpace;t.minFilter=t.magFilter=NearestFilter;t.wrapS=t.wrapT=RepeatWrapping;t.needsUpdate=true;
 return t;
}
/** Architectural finish fixed to the existing room, not a second room.
 * Original walkable floor and original counter footprint remain canonical. */
export function mountGoalATavernSurfaces(parent:Group){
 const root=new Group();root.name='goal-a/tavern/architectural-finish';parent.add(root);
 const owned:Mesh[]=[];
 const floorMap=tavernSurfaceTexture('floor'),woodMap=tavernSurfaceTexture('wood'),darkMap=tavernSurfaceTexture('darkWood');
 floorMap.repeat.set(3,2);woodMap.repeat.set(2,1);
 const panelMap=tavernSurfaceTexture('panel');panelMap.repeat.set(6,1);
 const floorMat=new MeshLambertMaterial({map:floorMap,color:0xeee2d0,emissive:0xa47749,emissiveMap:floorMap,emissiveIntensity:.39}),wood=new MeshLambertMaterial({map:woodMap,emissive:0x98673b,emissiveMap:woodMap,emissiveIntensity:.35}),dark=new MeshLambertMaterial({map:darkMap,emissive:0x6f4b2e,emissiveMap:darkMap,emissiveIntensity:.29}),panel=new MeshLambertMaterial({map:panelMap,emissive:0xa47749,emissiveMap:panelMap,emissiveIntensity:.43});
 function add(name:string,geometry:BoxGeometry|PlaneGeometry|ExtrudeGeometry,material:MeshLambertMaterial,p:Vector3){
  const m=new Mesh(geometry,material);m.name=name;m.position.copy(p);
  m.userData={owner:'goal-a',domainId:'underground/warrior-city',spaceId:'tavern',assetId:'goal-a/tavern/'+name,partId:'mesh',revision:'r1',state:'S0',kind:'static',resourceOwner:'goal-a/tavern-finish',supportId:'c2-tavern-original-shell'};
  root.add(m);owned.push(m);return m;
 }
 const floor=add('continuous-board-floor',new PlaneGeometry(10.15,9.15),floorMat,new Vector3(125,.014,-19.55));floor.rotation.x=-Math.PI/2;
 // The bar's old stone base remains the exact collision solid; a single
 // wooden facing and two continuous mouldings give it the V3 cabinet read.
 add('bar-wainscot',new BoxGeometry(7.35,.82,.045),panel,new Vector3(124.85,.48,-22.65));
 for(const y of [.13,.86])add('bar-continuous-trim-'+y,new BoxGeometry(7.5,.115,.10),dark,new Vector3(124.85,y,-22.61));
 // Real bevelled timber, not stair-step cube braces. Four bays sit well
 // above the original standing headroom and touch the existing ceiling.
 const shape=new Shape();shape.moveTo(-.125,-.125);shape.lineTo(.125,-.125);shape.lineTo(.125,.125);shape.lineTo(-.125,.125);shape.closePath();
 for(const n of [16.5,19.65,22.7])for(const side of [-1,1]){
  const a=new Vector3(125+side*4.9,2.52,-n),b=new Vector3(125+side*3.55,3.8,-n),d=b.clone().sub(a);
  const g=new ExtrudeGeometry(shape,{depth:d.length(),bevelEnabled:true,bevelSegments:1,steps:1,bevelSize:.025,bevelThickness:.025});
  const m=add('timber-brace-'+n+'-'+side,g,wood,a);m.quaternion.setFromUnitVectors(new Vector3(0,0,1),d.normalize());
 }
 // The masonry surround follows the existing firebox, with carved radial
 // voussoirs. The old physical hearth is untouched and no light is created.
 const hearthStone=tavernSurfaceTexture('stone'),stone=new MeshLambertMaterial({map:hearthStone,color:0xaaa092,emissive:0x92613b,emissiveMap:hearthStone,emissiveIntensity:.36});
 const soot=new MeshLambertMaterial({color:0x201d1b});
 const flameMat=new MeshBasicMaterial({vertexColors:true});
 const logMat=new MeshLambertMaterial({map:darkMap,color:0x87705a});
 const centre=121.2,z=-22.03,spring=1.04,inner=.69,outer=.92;
 for(let i=0;i<9;i++){
  const a=i*Math.PI/9+.016,b=(i+1)*Math.PI/9-.016;
  const s=new Shape();s.moveTo(Math.cos(a)*inner,Math.sin(a)*inner);
  s.lineTo(Math.cos(a)*outer,Math.sin(a)*outer);s.lineTo(Math.cos(b)*outer,Math.sin(b)*outer);s.lineTo(Math.cos(b)*inner,Math.sin(b)*inner);s.closePath();
  add('hearth-arch-'+i,new ExtrudeGeometry(s,{depth:.19,steps:1,bevelEnabled:true,bevelSegments:1,bevelSize:.025,bevelThickness:.018}),stone,new Vector3(centre,spring,z));
 }
 add('hearth-recess',new BoxGeometry(1.28,.89,.05),soot,new Vector3(centre,.83,-22.97));
 // Three charred split logs and a single sculpted faceted ember/flame mesh.
 // These sit entirely on the existing stone bed.
 for(let j=0;j<3;j++){
  const log=new Mesh(new CylinderGeometry(.095,.13,.93,6),logMat);log.name='hearth-charred-log-'+j;
  log.position.set(centre+(j-1)*.07,.49+j*.035,-22.48+(j-1)*.14);log.rotation.set(.15*j,0,Math.PI/2+(j-1)*.17);
  root.add(log);owned.push(log);
 }
 const verts:number[]=[],tones:number[]=[];
 const tri=(a:number[],b:number[],c:number[],tone:number)=>{const color=new Color(tone);for(const v of [a,b,c]){verts.push(...v);tones.push(color.r,color.g,color.b)}};
 for(let j=0;j<5;j++){
  const x=centre+(j-2)*.19,y=.55,z=-22.50+(j%2)*.14,h=.29+(j%3)*.16,r=.14;
  const base=[ [x-r,y,z-r],[x+r,y,z-r],[x+r,y,z+r],[x-r,y,z+r] ];
  const tip=[x+(j%2?.065:-.055),y+h,z+.02];
  for(let k=0;k<4;k++)tri(base[k]!,base[(k+1)%4]!,tip,k%2?0xdd6328:0xf5b647);
 }
 const fg=new BufferGeometry();fg.setAttribute('position',new Float32BufferAttribute(verts,3));fg.setAttribute('color',new Float32BufferAttribute(tones,3));fg.computeVertexNormals();
 const fire=new Mesh(fg,flameMat);fire.name='hearth-faceted-embers';root.add(fire);owned.push(fire);
 return {root,dispose(){root.removeFromParent();for(const m of owned)m.geometry.dispose();for(const m of [floorMat,wood,dark,panel,stone,soot,flameMat,logMat])m.dispose();for(const t of [floorMap,woodMap,darkMap,panelMap,hearthStone])t.dispose();root.clear()}};
}
