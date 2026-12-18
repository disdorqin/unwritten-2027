import {Color,Entity,FOG_LINEAR,LAYERID_WORLD,type Application} from 'playcanvas';
import {townNightWeatherAt} from '../../../shared/town-night-weather-cycle';
import {townOutdoorWeatherFieldAt} from '../../../../tools/voxel-tavern/town-blockout/town-weather-field-outdoor';
import {townWeatherAreaAt,townWeatherExposureFor} from '../../../../tools/voxel-tavern/town-blockout/town-weather-exposure';
import {ceremonyStateAt} from '../../../../tools/voxel-tavern/town-blockout/town-ceremony';
import type {createTownEnvironmentBridge} from '../network/town-environment-bridge';
import {townGroundVisualFor} from './legacy-town-ground-visual';

type Environment=ReturnType<ReturnType<typeof createTownEnvironmentBridge>['snapshot']>;
type Foot={east:number;north:number;height:number};
const exposed=new Set(['plaza','open-ground','mirror-lake','pine-forest','meteor-rim','meteor-bottom','summit','front-mountain','mountain-pass','clocktower-lookout']);
const color=(n:number)=>new Color((n>>16&255)/255,(n>>8&255)/255,(n&255)/255);
// The 3.6 Three.Color fog/background interpolates after sRGB decoding.
const srgbToLinear=(v:number)=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4;
const linearToSrgb=(v:number)=>v<=.0031308?v*12.92:1.055*v**(1/2.4)-.055;
export function mixTownWhiteout(from:number,blend:number){
 if(blend===0)return from;
 const channel=(shift:number)=>{
  const a=srgbToLinear((from>>shift&255)/255),b=srgbToLinear((0xd8e2e9>>shift&255)/255);
  return Math.round(255*linearToSrgb(a+(b-a)*blend));
 };
 return (channel(16)<<16)|(channel(8)<<8)|channel(0);
}
/** Apply the original continuous sky and regional fog to the one existing
 * camera/scene. Only certified exposed town feet in ordinary hours qualify.
 * Do not add a renderer, another world clock, a gameplay modifier or new light
 * weather authorities; unqualified rooms and non-town domains retain their original look. */
export function sampleTownEnvironment(env:Environment,domain:string,foot:Foot,sourceReady:boolean,roomId?:string){
 if(!env?.weather||env.dawnEpoch===undefined||domain!=='town'||!sourceReady||roomId||
   ![foot.east,foot.north,foot.height,env.epochMs].every(Number.isFinite)||
   ceremonyStateAt(env.epochMs,480).phase!=='ordinary')return;
 const area=townWeatherAreaAt(foot.east,foot.north);
 if(!exposed.has(area))return;
 const sky=townNightWeatherAt(env.epochMs,env.dawnEpoch);
 // Same fixed original town extent and surveyed west boundary used by
 // sampleSouthRegionalWeather; town-only, no unreviewed mountain union.
 const edgeDistance=Math.max(0,Math.min(foot.east+240,640-foot.east,foot.north,800-foot.north));
 const weather=townOutdoorWeatherFieldAt(env.weather,{east:foot.east,north:foot.north,elevation:foot.height,edgeDistance},{exposure:townWeatherExposureFor(area),nightFogFar:Infinity});
 const blend=weather.skyColor ? .35+.5*weather.severity : 0;
 const fogFar=Math.max(.1,weather.fogFar*sky.fogFarScale);
 return {weather:env.weather.weather,phase:sky.phaseName,skyColor:mixTownWhiteout(sky.skyColor,blend),
  fogColor:mixTownWhiteout(sky.fogColor,blend),
  snowCover:weather.targetCover,snowPilingRate:weather.pilingRate,daylight:sky.daylight,
  fogNear:Math.min(fogFar-.05,Math.max(0,weather.fogNear*sky.fogNearScale)),fogFar,
  ambientColor:sky.ambientColor,ambientIntensity:sky.ambientIntensity*sky.exposure,
  sunColor:sky.sunColor,sunDirection:sky.sunDirection,sunIntensity:sky.sunIntensity*sky.exposure,
  region:weather.region,windEast:weather.windEast,windNorth:weather.windNorth,windStrength:weather.windStrength,
  nightWindow:env.night?.phase,warning:env.warning?.weather};
}
/** Translate the original light rig to PC's single ambient + directional
 * path. PC's ambient is a color, not a Three ambient intensity: encode
 * the calibrated gain once rather than multiplying two sRGB palettes.
 * No per-material edits, bloom, per-prop lights or shadow passes. */
