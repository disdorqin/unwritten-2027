import {createTownPresenceClock} from '../../../../tools/voxel-tavern/town-blockout/town-presence-clock';
import {createTownPresenceWeather} from '../../../../tools/voxel-tavern/town-blockout/town-presence-weather';
import {createTownPresenceNight} from '../../../../tools/voxel-tavern/town-blockout/town-presence-night';

/** Consume the original public calendar and weather owners. No client weather
 * schedule, permission, story state or persistence. One clock request at a
 * time, tied to this connection. Stale phases never authorize anything. */
export function createTownEnvironmentBridge(now:()=>number,send:(message:string)=>boolean){
 const clock=createTownPresenceClock(Date.now,now),weather=createTownPresenceWeather(clock.now),night=createTownPresenceNight(clock.now);
 let joined=false,nextClock=Infinity,pending:number|undefined;
 let warning:ReturnType<typeof import('../../../../src/shared/town-outdoor-weather').readTownOutdoorWeatherCue>;
 weather.onWarning(cue=>{warning=cue});
 function disconnect(){joined=false;nextClock=Infinity;pending=undefined;warning=undefined;weather.disconnect();night.disconnect();}
 function join(message:Record<string,unknown>){
  disconnect();
  const epoch=message.epochMs;
  if(typeof epoch!=='number'||!Number.isSafeInteger(epoch)||epoch<=0)return;
  clock.accept(epoch);night.join(epoch,message.townNightWindow);weather.join(message.townOutdoorWeather,message.townOutdoorWeatherDawnEpoch);
  joined=true;if(weather.state()||night.state())nextClock=now();
 }
 function receive(message:Record<string,unknown>){
  if(!joined)return;
  if(message.type==='clock'){
   if(pending!==undefined&&message.sentAt===pending&&typeof message.epochMs==='number'){
    clock.accept(message.epochMs,pending);pending=undefined;
   }
  }else if(message.type==='event'&&message.kind==='town-night-window')night.acceptWindow(message.state);
  else if(message.type==='event'&&message.kind==='town-night-beacon')night.acceptBeacon(message);
  else weather.accept(message);
 }
 function update(){
  if(!joined)return;
  const t=now();
  if(pending!==undefined&&t-pending>2000)pending=undefined;
  if(pending===undefined&&t>=nextClock){
   // Reuse original 60s weather clock sampling, no high-rate extra traffic.
   if(send(JSON.stringify({type:'clock',sentAt:t}))){pending=t;nextClock=t+60000;}
   else nextClock=t+1000;
  }
  night.tick();
 }
 function snapshot(){
  if(!joined)return;
  const epoch=clock.now(),w=weather.state(),anchor=weather.dawnEpoch(),n=night.state();
  // A disconnected or expired weather state is unknown, not a local forecast.
  const current=w&&epoch>=w.startedAt&&epoch<w.nextChangeAt?w:undefined;
  return {epochMs:epoch,weather:current,dawnEpoch:current?anchor:undefined,night:n,
    warning:current&&warning&&epoch>=warning.at&&epoch<warning.expiresAt&&warning.expiresAt===current.nextChangeAt?warning:undefined};
 }
 return {join,disconnect,receive,update,snapshot};
}
