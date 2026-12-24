import {Color,Entity,FOG_LINEAR,LAYERID_WORLD,type Application} from 'playcanvas';
import {townNightWeatherAt,mixTownSkyColor} from '../../../shared/town-night-weather-cycle';
import {townOutdoorWeatherFieldAt} from '../../../../tools/voxel-tavern/town-blockout/town-weather-field-outdoor';
import {townWeatherMapWidth,townWeatherMapDepth} from '../../../shared/town-weather-field';
import {townWeatherAreaAt,townWeatherExposureFor} from '../../../../tools/voxel-tavern/town-blockout/town-weather-exposure';
import {ceremonyStateAt,dimLevelAt} from '../../../../tools/voxel-tavern/town-blockout/town-ceremony';
import type {createTownEnvironmentBridge} from '../network/town-environment-bridge';
import type {sampleSkyColdWeather} from './sky-cold-weather';
import {townGroundVisualFor} from './legacy-town-ground-visual';

type Environment=ReturnType<ReturnType<typeof createTownEnvironmentBridge>['snapshot']>;
type Foot={east:number;north:number;height:number};
const exposed=new Set(['plaza','open-ground','mirror-lake','pine-forest','meteor-rim','meteor-bottom','summit','front-mountain','mountain-pass','clocktower-lookout']);
const color=(n:number)=>new Color((n>>16&255)/255,(n>>8&255)/255,(n&255)/255);
function exposedTownWeatherSource(env:Environment,domain:string,foot:Foot,sourceReady:boolean,roomId?:string){
 if(!env?.weather||env.dawnEpoch===undefined||domain!=='town'||!sourceReady||roomId||
  ![foot.east,foot.north,foot.height,env.epochMs,env.dawnEpoch].every(Number.isFinite)||
  env.epochMs<env.weather.startedAt||env.epochMs>=env.weather.nextChangeAt)return;
 const area=townWeatherAreaAt(foot.east,foot.north);
 if(exposed.has(area))return {area,weather:env.weather,epoch:env.epochMs,dawn:env.dawnEpoch};
}
/** The original viewer keeps its sky rig but suspends ordinary regional weather
 * while the ceremony owns snow and presentation. Both use the Presence clock. */
export function sampleTownEnvironment(env:Environment,domain:string,foot:Foot,sourceReady:boolean,roomId?:string){
 const source=exposedTownWeatherSource(env,domain,foot,sourceReady,roomId);
 if(!source||ceremonyStateAt(source.epoch,480).phase!=='ordinary')return;
 const {area,epoch,dawn}=source;
 const sky=townNightWeatherAt(epoch,dawn);
 // Same fixed original town extent and surveyed west boundary used by
 // sampleSouthRegionalWeather; town-only, no unreviewed mountain union.
 const edgeDistance=Math.max(0,Math.min(foot.east+240,640-foot.east,foot.north,800-foot.north));
 const weather=townOutdoorWeatherFieldAt(source.weather,{east:foot.east,north:foot.north,elevation:foot.height,edgeDistance},{exposure:townWeatherExposureFor(area),nightFogFar:Infinity});
 const blend=weather.skyColor ? .35+.5*weather.severity : 0;
 const fogFar=Math.max(.1,weather.fogFar*sky.fogFarScale);
 return {weather:source.weather.weather,phase:sky.phaseName,skyColor:mixTownSkyColor(sky.skyColor,0xd8e2e9,blend),
  fogColor:mixTownSkyColor(sky.fogColor,0xd8e2e9,blend),
  snowCover:weather.targetCover,snowPilingRate:weather.pilingRate,daylight:sky.daylight,
  fallingSnow:{intensity:weather.intensity,visibilityMeters:weather.visibilityMeters,windEast:weather.windEast,
   windNorth:weather.windNorth,windStrength:weather.windStrength,exposure:townWeatherExposureFor(area)},
  fogNear:Math.min(fogFar-.05,Math.max(0,weather.fogNear*sky.fogNearScale)),fogFar,
  ambientColor:sky.ambientColor,ambientIntensity:sky.ambientIntensity*sky.exposure,
  sunColor:sky.sunColor,sunDirection:sky.sunDirection,sunIntensity:sky.sunIntensity*sky.exposure,
  region:weather.region,windEast:weather.windEast,windNorth:weather.windNorth,windStrength:weather.windStrength,
  nightWindow:env?.night?.phase,warning:env?.warning?.weather};
}
/** The original rear summit uses the same regional field with its own
 * measured physical extent, not the town rectangle or the sky city volume. */
