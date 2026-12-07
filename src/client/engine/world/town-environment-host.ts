import {Color,FOG_LINEAR,type Application,type Entity} from 'playcanvas';
import {townNightWeatherAt,mixTownSkyColor} from '../../../shared/town-night-weather-cycle';
import {townOutdoorWeatherFieldAt} from '../../../../tools/voxel-tavern/town-blockout/town-weather-field-outdoor';
import {townWeatherAreaAt,townWeatherExposureFor} from '../../../../tools/voxel-tavern/town-blockout/town-weather-exposure';
import {ceremonyStateAt} from '../../../../tools/voxel-tavern/town-blockout/town-ceremony';
import type {createTownEnvironmentBridge} from '../network/town-environment-bridge';

type Environment=ReturnType<ReturnType<typeof createTownEnvironmentBridge>['snapshot']>;
type Foot={east:number;north:number;height:number};
const exposed=new Set(['plaza','open-ground','mirror-lake','pine-forest','meteor-rim','meteor-bottom','summit','front-mountain','mountain-pass','clocktower-lookout']);
const color=(n:number)=>new Color((n>>16&255)/255,(n>>8&255)/255,(n&255)/255);
/** Apply the original continuous sky and regional fog to the one existing
 * camera/scene. Only certified exposed town feet in ordinary hours qualify.
 * Do not add a renderer, another world clock, a gameplay modifier or new light
 * entities; unqualified rooms and non-town domains retain their original look. */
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
 return {weather:env.weather.weather,phase:sky.phaseName,skyColor:mixTownSkyColor(sky.skyColor,0xd8e2e9,blend),
  fogColor:mixTownSkyColor(sky.fogColor,0xd8e2e9,blend),
  fogNear:Math.min(fogFar-.05,Math.max(0,weather.fogNear*sky.fogNearScale)),fogFar,
  ambientColor:sky.ambientColor,ambientIntensity:sky.ambientIntensity*sky.exposure,
  region:weather.region,windEast:weather.windEast,windNorth:weather.windNorth,windStrength:weather.windStrength,
  nightWindow:env.night?.phase,warning:env.warning?.weather};
}
export function createTownEnvironmentHost(app:Application,camera:Entity){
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
  applied=false;last=undefined;
 }
 function apply(env:Environment,domain:string,foot:Foot,ready:boolean,roomId?:string){
  const next=sampleTownEnvironment(env,domain,foot,ready,roomId);
  if(!next){reset();return;}
  component.clearColor=color(next.skyColor);
  app.scene.fog.type=FOG_LINEAR;app.scene.fog.color.copy(color(next.fogColor));
  app.scene.fog.start=next.fogNear;app.scene.fog.end=next.fogFar;
  // Preserve PC's calibrated baseline; only modulate its ambient by the
  // original sky palette and intensity, not the old Three light exposure.
  const tint=color(next.ambientColor),scale=next.ambientIntensity/1.38;
  app.scene.ambientLight=new Color(original.ambient.r*tint.r*scale,original.ambient.g*tint.g*scale,original.ambient.b*tint.b*scale);
  applied=true;last=next;
 }
 return {apply,reset,current:()=>last};
}
