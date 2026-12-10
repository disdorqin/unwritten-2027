/** Restore the original Three shader effect lost by GLTFExporter. The pinned
 * source retains the cone geometry, UV and pivot, but has no glTF material.
 * One shared native alpha-gradient texture and one additive unlit material;
 * no point lights, shadows, duplicated meshes or gameplay authority. */
import {StandardMaterial,Texture,PIXELFORMAT_RGBA8,ADDRESS_CLAMP_TO_EDGE,FILTER_LINEAR,BLEND_ADDITIVEALPHA,CULLFACE_NONE,type Application,type Entity} from 'playcanvas';
import {townNightWeatherAt} from '../../../shared/town-night-weather-cycle';
export function lighthouseGradient(){
 const data=new Uint8Array(64*4);for(let i=0;i<64;i++){
  const y=i/63,t=Math.max(0,Math.min(1,(y-.01)/.99)),a=1-t*t*(3-2*t);
  data.set([255,255,255,Math.round(a*255)],i*4);
 }return data;
}
export function createOriginalLighthouseBeacon(app:Application){
 let pivot:Entity|undefined,material:StandardMaterial|undefined,texture:Texture|undefined;
 let source:Entity|undefined;
 function clear(){if(pivot)pivot.enabled=false;pivot=undefined;source=undefined;}
 function attach(root:Entity|undefined){
  if(source===root)return;
  clear();if(!root)return;
  const p=root.findByName('lighthouse-beacon') as Entity|undefined;
  if(!p)return;
  const meshes=p.findComponents('render').flatMap(c=>c.meshInstances??[]);
  if(meshes.length!==1)throw Error('original lighthouse beacon geometry mismatch');
  if(!material){
   texture=new Texture(app.graphicsDevice,{name:'original lighthouse longitudinal opacity',width:1,height:64,format:PIXELFORMAT_RGBA8,mipmaps:false,minFilter:FILTER_LINEAR,magFilter:FILTER_LINEAR,addressU:ADDRESS_CLAMP_TO_EDGE,addressV:ADDRESS_CLAMP_TO_EDGE});
   const pixels=texture.lock() as Uint8Array;pixels.set(lighthouseGradient());texture.unlock();
   material=new StandardMaterial();material.name='original lighthouse additive beam';material.useLighting=false;material.useSkybox=false;
   material.diffuse.set(0,0,0);material.emissive.set(154/255,200/255,1);material.emissiveIntensity=1;
   material.opacity=.12;material.opacityMap=texture;material.opacityMapChannel='a';
   material.blendType=BLEND_ADDITIVEALPHA;material.depthWrite=false;material.cull=CULLFACE_NONE;material.update();
  }
  const m=meshes[0];m.material=material;m.castShadow=false;m.receiveShadow=false;
  p.enabled=false;source=root;pivot=p;
 }
 function update(env:{epochMs:number;dawnEpoch?:number}|undefined,domain:string){
  if(!pivot)return;
  const active=!!env&&env.dawnEpoch!==undefined&&['town','west','mountain','summit'].includes(domain)&&!townNightWeatherAt(env.epochMs,env.dawnEpoch).daylight;
  if(pivot.enabled!==active)pivot.enabled=active;
  if(active&&env){pivot.setLocalEulerAngles(0,(-Math.PI*.43+.28*((env.epochMs-(env.dawnEpoch??0))/1000)% (Math.PI*2))*180/Math.PI,0);}
 }
 return {attach,update,destroy(){clear();material?.destroy();texture?.destroy();},get mounted(){return !!pivot;}};
}
