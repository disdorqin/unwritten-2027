/** Exact 3.6 station approach signs; visual only, no floor, collision,
 * station unlock or train authority. The Node export omitted the distant
 * signs' canvas; preserve the original text, panel orientation and posts. */
import {Color,createBox,Entity,Mesh,MeshInstance,StandardMaterial,Texture,PIXELFORMAT_SRGBA8,FILTER_LINEAR,FILTER_LINEAR_MIPMAP_LINEAR,ADDRESS_CLAMP_TO_EDGE,Vec3,type Application} from 'playcanvas';
import {originalRailWayfindingDimensions as dims,originalRailWayfindingSites as sites,paintRailWayfindingAtlas} from '../../../../tools/voxel-tavern/town-blockout/town-rail-wayfinding';
export {sites as originalRailWayfindingSites};
type Ground=(e:number,n:number,reference:number)=>number|undefined;
type SiteGround={i:number;height:number};
export function visibleRailWayfindingSites(near:{east:number;north:number},ground:Ground):SiteGround[]{
 const result:SiteGround[]=[];
 for(const s of sites){
  if(Math.hypot(s.east-near.east,s.north-near.north)>150)continue;
  const h=ground(s.east,s.north,s.roadHeight);
  if(h!==undefined&&Number.isFinite(h))result.push({i:s.i,height:h});
 }
 return result;
}
export function originalRailFaceGeometry(active:readonly SiteGround[]){
 const positions:number[]=[],normals:number[]=[],uvs:number[]=[],indices:number[]=[];
 for(const {i,height} of active){
  const s=sites[i]!;const y=height+1.78,z=-s.north;
  // PlayCanvas Canvas uploads are top-origin (flipY=false). The original Three
  // CanvasTexture flipped on upload, so its inverted V cannot be copied here.
  const vTop=(i*dims.tileHeight+2)/dims.atlasHeight,vBottom=(i*dims.tileHeight+dims.tileHeight-2)/dims.atlasHeight;
  for(const [side,top] of [[-1,-1],[1,-1],[1,1],[-1,-1],[1,1],[-1,1]] as const){
   indices.push(positions.length/3);
   positions.push(s.east+s.faceX*.088+s.faceZ*side*dims.boardWidth/2,y+top*dims.boardHeight/2,z+s.faceZ*.088-s.faceX*side*dims.boardWidth/2);
   normals.push(s.faceX,0,s.faceZ);uvs.push(side<0?2/dims.sheetWidth:1-2/dims.sheetWidth,top<0?vBottom:vTop);
  }
 }
 return {positions,normals,uvs,indices};
}
export function createOriginalRailWayfinding(app:Application){
 let live:{root:Entity;posts:Mesh;faces:Mesh;postMat:StandardMaterial;faceMat:StandardMaterial;atlas:Texture}|undefined;
 let signature='';let box:{positions:number[];normals:number[];indices:number[]}|undefined;
 const clear=()=>{if(live){live.root.destroy();live.posts.destroy();live.faces.destroy();live.postMat.destroy();live.faceMat.destroy();live.atlas.destroy();live=undefined;}signature='';};
 function update(near:{east:number;north:number},active:boolean,ground:Ground){
  if(!active){if(live)live.root.enabled=false;return;}
  const visible=visibleRailWayfindingSites(near,ground),key=visible.map(x=>x.i+':'+x.height.toFixed(4)).join('|');
  if(!visible.length){if(live)live.root.enabled=false;signature='';return;}
  if(live&&key===signature){live.root.enabled=true;return;}
  if(!box){const mesh=createBox(app.graphicsDevice,{halfExtents:new Vec3(.5,.5,.5)});const positions:number[]=[],normals:number[]=[],indices:number[]=[];mesh.getPositions(positions);mesh.getNormals(normals);mesh.getIndices(indices);mesh.destroy();box={positions,normals,indices};}
  const positions:number[]=[],normals:number[]=[],colors:number[]=[],indices:number[]=[];
  for(const {i,height} of visible){
   const s=sites[i]!,sin=s.faceX,cos=s.faceZ;
   for(const [y,w,h,d,tint] of [[height+.89,.16,1.78,.17,'#6c5053'],[height+1.78,dims.boardWidth+.08,dims.boardHeight+.08,.16,'#a9815b']] as const){
    const c=new Color().fromString(tint).linear(),base=positions.length/3;
    for(let j=0;j<box.positions.length;j+=3){
     const x=box.positions[j]!*w,z=box.positions[j+2]!*d,nx=box.normals[j]!,nz=box.normals[j+2]!;
     positions.push(s.east+cos*x+sin*z,y+box.positions[j+1]!*h,-s.north-sin*x+cos*z);
     normals.push(cos*nx+sin*nz,box.normals[j+1]!, -sin*nx+cos*nz);colors.push(c.r,c.g,c.b,1);
    }
    for(const k of box.indices)indices.push(base+k);
   }
  }
  const f=originalRailFaceGeometry(visible);
  const upload=(posts:Mesh,faces:Mesh)=>{
   posts.setPositions(positions);posts.setNormals(normals);posts.setColors(colors);posts.setIndices(indices);posts.update();
   faces.setPositions(f.positions);faces.setNormals(f.normals);faces.setUvs(0,f.uvs);faces.setIndices(f.indices);faces.update();
  };
  if(!live){
   const canvas=document.createElement('canvas');if(!paintRailWayfindingAtlas(canvas))return;
   const atlas=new Texture(app.graphicsDevice,{name:'original-rail-wayfinding-atlas',width:canvas.width,height:canvas.height,format:PIXELFORMAT_SRGBA8,mipmaps:true,minFilter:FILTER_LINEAR_MIPMAP_LINEAR,magFilter:FILTER_LINEAR,addressU:ADDRESS_CLAMP_TO_EDGE,addressV:ADDRESS_CLAMP_TO_EDGE});atlas.setSource(canvas);
   const root=new Entity('original-rail-wayfinding'),posts=new Mesh(app.graphicsDevice),faces=new Mesh(app.graphicsDevice),postMat=new StandardMaterial(),faceMat=new StandardMaterial();
   postMat.useSkybox=false;postMat.diffuse.set(1,1,1);postMat.diffuseVertexColor=true;postMat.vertexColorGamma=false;postMat.specular.set(0,0,0);postMat.update();
   faceMat.useSkybox=false;faceMat.useLighting=false;faceMat.diffuse.set(0,0,0);faceMat.emissive.set(1,1,1);faceMat.emissiveMap=atlas;faceMat.update();
   // Set the actual vertex format before creating the MeshInstances, so the
   // RGB and UV shader variants are established on the first visible frame.
   upload(posts,faces);
   root.addComponent('render',{meshInstances:[new MeshInstance(posts,postMat,root),new MeshInstance(faces,faceMat,root)],castShadows:false});app.root.addChild(root);live={root,posts,faces,postMat,faceMat,atlas};
  }else upload(live.posts,live.faces);
  signature=key;live.root.enabled=true;
 }
 return {update,dispose:clear};
}
