import {BufferGeometry,Float32BufferAttribute,Color,Group,InstancedMesh,MeshStandardMaterial,MeshBasicMaterial,Object3D} from 'three';
import type {CrystalCavernBlock} from './underground-crystal-cavern.js';

type Growth={id:string;pieces:CrystalCavernBlock[];monolith:boolean};
const spike=/^(u3\/crystals\/\d+\/spike-\d+)-tier-\d+$/;
const mono=/^(u3\/hall\/monolith-\d+)\/(spine|facet)-/;
const socket=/^u3\/crystals\/\d+\/socket-/;
const attached=/^u3\/light\/attached-(\d+)-(\d+)$/;
const shale=/^(u3\/vault\/hanging-shale-.*)-tier-\d+$/;
export function isGoalACrystalGeology(p:CrystalCavernBlock){return !p.solid&&(spike.test(p.name)||mono.test(p.name)||socket.test(p.name)||attached.test(p.name)||shale.test(p.name)||p.name.startsWith('u3/floor/lichen-boulder-'))}

/** Closed continuous mineral growth: polygonal prism, asymmetric crown, long
 * planar faces. Per-face tonal variation and darker root remain visible in
 * the existing cold light, instead of emissive stacks of disconnected boxes. */
function faceted(rings:readonly (readonly [number,number,number])[],sides:number,rock=false){
 const v:number[]=[],uv:number[]=[],colors:number[]=[];
 const point=(r:number,k:number)=>{const [y,radius,twist]=rings[r]!,a=k*Math.PI*2/sides+twist;return [Math.cos(a)*radius,y,Math.sin(a)*radius] as const};
 const tri=(a:readonly number[],b:readonly number[],c:readonly number[],shade:number)=>{
  for(const p of [a,b,c]){v.push(...p);uv.push(p[0]+.5,p[1]);const root=.63+.37*Math.min(1,Math.max(0,p[1]*3));colors.push(shade*root,shade*root,shade*root)}
 };
 for(let r=0;r<rings.length-1;r++)for(let k=0;k<sides;k++){
  const next=(k+1)%sides,a=point(r,k),b=point(r,next),c=point(r+1,next),d=point(r+1,k);
  const tone=rock?.58+((k*11+r*7)%13)*.032:[.54,.9,.72,1,.61,.83][k%6]!;
  tri(a,d,c,tone);tri(a,c,b,tone);
 }
 for(let k=1;k<sides-1;k++){tri(point(0,0),point(0,k),point(0,k+1),.45);tri(point(rings.length-1,0),point(rings.length-1,k+1),point(rings.length-1,k),.9)}
 const g=new BufferGeometry();g.setAttribute('position',new Float32BufferAttribute(v,3));g.setAttribute('uv',new Float32BufferAttribute(uv,2));g.setAttribute('color',new Float32BufferAttribute(colors,3));g.computeVertexNormals();g.computeBoundingBox();return g;
}
const crystalProfiles=[
 [[0,.39,0],[.12,.5,0],[.69,.38,0],[.86,.23,.10],[1,.025,.18]],
 [[0,.36,.17],[.20,.5,.17],[.76,.35,.17],[.91,.16,.17],[1,.015,.17]],
] as const;
const rockProfile=[[0,.34,.17],[.22,.5,0],[.62,.43,.17],[.87,.27,.34],[1,.11,.34]] as const;
type Row={id:string;x:number;y:number;z:number;w:number;h:number;d:number;rz:number;ry?:number;tint:number;kind:0|1|2};
export function mountGoalACrystalGeology(parent:Group,pieces:readonly CrystalCavernBlock[],trailEast:(n:number)=>number,trailHeight:(n:number)=>number){
 const group=new Group();group.name='goal-a/crystal-geology';const growth=new Map<string,Growth>(),rows:Row[]=[];
 for(const p of pieces){
  if(!isGoalACrystalGeology(p))continue;
  const s=p.name.match(spike),m=p.name.match(mono),sh=p.name.match(shale);
  if(s||m||sh){const id=(s||m||sh)![1]!;const bucket=growth.get(id)??{id,pieces:[],monolith:!!m};bucket.pieces.push(p);growth.set(id,bucket);continue}
  const [x,y,n]=p.center,[w,h,d]=p.size;
  const lamp=p.name.match(attached);
  if(lamp){
   const angle=p.rotationZ,j=Number(lamp[2]);
   rows.push({id:p.name,x:x+Math.sin(angle)*h/2,y:y-Math.cos(angle)*h/2,z:-n,w,h,d,rz:angle,tint:j%3===0?0x83d8ef:0x68e0d3,kind:j%2===0?0:1});
   continue;
  }
  rows.push({id:p.name,x,y:y-h/2,z:-n,w,h,d,rz:0,tint:0x62676b,kind:2});
 }
 // Growth keeps authored roots and +20° direction. Enlarge only far from
 // ALL reachable route strips (including side branch, quay and overlook).
 for(const {id,pieces:parts,monolith} of growth.values()){
  const hanging=id.startsWith('u3/vault/');
  if(hanging){
   const first=parts[0]!,last=parts[parts.length-1]!;
   rows.push({id,x:first.center[0],y:first.center[1]+first.size[1]/2,z:-first.center[2],w:first.size[0],h:parts.reduce((s,p)=>s+p.size[1],0),d:first.size[2],rz:Math.PI,tint:0x63696c,kind:2});continue;
  }
  const core=monolith?parts.filter(p=>p.name.includes('/spine-')):parts;
  const first=core[0]!,angle=first.rotationZ;
  const height=core.reduce((s,p)=>s+p.size[1],0),[x,y,n]=first.center;
  const e=x+Math.sin(angle)*first.size[1]/2,base=y-Math.cos(angle)*first.size[1]/2;
  const cluster=Number(id.split('/')[2]),shard=Number(id.split('-').at(-1));
  const tint=monolith?0x82dbef:cluster%8===0?0x9b77d1:cluster%8===4?0x679fd0:cluster%8===2?0x83a9e6:0x59ddc8;
  const away=Math.abs(e-trailEast(n))>12&&Math.abs(n-56)>7&&Math.abs(n-76)>7;
  const scale=away?(monolith?2.5:shard===0?2.6:1.65):1;
  rows.push({id,x:e,y:base,z:-n,w:first.size[0]*scale,h:height,d:first.size[2]*scale,rz:angle,tint,kind:monolith||shard%2===0?0:1});
  if(away&&!monolith&&shard===0){
   // A connected angular bed below the existing growth, never walkable.
   rows.push({id:id+'/bed',x:e,y:base-.62,z:-n,w:3.8,h:.72,d:3.2,rz:0,tint:0x616c71,kind:2});
  }
 }
 // A few composed mineral outcrops frame the enormous existing passage.
 // All are outside the 6.4m route, north of the vestibule, and avoid the
 // side-branch/quay/overlook bands. They are scenery, never support or ore.
 for(const [i,n,side] of [[0,14,-1],[1,28,-1],[2,36,-1],[3,44,1],[4,88,-1],[5,94,1]] as const){
  const e=trailEast(n)+side*10.7,h=trailHeight(n);
  rows.push({id:'outcrop/'+i+'/base',x:e,y:h-.5,z:-n,w:5.4,h:1.8,d:5.2,rz:0,tint:0x626b70,kind:2});
  rows.push({id:'outcrop/'+i+'/back',x:e+side*2.1,y:h-.48,z:-n-1.1,w:4.7,h:4.4,d:3.7,rz:0,tint:0x4b535d,kind:2});
  // Uneven mineral crust on the two rock lobes, still outside the path.
  for(let j=0;j<11;j++){
   const a=j*2.39996,r=j===0?0:j<7?1.15+(j%3)*.35:2.05;
   const tall=j===0?5.4:j<7?1.35+(j%4)*.85:.55+(j%3)*.37;
   const wide=j===0?2.0:j<7?.71+(j%3)*.30:.38+(j%3)*.14;
   rows.push({id:'outcrop/'+i+'/shard-'+j,x:e+Math.cos(a)*r,y:h+(j<7?.55:.27),z:-n+Math.sin(a)*r,w:wide,h:tall,d:wide*.91,rz:Math.PI/9,ry:a,tint:i%3===1?(j%3===0?0x9b77d1:0x70c6eb):j%3===0?0x7ef9df:0x43b8c8,kind:j%2===0?0:1});
  }
 }
 // Crystals are intrinsically luminous. Bake root/face tonal contrast in
 // vertex colors, not extra lamps or a white emissive wash over all hues.
 const crystalMat=new MeshBasicMaterial({vertexColors:true});
 const rockMat=new MeshStandardMaterial({vertexColors:true,roughness:1,flatShading:true});
 const meshes:InstancedMesh[]=[],pose=new Object3D(),color=new Color();
 for(const kind of [0,1,2] as const){
  const data=rows.filter(r=>r.kind===kind);if(!data.length)continue;
  const geo=faceted(kind===2?rockProfile:crystalProfiles[kind],kind===2?7:6,kind===2);
  const batch=new InstancedMesh(geo,kind===2?rockMat:crystalMat,data.length);batch.name='goal-a/crystal-geology/'+(kind===2?'strata':kind===0?'prism-a':'prism-b');
  data.forEach((r,i)=>{pose.position.set(r.x,r.y,r.z);pose.rotation.set(0,r.ry??0,r.rz,'YXZ');pose.scale.set(r.w,r.h,r.d);pose.updateMatrix();batch.setMatrixAt(i,pose.matrix);batch.setColorAt(i,color.setHex(r.tint))});
  batch.computeBoundingBox();batch.computeBoundingSphere();
  batch.userData={owner:'goal-a',domainId:'underground/crystal',spaceId:'cavern',assetId:batch.name,partId:'mesh',prototypeId:'goal-a/faceted-geology/'+kind,revision:'r1',kind:'instance',state:'S1',resourceOwner:'goal-a/crystal-geology',supportId:'canonical-cavern-route',bounds:{min:batch.boundingBox!.min.toArray(),max:batch.boundingBox!.max.toArray()}};
  group.add(batch);meshes.push(batch);
 }
 parent.add(group);let disposed=false;
 return {group,meshes,rows,dispose(){if(disposed)return;disposed=true;group.removeFromParent();for(const m of meshes){m.dispose();m.geometry.dispose()}crystalMat.dispose();rockMat.dispose();group.clear()}};
}
