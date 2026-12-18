import {Color,createBox,Entity,Mesh,MeshInstance,Vec3,Texture,StandardMaterial,PIXELFORMAT_SRGBA8,FILTER_LINEAR,CULLFACE_NONE,type Application,type LightComponent} from 'playcanvas';
import {originalCloudTerrace as pin,originalCloudTerraceBlocks} from '../../../shared/original-cloud-terrace-pin';
import {paintOriginalCloudTerraceBoard} from '../../../shared/paint-original-cloud-terrace-board';
import type {CompiledRegistry} from './domain-loader';
import {originalWingRackPin} from '../../../shared/original-summit-wing-frame';
import {za22CloudRunway} from '../../../shared/original-cloud-runway';
import type {SupportIndex} from '../physics/support';
import {createPinnedHorizonVisual,type PinnedHorizonPool} from './pinned-horizon-visual';
const replaced=new Map([
 ['uw.mountain.main-summit.cloud-terrace-art.01',pin.sha256],
 ['uw.mountain.main-summit.wing-rack.01',originalWingRackPin.sha256],
]);
/** Retire only the two exact B previews whose original space and body are now owned
 * by the independent live mount. Leave handmade/modified chunks fail-closed. */
export function retireOriginalCloudTerracePreview(registry:CompiledRegistry):CompiledRegistry{
 const stamped=(id:string)=>{
  const a=registry.sharedAssets?.[id];return !!a&&a.visual.lods.length===1&&a.visual.lods[0]?.sha256===replaced.get(id)&&
   a.collision.supportRequired&&a.collision.uri==='unresolved://legacy-collision/'+id;
 };
 if(![...replaced.keys()].every(stamped))return registry;
 const chunks=registry.chunks.filter(c=>!(c.chunkId==='main-summit'&&c.domainId==='mountain'&&
  c.instances.length===2&&c.instances.every(i=>i.instanceId===i.assetId+'.i01'&&replaced.has(i.assetId))&&new Set(c.instances.map(i=>i.assetId)).size===2));
 return chunks.length===registry.chunks.length?registry:{...registry,chunks};
}
type Foot={east:number;north:number;height:number};
// The pinned terrace asset captures furniture but not the original 3.6
// procedural runway markings. One draw, no ground or flight authority.
export function originalRunwayMarks(){
 const marks:number[]=[];
 for(let e=za22CloudRunway.start+2;e<za22CloudRunway.end-1;e+=4)marks.push(e);
 return marks;
}
function createOriginalRunwayMarking(app:Application){
 const cube=createBox(app.graphicsDevice,{halfExtents:new Vec3(.8,.018,.08)});
 const points:number[]=[],normals:number[]=[],index:number[]=[];
 cube.getPositions(points);cube.getNormals(normals);cube.getIndices(index);cube.destroy();
 const positions:number[]=[],N:number[]=[],indices:number[]=[];
 for(const east of originalRunwayMarks()){
  const begin=positions.length/3;
  for(let i=0;i<points.length;i+=3)positions.push(points[i]!+east,points[i+1]!+347.018,points[i+2]!-za22CloudRunway.north);
  N.push(...normals);for(const a of index)indices.push(begin+a);
 }
 const mesh=new Mesh(app.graphicsDevice),mat=new StandardMaterial(),node=new Entity('original-cloud-runway-marks');
 mesh.setPositions(positions);mesh.setNormals(N);mesh.setIndices(indices);mesh.update();
 mat.diffuse=new Color().fromString('#b39a69');mat.useMetalness=false;mat.specular.set(0,0,0);mat.update();
 node.addComponent('render',{meshInstances:[new MeshInstance(mesh,mat,node)],castShadows:false,receiveShadows:true});
 app.root.addChild(node);
 return {node,destroy(){node.destroy();mesh.destroy();mat.destroy();}};
}
export function createOriginalCloudTerraceScene(app:Application,pool:PinnedHorizonPool,index:SupportIndex,report:(e:unknown)=>void){
 const id='original-cloud-terrace',root=new Entity(id+':world',app);
 root.setLocalPosition(...pin.position as [number,number,number]);app.root.addChild(root);
 const {uri,sha256,bytes}=pin,visual=createPinnedHorizonVisual(root,pool,{assetId:id,uri,contentHash:sha256,byteLength:bytes,verifiedPins:[{uri,sha256,bytes,kind:'V'}]},report);
 let bound:Entity|undefined,release:(()=>void)|undefined,domain:string|undefined,night:boolean|undefined;
 let board:StandardMaterial|undefined,texture:Texture|undefined,rune:StandardMaterial|undefined;
 let lights:LightComponent[]=[],runway:ReturnType<typeof createOriginalRunwayMarking>|undefined;
 function unbind(){release?.();release=undefined;domain=undefined;bound=undefined;night=undefined;lights=[];rune?.destroy();rune=undefined;}
 function bind(model:Entity){
  const printed=(model.findByName('cloud-terrace-printed-chinese-inscription') as Entity|undefined)?.render?.meshInstances[0];
  if(printed&&!board){
   const canvas=document.createElement('canvas');canvas.width=512;canvas.height=208;
   const ctx=canvas.getContext('2d');if(ctx){
    paintOriginalCloudTerraceBoard(ctx);
    texture=new Texture(app.graphicsDevice,{name:'original-cloud-terrace-board',width:512,height:208,format:PIXELFORMAT_SRGBA8,minFilter:FILTER_LINEAR,magFilter:FILTER_LINEAR,mipmaps:false});
    texture.setSource(canvas);board=new StandardMaterial();board.useLighting=false;board.useSkybox=false;
    board.diffuse.set(0,0,0);board.emissive.set(1,1,1);board.emissiveMap=texture;board.cull=CULLFACE_NONE;board.update();
   }
  }
  if(printed&&board)printed.material=board;
  const runes=(model.findByName('cloud-stone-ring-runes') as Entity|undefined)?.render?.meshInstances[0];
  if(runes?.material instanceof StandardMaterial){rune=runes.material.clone();rune.onUpdateShader=runes.material.onUpdateShader;runes.material=rune;}
  lights=model.findComponents('light');bound=model;
 }
 return {mounted:(currentDomain:string)=>!!bound&&domain===currentDomain&&visual.isReady(),update(foot:Foot|undefined,currentDomain:string,dark:boolean){
  const [e,h,z]=pin.position as [number,number,number];
  if(!foot||Math.abs(foot.height-h)>12||Math.hypot(foot.east-e,foot.north+z)>90){visual.update(false);if(runway)runway.node.enabled=false;unbind();return;}
  visual.update(true);if(!visual.isReady())return;
  const model=root.findByName(id) as Entity|null;if(!model)return;
  if(bound!==model){unbind();bind(model);}
  (runway??=createOriginalRunwayMarking(app)).node.enabled=true;
  if(domain!==currentDomain){
   release?.();domain=currentDomain;
   release=index.registerSurface({id,chunkId:id,domainId:domain,bounds:{west:286,east:316,south:651,north:664,bottomH:346.9,topH:351},sample:()=>null,
    blocksBody:q=>originalCloudTerraceBlocks(q.east,q.north,q.standH,q.radius,q.bodyHeight)});
  }
  if(dark===night)return;night=dark;
  for(const light of lights)light.intensity=dark?1:.18;
  if(rune){rune.opacity=dark?.63:.53;rune.update();}
 },destroy(){visual.dispose();unbind();runway?.destroy();root.destroy();board?.destroy();texture?.destroy();}};
}