export function outdoorLightLevels(sample:{ambientColor:number;ambientIntensity:number;sunColor:number;sunIntensity:number}){
 const tint=color(sample.ambientColor),key=color(sample.sunColor);
 const gain=Math.sqrt(Math.max(.0,sample.ambientIntensity)/1.38)*.96;
 return {ambient:new Color(Math.min(1,tint.r*gain),Math.min(1,tint.g*gain),Math.min(1,tint.b*gain)),
  key,intensity:Math.max(0,sample.sunIntensity*.72)};
}
// Original viewer.ts used the same scene for west, mountain and the mine,
// separate synchronized skies for summit/sky, and a fixed rig for Weiyang.
// Share only the lights: town fog/snow must not follow a domain transfer.
const synchronized=new Set(['west','mountain','underground/mine','summit','sky']);
export function domainLightRig(domain:string,epochMs:number,dawnEpoch:number|undefined){
 if(domain==='weiyang-hub')return {ambientColor:0xa6b6ce,ambientIntensity:1.6,
  sunColor:0xffe6c2,sunIntensity:2.2,sunDirection:[12,24,8] as const};
 if(!synchronized.has(domain)||dawnEpoch===undefined||!Number.isFinite(dawnEpoch)||!Number.isFinite(epochMs)||
    ceremonyStateAt(epochMs,480).phase!=='ordinary')return;
 const s=townNightWeatherAt(epochMs,dawnEpoch);
 return {...s,ambientIntensity:s.ambientIntensity*s.exposure,sunIntensity:s.sunIntensity*s.exposure};
}
export function createTownEnvironmentHost(app:Application,camera:Entity){
 const sun=new Entity('original-town-directional-key');
 sun.enabled=false;
 sun.addComponent('light',{type:'directional',color:new Color(1,.9,.8),intensity:1,castShadows:false,layers:[LAYERID_WORLD]});
 app.root.addChild(sun);
 const component=camera.camera!;
 const original={clear:component.clearColor.clone(),ambient:app.scene.ambientLight.clone(),
  fogType:app.scene.fog.type,fogColor:app.scene.fog.color.clone(),fogStart:app.scene.fog.start,fogEnd:app.scene.fog.end};
 let last:ReturnType<typeof sampleTownEnvironment>;
 let applied=false;
 function reset(){
  if(applied){
   component.clearColor=original.clear.clone();app.scene.ambientLight=original.ambient.clone();
   app.scene.fog.type=original.fogType;app.scene.fog.color.copy(original.fogColor);
   app.scene.fog.start=original.fogStart;app.scene.fog.end=original.fogEnd;
  }
  sun.enabled=false;applied=false;last=undefined;
  townGroundVisualFor(app)?.setSnowWeather(undefined,false);
 }
 function apply(env:Environment,domain:string,foot:Foot,ready:boolean,roomId?:string){
  const next=sampleTownEnvironment(env,domain,foot,ready,roomId);
  const rig=next??(ready&&[foot.east,foot.north,foot.height].every(Number.isFinite)
    ?domainLightRig(domain,env?.epochMs??NaN,env?.dawnEpoch):undefined);
  if(!rig){reset();return;}
  if(next){
    component.clearColor=color(next.skyColor);
    app.scene.fog.type=FOG_LINEAR;app.scene.fog.color.copy(color(next.fogColor));
    app.scene.fog.start=next.fogNear;app.scene.fog.end=next.fogFar;
    townGroundVisualFor(app)?.setSnowWeather({targetCover:next.snowCover,pilingRate:next.snowPilingRate},!next.daylight);
  }else if(last)reset();
  const light=outdoorLightLevels(rig);app.scene.ambientLight=light.ambient;
  sun.light!.color=light.key;sun.light!.intensity=light.intensity;
  const [x,y,z]=rig.sunDirection;sun.setPosition(x*300,y*300,z*300);sun.lookAt(0,0,0);
  // PlayCanvas directional light emits along local -Y (not camera -Z).
  sun.rotateLocal(90,0,0);sun.enabled=true;
  applied=true;last=next;
 }
 return {apply,reset,destroy(){reset();sun.destroy();},current:()=>last};
}
