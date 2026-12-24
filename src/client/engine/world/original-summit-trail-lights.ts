/** Original D2-R08 lamp posts/cores, generated from the original P3 trail
 * survey and the actual Three fixture geometry. Two merged draws, two
 * original real trail endpoint lights, no new S or traversal authority. */
import {originalPointIntensity} from '../assets/original-authored-point-lights';
import {Color,Entity,LAYERID_WORLD,LIGHTFALLOFF_INVERSESQUARED,Mesh,MeshInstance,StandardMaterial,type Application} from 'playcanvas';
import plan from './original-summit-trail-light-data.json';
import {townNightWeatherAt} from '../../../shared/town-night-weather-cycle';
type Env={epochMs:number;dawnEpoch?:number};
const rgb=(hex:number)=>new Color().fromString('#'+hex.toString(16).padStart(6,'0'));
export function buildOriginalSummitTrailLampMesh(data:typeof plan.meshes[number]){
 const verts=data.positions.length/3,instances=data.matrices.length/16;
 const positions=new Float32Array(verts*instances*3),normals=new Float32Array(positions.length),colors=new Float32Array(positions.length);
 for(let i=0;i<instances;i++){
  const m=data.matrices.slice(i*16,i*16+16);
  // Original transforms are translation and uniform core scaling only.
  if(m[1]||m[2]||m[4]||m[6]||m[8]||m[9]||m[0]!==m[5]||m[0]!==m[10]||m[0]!<=0)throw Error('unexpected original trail lamp transform');
  for(let j=0;j<verts;j++)for(let k=0;k<3;k++){
   const a=j*3+k,b=(i*verts+j)*3+k;
   positions[b]=data.positions[a]!*m[0]!+m[12+k]!+plan.anchor[k]!;
   normals[b]=data.normals[a]!;colors[b]=(data.colors?.[a]??1)*(data.instanceColors?.[i*3+k]??1);
  }
 }
 return {positions,normals,colors};
}
export function createOriginalSummitTrailLights(app:Application){
 const root=new Entity('original-summit-trail-lights');root.enabled=false;app.root.addChild(root);
 const owned:Mesh[]=[],materials:StandardMaterial[]=[],lights:Entity[]=[];let core:StandardMaterial|undefined,lastNight:boolean|undefined,disposed=false;
 try{
 for(const data of plan.meshes){
  const mesh=new Mesh(app.graphicsDevice),m=new StandardMaterial(),g=buildOriginalSummitTrailLampMesh(data);
  const isCore=data.name.endsWith('-cores');
  mesh.setPositions(g.positions);mesh.setNormals(g.normals);mesh.setColors(g.colors,3);mesh.update();owned.push(mesh);materials.push(m);
  m.name=data.name;m.useSkybox=false;m.useMetalness=false;m.specular.set(0,0,0);m.vertexColorGamma=false;
  if(isCore){core=m;m.useLighting=false;m.diffuse.set(0,0,0);m.emissiveVertexColor=true;m.emissive=rgb(0x3a3230);}
  else{m.diffuse.set(1,1,1);m.diffuseVertexColor=true;}
  m.update();const e=new Entity(data.name);e.addComponent('render',{meshInstances:[new MeshInstance(mesh,m,e)],castShadows:false,receiveShadows:false});root.addChild(e);
 }
 for(const l of plan.lights){const e=new Entity(l.name);e.setPosition(l.position[0]!+plan.anchor[0]!,l.position[1]!,l.position[2]!+plan.anchor[2]!);
  e.addComponent('light',{type:'omni',color:rgb(l.color),intensity:originalPointIntensity(l.intensity),range:l.distance,falloffMode:LIGHTFALLOFF_INVERSESQUARED,castShadows:false,layers:[LAYERID_WORLD]});e.enabled=false;root.addChild(e);lights.push(e);
 }
 }catch(e){root.destroy();owned.forEach(m=>m.destroy());materials.forEach(m=>m.destroy());throw e;}
 return {update(env:Env|undefined,active:boolean){if(disposed)return;root.enabled=active;if(!active)return;
  const night=!!env&&env.dawnEpoch!==undefined&&!townNightWeatherAt(env.epochMs,env.dawnEpoch).daylight;
  if(night!==lastNight){lastNight=night;if(core){core.emissive=rgb(night?0xffb45c:0x3a3230);core.update();}for(const e of lights)e.enabled=night;}
 },destroy(){if(disposed)return;disposed=true;root.destroy();owned.forEach(m=>m.destroy());materials.forEach(m=>m.destroy());}};
}
