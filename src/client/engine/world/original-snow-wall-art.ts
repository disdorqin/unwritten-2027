import {Color,createBox,Entity,Mesh,MeshInstance,StandardMaterial,Vec3,type Application} from 'playcanvas';
import {wallCellCentre,WALL_CELL,type SnowWallTeam} from '../../../presence/snowfight';
import type {OriginalSnowWallBlock} from '../network/original-snow-wall-bridge';

export function originalSnowWallTint(team:SnowWallTeam,hp:number){
 const snow=new Color().fromString('#eef6ff').linear();
 if(team!==2)snow.lerp(snow,new Color().fromString(team===0?'#e2543e':'#e9aa3d').linear(),.25);
 const strength=hp===3?1:hp===2?.82:.6;
 return snow.mulScalar(strength);
}
/** One batched draw, allocated only once real walls are visible on mounted town
 * ground. Wall state changes rebuild the small mesh; unchanged frames do not. */
export function createOriginalSnowWallArt(app:Application){
 let live:{root:Entity;mesh:Mesh;material:StandardMaterial}|undefined;
 let shape:{positions:number[];normals:number[];indices:number[]}|undefined;
 let shown=new Map<OriginalSnowWallBlock,number>();
 function geometry(){
  if(!shape){
   const box=createBox(app.graphicsDevice,{halfExtents:new Vec3(.25,.25,.25)});
   const positions:number[]=[],normals:number[]=[],indices:number[]=[];
   box.getPositions(positions);box.getNormals(normals);box.getIndices(indices);box.destroy();
   shape={positions,normals,indices};
  }
  return shape;
 }
 function update(blocks:readonly OriginalSnowWallBlock[]|undefined,ground:(e:number,n:number)=>number|undefined){
  if(!blocks){if(live)live.root.enabled=false;return;}
  if(!blocks.length){if(live)dispose();return;}
  // Recheck renderer intake at the host's low periodic cadence: the same
  // canonical wire state may become visible as its ground streams in.
  const visible=new Map<OriginalSnowWallBlock,number>();
  for(const row of blocks){
   const h=ground(wallCellCentre(row.gx),wallCellCentre(row.gy));
   if(h!==undefined&&Number.isFinite(h))visible.set(row,h);
  }
  if(!visible.size){if(live)live.root.enabled=false;return;}
  if(live&&visible.size===shown.size&&[...visible].every(([r,h])=>shown.get(r)===h)){live.root.enabled=true;return;}
  // Incoming rows have stable object identities until their acknowledged
  // contents change; no geometry churn for duplicate updates.
  shown=visible;
  const positions:number[]=[],normals:number[]=[],colors:number[]=[],indices:number[]=[],src=geometry();
  for(const [r,groundH] of visible){
   const east=wallCellCentre(r.gx),north=wallCellCentre(r.gy),height=groundH+r.layer*WALL_CELL+WALL_CELL/2;
   const shrink=r.hp===3?1:r.hp===2?.96:.92,c=originalSnowWallTint(r.team,r.hp),offset=positions.length/3;
   for(let i=0;i<src.positions.length;i+=3){
    positions.push(east+src.positions[i]!*shrink,height+src.positions[i+1]!*shrink,-north+src.positions[i+2]!*shrink);
    normals.push(src.normals[i]!,src.normals[i+1]!,src.normals[i+2]!);colors.push(c.r,c.g,c.b,1);
   }
   for(const i of src.indices)indices.push(offset+i);
  }
  if(!live){
   const mesh=new Mesh(app.graphicsDevice),material=new StandardMaterial(),root=new Entity('original-snowfight-walls');
   material.useSkybox=false;material.diffuse.set(1,1,1);material.diffuseVertexColor=true;material.vertexColorGamma=false;material.specular.set(0,0,0);material.update();
   root.addComponent('render',{meshInstances:[new MeshInstance(mesh,material,root)],castShadows:false});
   app.root.addChild(root);live={root,mesh,material};
  }
  live.mesh.setPositions(positions);live.mesh.setNormals(normals);live.mesh.setColors(colors);live.mesh.setIndices(indices);live.mesh.update();live.root.enabled=true;
 }
 function dispose(){if(live){live.root.destroy();live.mesh.destroy();live.material.destroy();live=undefined;}shown.clear();}
 return {update,dispose};
}
