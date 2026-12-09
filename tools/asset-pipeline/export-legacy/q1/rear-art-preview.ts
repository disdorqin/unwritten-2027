import { AmbientLight, Color, DirectionalLight, Group, InstancedMesh, Object3D, PerspectiveCamera, Scene, Vector3, WebGLRenderer } from 'three';
import { createA31PublicSummitRoute } from '../../../voxel-tavern/town-blockout/town-a31-public-summit';
import { createRearArtPrototypes } from './rear-art-geometry';
import { applyRearTerrainStyle } from './rear-art-terrain-style';

type Placement = {kind:string; east:number; north:number; height:number; scale:readonly number[]; yaw:number; rotation?:readonly number[];cluster:string;lodRank:number};
/** Detached source visual review. No player, permission or transport state is created. */
export async function prepareRearArtPreview(data:{placements:Placement[]}) {
  const scene=new Scene(), skyline=new Group();scene.add(skyline);
  scene.background=new Color('#b1c5dc');
  const ambient=new AmbientLight('#dce8f4',1.4),sun=new DirectionalLight('#fff0d8',2);
  sun.position.set(-800,1400,400);scene.add(ambient,sun);
  const route=createA31PublicSummitRoute({town:scene,skyline,now:()=>0,yieldFrame:async()=>{}});
  if(!await route.prepare())throw Error('Original four-sector host failed: '+JSON.stringify(route.state()));
  const owner=scene.getObjectByName('town-d2-r30-production');
  if(!owner)throw Error('Original production owner missing');owner.visible=true;
  const terrainStyle=applyRearTerrainStyle(owner);
  const prototypes=createRearArtPrototypes();
  const art=new Group();art.name='q1-rear-art-source-preview';art.position.set(300,0,-676);scene.add(art);
  const renderer=new WebGLRenderer({antialias:true,preserveDrawingBuffer:true});renderer.setSize(1280,720);renderer.setPixelRatio(1);
  document.body.style.margin='0';document.body.append(renderer.domElement);
  const camera=new PerspectiveCamera(52,1280/720,.5,12000);
  let meshes:InstancedMesh[]=[];
  function render(position:number[],target:number[],night=false,enabled=true){
    for(const mesh of meshes)art.remove(mesh);meshes=[];
    const groups=new Map<string,{kind:string;lod:number;placements:Placement[]}>();
    if(enabled)for(const p of data.placements as (Placement&{near:boolean;far:boolean})[]){
      const distance=Math.hypot(p.east-position[0]!,p.north-position[2]!);
      if(distance>4200)continue;
      // Same rule as the packaged scopes: individual detail inside 640m,
      // merged grove canopy and large relief beyond it.
      if(!(distance<640?p.near:p.far))continue;
      const lod=distance<220?0:distance<650?1:2;
      const cell=lod===0?64:lod===1?256:512;
      const key=p.kind+':'+lod+':'+Math.floor(p.east/cell)+':'+Math.floor(p.north/cell);
      const group=groups.get(key)??{kind:p.kind,lod,placements:[]};group.placements.push(p);groups.set(key,group);
    }
    const dummy=new Object3D();
    for(const group of groups.values()){
      const prototype=prototypes.get(group.kind as never);if(!prototype)throw Error('Missing prototype '+group.kind);
      const mesh=new InstancedMesh(prototype.lods[group.lod]!,prototype.material,group.placements.length);
      for(const [index,p] of group.placements.entries()){
        dummy.position.set(p.east,p.height,-p.north);if(p.rotation)dummy.quaternion.set(p.rotation[0]!,p.rotation[1]!,p.rotation[2]!,p.rotation[3]!);else dummy.rotation.set(0,p.yaw,0);dummy.scale.set(p.scale[0]!,p.scale[1]!,p.scale[2]!);dummy.updateMatrix();mesh.setMatrixAt(index,dummy.matrix);
      }
      mesh.computeBoundingSphere();art.add(mesh);meshes.push(mesh);
    }
    route.setNight(night);ambient.intensity=night?.65:1.4;sun.intensity=night?.3:2;scene.background=new Color(night?'#17263e':'#b1c5dc');
    camera.position.set(position[0]!+300,position[1]!,-position[2]!-676);camera.lookAt(new Vector3(target[0]!+300,target[1]!,-target[2]!-676));camera.updateMatrixWorld();
    renderer.render(scene,camera);
    return {calls:renderer.info.render.calls,triangles:renderer.info.render.triangles,artBatches:meshes.length,artInstances:meshes.reduce((n,m)=>n+m.count,0),sourcePlacements:data.placements.length,source:route.state().installed,terrainStyle:terrainStyle.stats,night,enabled};
  }
  return {render,dispose(){meshes.forEach(mesh=>art.remove(mesh));for(const p of prototypes.values()){p.lods.forEach(g=>g.dispose());p.material.dispose();}terrainStyle.dispose();route.dispose();renderer.dispose();renderer.domElement.remove();}};
}
