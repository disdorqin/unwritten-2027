import {BufferGeometry,Color,DataTexture,Float32BufferAttribute,Group,InstancedMesh,Matrix4,MeshLambertMaterial,NearestFilter,RepeatWrapping,SRGBColorSpace} from 'three';
type Solid=readonly [east:number,floor:number,north:number,width:number,height:number,depth:number];
type Stone=Readonly<{solid:Solid;color:string}>;
/** Same footprint and same vertical anchors as the original square columns.
 * The bevel is just 3% of the width: no large invisible collision fringe. */
export function isCarvedPalaceShaft(s:Solid){
 return (s[3]===1.06&&s[4]===7.75&&s[5]===1.06)||(s[3]===1.4&&s[4]===12.6&&s[5]===1.4);
}
/** Shared full-height 8-sided octagonal stone shaft with carved vertical
 * ribs, moulded rings and flush end faces. The narrow grooves are modelled
 * into one connected surface rather than extra decorative blocks. */
function carvedColumn(){
 const outline=[[-.47,-.5],[0,-.5],[.47,-.5],[.5,-.47],[.5,0],[.5,.47],[.47,.5],[0,.5],[-.47,.5],[-.5,.47],[-.5,0],[-.5,-.47]];
 const profiles=[[0,1],[.025,1],[.037,.94],[.055,.94],[.064,1],[.074,.98],[.084,.96],[.916,.96],[.926,.98],[.936,1],[.945,.94],[.963,.94],[.975,1],[1,1]];
 const pos:number[]=[],uv:number[]=[],colors:number[]=[];
 function point(r:number,k:number){
  const [y,scale]=profiles[r]!,[x,z]=outline[k]!;
  const groove=k%3===1&&r>=6&&r<=7?.955:1;
  return [x!*scale*groove,y!,z!*scale*groove];
 }
 function vertex(v:number[],u:number,t:number,shade:number){pos.push(...v);uv.push(u,t);colors.push(shade,shade,shade)}
 function quad(a:number[],b:number[],c:number[],d:number[],u:number,v:number,ya:number,yb:number,shade:number){
  for(const [p,x,y] of [[a,u,ya],[d,u,yb],[c,v,yb],[a,u,ya],[c,v,yb],[b,v,ya]] as const)vertex(p,x,y,shade);
 }
 for(let r=0;r<profiles.length-1;r++)for(let k=0;k<outline.length;k++){
  const j=(k+1)%outline.length;
  quad(point(r,k),point(r,j),point(r+1,j),point(r+1,k),k/3,(k+1)/3,profiles[r]![0]!*5,profiles[r+1]![0]!*5,k%3===1?.79:k%3===2?.95:1);
 }
 for(const r of [0,profiles.length-1])for(let k=1;k<outline.length-1;k++){
  const ids=r===0?[0,k,k+1]:[0,k+1,k];
  for(const i of ids){const p=point(r,i);vertex(p,p[0]!+.5,p[2]!+.5,.85)}
 }
 const g=new BufferGeometry();g.setAttribute('position',new Float32BufferAttribute(pos,3));g.setAttribute('uv',new Float32BufferAttribute(uv,2));g.setAttribute('color',new Float32BufferAttribute(colors,3));g.computeVertexNormals();g.computeBoundingBox();return g;
}
export function palaceStoneMap(){
 const size=64,data=new Uint8Array(size*size*4);
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){
  const vein=(y+Math.floor(2*Math.sin(x*.17))+Math.floor(Math.sin(x*.49))+64)%21;
  const patch=.5+.5*Math.sin(x*.19+y*.10+Math.sin(y*.25));
  const grain=((x*17+y*31+x*y*7)%19)/18;
  const v=Math.max(0,Math.min(255,Math.round(210+22*patch+10*grain-(vein===0?23:vein===1?10:0))));
  data.set([v,v,Math.min(255,v+3),255],(y*size+x)*4);
 }
 const map=new DataTexture(data,size,size);map.name='palace/veined-neutral-stone-64px';map.colorSpace=SRGBColorSpace;map.wrapS=map.wrapT=RepeatWrapping;map.minFilter=map.magFilter=NearestFilter;map.needsUpdate=true;
 return map;
}
export function mountGoalAPalaceColumns(parent:Group,blocks:readonly Stone[],map:DataTexture){
 const rows=blocks.filter(b=>isCarvedPalaceShaft(b.solid));
 const root=new Group();root.name='goal-a/palace/carved-colonnade';
 const geo=carvedColumn(),mat=new MeshLambertMaterial({map,vertexColors:true,flatShading:true,emissive:0x526170,emissiveMap:map,emissiveIntensity:.40});
 const batch=new InstancedMesh(geo,mat,rows.length),pose=new Matrix4(),tint=new Color();
 rows.forEach(({solid:[e,y,n,w,h,d],color},i)=>{
  pose.makeScale(w,h,d).setPosition(e,y,-n);
  batch.setMatrixAt(i,pose);batch.setColorAt(i,tint.set(color));
 });
 batch.name='goal-a/palace/carved-column-shaft';batch.computeBoundingBox();batch.computeBoundingSphere();
 batch.userData={owner:'goal-a',domainId:'underground/palace',spaceId:'colonnades',assetId:batch.name,partId:'mesh',prototypeId:'goal-a/palace/stone-shaft-v1',kind:'instance',state:'S1',revision:'r1',resourceOwner:'goal-a/palace-masonry',supportId:'canonical-palace-column-footprint',bounds:{min:batch.boundingBox!.min.toArray(),max:batch.boundingBox!.max.toArray()}};
 root.add(batch);parent.add(root);
 return {root,count:rows.length,dispose(){root.removeFromParent();batch.dispose();geo.dispose();mat.dispose();root.clear()}};
}
