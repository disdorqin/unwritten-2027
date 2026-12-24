/** Sky City weather extends the existing authoritative town calendar, not a
 * new schedule. Only certified open-air sky feet can receive this overlay.
 * Nothing in this module changes a collision, permission or transfer. */
import {townOutdoorWindWalkingScale,type TownOutdoorWeatherState} from '../../../shared/town-outdoor-weather';
import {townNightWeatherAt,mixTownSkyColor} from '../../../shared/town-night-weather-cycle';
import {townOutdoorWeatherFieldAt} from '../../../../tools/voxel-tavern/town-blockout/town-weather-field-outdoor';
import {insideSkyCityDistrictFootprint} from '../../../../tools/voxel-tavern/town-blockout/sky-city-district';
type Foot={east:number;north:number;height:number};
type Environment={weather?:TownOutdoorWeatherState;epochMs:number;dawnEpoch?:number}|undefined;
// Original core bounds (originalSkyChunk) and authored roofs: dorm
// west/east −37/−19, Z 6..20; observatory hall (16,−6), 10×8;
// tower observatory center (0,−35), radius 9.25. Treat these footprints
// conservatively as sheltered rather than projecting snow through roofs.
export function originalSkyCoreOpenAir(foot:Foot){
 const {east:e,north:n,height:h}=foot,z=-n;
 return [e,n,h].every(Number.isFinite)&&Math.abs(e)<=70&&Math.abs(n)<=70&&h>=750&&h<=790&&
  !(e>=-37.5&&e<=-18.5&&z>=5.5&&z<=20.5)&&
  !(Math.abs(e-16)<=5.5&&Math.abs(z+6)<=4.5)&&
  Math.hypot(e,z+35)>9.75&&!insideSkyCityDistrictFootprint(e,z);
}
export function sampleSkyColdWeather(env:Environment,domain:string,foot:Foot,ready:boolean,roomId:string|undefined,openAir:()=>boolean){
 const w=env?.weather;
 if(domain!=='sky'||!ready||roomId||!w||env?.dawnEpoch===undefined||
  ![foot.east,foot.north,foot.height,env.epochMs,env.dawnEpoch].every(Number.isFinite)||
  env.epochMs<w.startedAt||env.epochMs>=w.nextChangeAt||!originalSkyCoreOpenAir(foot)||!openAir())return;
 const sky=townNightWeatherAt(env.epochMs,env.dawnEpoch);
 // Sky's independent wire frame; don't feed its coordinates into the town
 // rectangle/crater edge field. Altitude retains the original alpine scale.
 const weather=townOutdoorWeatherFieldAt(w,{east:foot.east,north:foot.north,elevation:foot.height,edgeDistance:90},
  {exposure:1,nightFogFar:Infinity});
 const tint=weather.skyColor?.length? .35+.5*weather.severity:0;
 const fogFar=Math.max(.1,weather.fogFar*sky.fogFarScale);
 return {weather:w,skyColor:mixTownSkyColor(sky.skyColor,0xd8e2e9,tint),
  fogColor:mixTownSkyColor(sky.fogColor,0xd8e2e9,tint),
  fogNear:Math.min(fogFar-.05,Math.max(0,weather.fogNear*sky.fogNearScale)),fogFar,
  frost:w.weather==='whiteout'?.82:w.weather==='wind'?.40:.17,
  fallingSnow:{intensity:weather.intensity,visibilityMeters:weather.visibilityMeters,windEast:weather.windEast,
  windNorth:weather.windNorth,windStrength:weather.windStrength,exposure:1}};
}
/** Snow itself slows walking 8%; reuse the original directional wind rule.
 * Cap tailwind at the base walk speed; the existing server maxima stay valid. */
export function skyColdWalkScale(w:TownOutdoorWeatherState,yaw:number,forward:number,right:number){
 if(![yaw,forward,right].every(Number.isFinite))return 1;
 const east=Math.sin(yaw)*forward+Math.cos(yaw)*right,north=Math.cos(yaw)*forward-Math.sin(yaw)*right;
 return Math.max(.55, .92*Math.min(1,townOutdoorWindWalkingScale(w,east,north)));
}