export function sampleSummitAtmosphere(env:Environment,foot:Foot){
 if(!env?.weather||env.dawnEpoch===undefined||
   ![foot.east,foot.north,foot.height,env.epochMs,env.dawnEpoch].every(Number.isFinite)||
   env.epochMs<env.weather.startedAt||env.epochMs>=env.weather.nextChangeAt||
   ceremonyStateAt(env.epochMs,480).phase!=='ordinary')return;
 const sky=townNightWeatherAt(env.epochMs,env.dawnEpoch);
 // Physical C-01 summit footprint: (300,676) + original
 // [-1100,1100] × [-10,1790]. The old town slab overlaps the entrance.
 // Keep this read-only projection out of the legacy scene-builder graph.
 const {east,north,height:elevation}=foot;
 const town=Math.min(east+240,townWeatherMapWidth-east,north,townWeatherMapDepth-north);
 const summit=Math.min(east+800,1400-east,north-666,2466-north);
 const weather=townOutdoorWeatherFieldAt(env.weather,{east,north,elevation,edgeDistance:Math.max(0,town,summit)},
  {exposure:townWeatherExposureFor('open-ground'),nightFogFar:Infinity});
 const tint=weather.skyColor?.length ? .35+.5*weather.severity : 0;
 const fogFar=Math.max(.1,weather.fogFar*sky.fogFarScale);
 return {skyColor:mixTownSkyColor(sky.skyColor,0xd8e2e9,tint),fogColor:mixTownSkyColor(sky.fogColor,0xd8e2e9,tint),
  fogNear:Math.min(fogFar-.05,Math.max(0,weather.fogNear*sky.fogNearScale)),fogFar};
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
/** Match the original sky's exposure × ceremony dim, before the existing
 * PlayCanvas light calibration. Never dim a second time in the ceremony UI. */
function clockedLightRig(epochMs:number,dawnEpoch:number){
 const sky=townNightWeatherAt(epochMs,dawnEpoch),gain=sky.exposure*dimLevelAt(epochMs,480);
 return {...sky,ambientIntensity:sky.ambientIntensity*gain,sunIntensity:sky.sunIntensity*gain};
}
// Original viewer.ts used the same scene for west, mountain and the mine,
// separate synchronized skies for summit/sky, and a fixed rig for Weiyang.
// Town rooms/non-exposed plots also remain in the original global light rig;
// only regional snow/exposure is gated by the weather-area/room check.
// Share the lights in every listed world; only main-scene outdoor domains
// also inherit its sky and regional fog (never its snow controller).
const synchronized=new Set(['town','west','mountain','underground/mine','summit','sky']);
export function domainLightRig(domain:string,epochMs:number,dawnEpoch:number|undefined){
 if(domain==='weiyang-hub')return {ambientColor:0xa6b6ce,ambientIntensity:1.6,
  sunColor:0xffe6c2,sunIntensity:2.2,sunDirection:[12,24,8] as const};
 if(!synchronized.has(domain)||dawnEpoch===undefined||!Number.isFinite(dawnEpoch)||!Number.isFinite(epochMs))return;
 return clockedLightRig(epochMs,dawnEpoch);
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
 let atmosphere:'outdoor-town'|'ceremony-town'|'town-baseline'|'sky-city'|'summit'|'main-world-outdoor'|undefined;
 function reset(){
  if(applied){
   component.clearColor=original.clear.clone();app.scene.ambientLight=original.ambient.clone();
   app.scene.fog.type=original.fogType;app.scene.fog.color.copy(original.fogColor);
   app.scene.fog.start=original.fogStart;app.scene.fog.end=original.fogEnd;
  }
  sun.enabled=false;applied=false;atmosphere=undefined;last=undefined;
  townGroundVisualFor(app)?.setSnowWeather(undefined,false);
 }
 function apply(env:Environment,domain:string,foot:Foot,ready:boolean,roomId?:string,skyCold?:ReturnType<typeof sampleSkyColdWeather>){
  const next=sampleTownEnvironment(env,domain,foot,ready,roomId);
  const source=next?undefined:exposedTownWeatherSource(env,domain,foot,ready,roomId);
  const ceremonySky=source?clockedLightRig(source.epoch,source.dawn):undefined;
  const rig=next??ceremonySky??(ready&&[foot.east,foot.north,foot.height].every(Number.isFinite)
    ?domainLightRig(domain,env?.epochMs??NaN,env?.dawnEpoch):undefined);
  if(!rig){reset();return;}
  const skyline=domain==='sky'?'sky-city':roomId?undefined:domain==='summit'?'summit':(domain==='mountain'||domain==='west')?'main-world-outdoor':undefined;
  const skyBackdrop=skyline&&'fogNearScale' in rig?rig:undefined;
  const townBaseline=domain==='town'&&!next&&!ceremonySky&&'skyColor' in rig?rig:undefined;
  const mode=next?'outdoor-town':ceremonySky?'ceremony-town':townBaseline?'town-baseline':skyBackdrop?skyline:undefined;
  if(applied&&mode!==atmosphere)reset();
  if(next){
    component.clearColor=color(next.skyColor);
    app.scene.fog.type=FOG_LINEAR;app.scene.fog.color.copy(color(next.fogColor));
    app.scene.fog.start=next.fogNear;app.scene.fog.end=next.fogFar;
    townGroundVisualFor(app)?.setSnowWeather({targetCover:next.snowCover,pilingRate:next.snowPilingRate},!next.daylight);
  }else if(ceremonySky)component.clearColor=color(ceremonySky.skyColor);
  else if(townBaseline){
    component.clearColor=color(townBaseline.skyColor);
    app.scene.fog.color.copy(color(townBaseline.fogColor));
  }
  else if(skyBackdrop){
    // The crater and front ridge share the original main scene, unlike the
    // separate summit and sky city volumes. Copy only its sky and fog.
    const regional=skyline==='sky-city'?skyCold:skyline==='summit'?sampleSummitAtmosphere(env,foot):
      skyline==='main-world-outdoor'?sampleTownEnvironment(env,'town',foot,ready):undefined;
    component.clearColor=color(regional?.skyColor??skyBackdrop.skyColor);
    app.scene.fog.type=FOG_LINEAR;app.scene.fog.color.copy(color(regional?.fogColor??skyBackdrop.fogColor));
    app.scene.fog.start=regional?.fogNear??(skyline==='summit'?170*skyBackdrop.fogNearScale:360);
    app.scene.fog.end=regional?.fogFar??(skyline==='summit'?1400*skyBackdrop.fogFarScale:1300);
  }
  const light=outdoorLightLevels(rig);app.scene.ambientLight=light.ambient;
  sun.light!.color=light.key;sun.light!.intensity=light.intensity;
  const [x,y,z]=rig.sunDirection;sun.setPosition(x*300,y*300,z*300);sun.lookAt(0,0,0);
  // PlayCanvas directional light emits along local -Y (not camera -Z).
  sun.rotateLocal(90,0,0);sun.enabled=true;
  applied=true;atmosphere=mode;last=next;
 }
 return {apply,reset,destroy(){reset();sun.destroy();},current:()=>last};
}
