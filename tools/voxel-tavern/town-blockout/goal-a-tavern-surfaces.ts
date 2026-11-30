import {BoxGeometry,Color,DataTexture,ExtrudeGeometry,Group,Mesh,MeshLambertMaterial,NearestFilter,PlaneGeometry,RepeatWrapping,Shape,SRGBColorSpace,Vector3} from 'three';
type Surface='wood'|'darkWood'|'stone'|'floor';
/** Consistent, broad wood grain and stone faces: no brick pattern inside
 * every actual brick, no high-frequency black noise. Pixel edges stay crisp. */
export function tavernSurfaceTexture(family:Surface,size=64){
 const data=new Uint8Array(size*size*4);
 const base=new Color(family==='wood'?0x906745:family==='darkWood'?0x4e3728:family==='floor'?0x6f513a:0x726d64);
 const rgb=base.getHex();const channels=[rgb>>16,rgb>>8&255,rgb&255];
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){
  const nx=x/size,ny=y/size,grain=((x*31+y*17+x*y*3)%53)/53;
  let factor:number;
  if(family==='stone'){
   const mineral=.5+.5*Math.sin(nx*9+Math.sin(ny*5)*.8);
   factor=.78+.18*mineral+.06*grain;
   if(y<2||x<2)factor*=.80;
  }else{
   const ring=.5+.5*Math.sin((nx*20+.12*Math.sin(ny*7)+.09*Math.sin(ny*13))*Math.PI);
   factor=.79+.18*ring+.045*grain;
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
 const floorMat=new MeshLambertMaterial({map:floorMap,color:0xeee2d0}),wood=new MeshLambertMaterial({map:woodMap}),dark=new MeshLambertMaterial({map:darkMap});
 function add(name:string,geometry:BoxGeometry|PlaneGeometry|ExtrudeGeometry,material:MeshLambertMaterial,p:Vector3){
  const m=new Mesh(geometry,material);m.name=name;m.position.copy(p);
  m.userData={owner:'goal-a',domainId:'underground/warrior-city',spaceId:'tavern',assetId:'goal-a/tavern/'+name,partId:'mesh',revision:'r1',state:'S0',kind:'static',resourceOwner:'goal-a/tavern-finish',supportId:'c2-tavern-original-shell'};
  root.add(m);owned.push(m);return m;
 }
 const floor=add('continuous-board-floor',new PlaneGeometry(10.15,9.15),floorMat,new Vector3(125,.014,-19.55));floor.rotation.x=-Math.PI/2;
 // The bar's old stone base remains the exact collision solid; a single
 // wooden facing and two continuous mouldings give it the V3 cabinet read.
 add('bar-wainscot',new BoxGeometry(7.35,.82,.045),wood,new Vector3(124.85,.48,-22.65));
 for(const y of [.13,.86])add('bar-continuous-trim-'+y,new BoxGeometry(7.5,.115,.10),dark,new Vector3(124.85,y,-22.61));
 // Real bevelled timber, not stair-step cube braces. Four bays sit well
 // above the original standing headroom and touch the existing ceiling.
 const shape=new Shape();shape.moveTo(-.125,-.125);shape.lineTo(.125,-.125);shape.lineTo(.125,.125);shape.lineTo(-.125,.125);shape.closePath();
 for(const n of [16.5,19.65,22.7])for(const side of [-1,1]){
  const a=new Vector3(125+side*4.9,2.52,-n),b=new Vector3(125+side*3.55,3.8,-n),d=b.clone().sub(a);
  const g=new ExtrudeGeometry(shape,{depth:d.length(),bevelEnabled:true,bevelSegments:1,steps:1,bevelSize:.025,bevelThickness:.025});
  const m=add('timber-brace-'+n+'-'+side,g,wood,a);m.quaternion.setFromUnitVectors(new Vector3(0,0,1),d.normalize());
 }
 return {root,dispose(){root.removeFromParent();for(const m of owned)m.geometry.dispose();for(const m of [floorMat,wood,dark])m.dispose();for(const t of [floorMap,woodMap,darkMap])t.dispose();root.clear()}};
}
