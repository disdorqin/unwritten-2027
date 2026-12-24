import {BoxGeometry,InstancedMesh,Matrix4,MeshLambertMaterial} from 'three';
import {Color,createBox,Entity,Mesh,MeshInstance,StandardMaterial,Vec3,type Application} from 'playcanvas';
import {addMascotToNpcBatch,townMascotParts} from '../../../../tools/voxel-tavern/town-blockout/town-mascot';
import type {ZodiacView} from '../network/zodiac-activity-bridge';
import type {StarStoneLocation} from '../../../shared/zodiac-star-stones';

type Story=NonNullable<ZodiacView['story']>;
const samePoint=(a:StarStoneLocation,b:StarStoneLocation)=>a.layer===b.layer&&
 Math.hypot(a.east-b.east,a.north-b.north,a.height-b.height)<.001;
/** Original sheep model and gait, driven only by the accepted story lease.
 * The legacy Three batch evaluates CPU transforms only; all visible drawing
 * is one native PlayCanvas mesh and allocates only when the story is nearby. */
export function createOriginalXiaoweiStory(app:Application){
 let story:Story|undefined,epoch=0,ready:StarStoneLocation|undefined;
 const matrix=new Matrix4();
 function create(){
  const sourceGeo=new BoxGeometry(),sourceTint=new MeshLambertMaterial();
  const source=new InstancedMesh(sourceGeo,sourceTint,townMascotParts.length);
  const drawSource=addMascotToNpcBatch(source,0,{now:()=>epoch,groundAt:()=>undefined,visible:()=>true,
   follow:()=>story?{x:story.point.east,n:story.point.north,ground:story.point.height,yaw:story.yaw,speed:story.speed}:undefined});
  const base=createBox(app.graphicsDevice,{halfExtents:new Vec3(.5,.5,.5)});
  const points:number[]=[],faceNormals:number[]=[],triangles:number[]=[];base.getPositions(points);base.getNormals(faceNormals);base.getIndices(triangles);base.destroy();
  const positions=new Float32Array(points.length*townMascotParts.length),normals=new Float32Array(positions.length),indices:number[]=[],colors:number[]=[];
  for(const [i,{tint}] of townMascotParts.entries()){
   const rgb=new Color().fromString(tint).linear();
   for(let v=0;v<points.length;v+=3)colors.push(rgb.r,rgb.g,rgb.b,1);
   for(const triangle of triangles)indices.push(triangle+i*points.length/3);
  }
  const root=new Entity('original-xiaowei-story'),mesh=new Mesh(app.graphicsDevice),material=new StandardMaterial();
  material.useSkybox=false;material.diffuse.set(1,1,1);material.diffuseVertexColor=true;material.vertexColorGamma=false;material.specular.set(0,0,0);material.update();
  let presented:StarStoneLocation|undefined;
  function paint(){
   if(!drawSource()||!story)return;
   for(let i=0;i<townMascotParts.length;i++){
    source.getMatrixAt(i,matrix);const m=matrix.elements,offset=i*points.length;
    for(let j=0;j<points.length;j+=3){
     const x=points[j]!,y=points[j+1]!,z=points[j+2]!;
     positions[offset+j]=m[0]!*x+m[4]!*y+m[8]!*z+m[12]!;
     positions[offset+j+1]=m[1]!*x+m[5]!*y+m[9]!*z+m[13]!;
     positions[offset+j+2]=m[2]!*x+m[6]!*y+m[10]!*z+m[14]!;
     const nx=faceNormals[j]!,ny=faceNormals[j+1]!,nz=faceNormals[j+2]!;
     const vx=m[0]!*nx+m[4]!*ny+m[8]!*nz,vy=m[1]!*nx+m[5]!*ny+m[9]!*nz,vz=m[2]!*nx+m[6]!*ny+m[10]!*nz;
     const inv=1/(Math.hypot(vx,vy,vz)||1);
     normals[offset+j]=vx*inv;normals[offset+j+1]=vy*inv;normals[offset+j+2]=vz*inv;
    }
   }
   mesh.setPositions(positions);mesh.setNormals(normals);mesh.update();presented=story.point;
  }
  mesh.setColors(colors);mesh.setIndices(indices);paint();
  root.addComponent('render',{meshInstances:[new MeshInstance(mesh,material,root)],castShadows:false});
  app.root.addChild(root);
  return {root,paint,shown:(point:StarStoneLocation)=>!!presented&&samePoint(presented,point),dispose(){root.destroy();mesh.destroy();material.destroy();source.dispose();sourceGeo.dispose();sourceTint.dispose();}};
 }
 let art:ReturnType<typeof create>|undefined;
 function sync(view:ZodiacView|undefined,foot:{east:number;north:number;height:number},now:number|undefined,ground:(p:StarStoneLocation)=>boolean){
  const wanted=view?.domainId==='town'?view.story:undefined;
  ready=undefined;
  if(!wanted||now===undefined||!Number.isFinite(now)||Math.hypot(wanted.point.east-foot.east,wanted.point.north-foot.north,wanted.point.height-foot.height)>65||!ground(wanted.point)){
   story=undefined;if(art){if(wanted)art.root.enabled=false;else {art.dispose();art=undefined;}}return;
  }
  story=wanted;epoch=now;
  if(art){art.paint();art.root.enabled=true;}else art=create();
  if(story.phase==='witness'&&story.canHandoff&&art.shown(story.point)&&view!.ringCount===11&&view!.goatRevealed===true&&!view!.firstKeyLit&&!view!.carried.length)ready=story.point;
 }
 return {sync,ready:(point:StarStoneLocation)=>!!art?.root.enabled&&!!ready&&samePoint(ready,point),dispose(){art?.dispose();art=undefined;ready=undefined;}};
}
