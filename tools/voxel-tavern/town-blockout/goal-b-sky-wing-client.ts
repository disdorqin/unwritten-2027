import {validSkyWingIntent,validSkyWingPacket,type SkyWingIntent,type SkyWingPacket} from '../../../src/shared/goal-b-sky-wing-wire';
export function createGoalBSkyWingClient(send:(wire:string)=>boolean,now=()=>performance.now()){
 let domain='',revision=-1,version=0,received=-Infinity,sequence=0,lastSend=-Infinity,pending=-Infinity,connected=false;
 let state:SkyWingPacket|undefined,previous:SkyWingPacket['record']['checkpoint']|undefined,blend=0;
 const active=()=>state?.record.checkpoint?.status==='flying'||state?.record.checkpoint?.status==='landed';
 const fresh=()=>connected&&now()>=received&&now()-received<=2500;
 const locked=()=>active()||now()<pending;
 function join(d:string,r:number){
  if(d!==domain||r!==revision){state=undefined;sequence=0;}
  domain=d;revision=r;version=0;received=-Infinity;lastSend=-Infinity;pending=-Infinity;previous=undefined;connected=true;
 }
 function disconnect(){connected=false;received=-Infinity;pending=-Infinity;previous=undefined;if(!active())state=undefined;}
 function receive(v:unknown){
  if(!connected||domain!=='sky'||!validSkyWingPacket(v)||v.domainRevision!==revision||v.version<=version)return false;
  previous=state?.record.checkpoint?.status==='flying'&&v.record.checkpoint?.status==='flying'?state.record.checkpoint:undefined;
  blend=previous&&Number.isFinite(received)?Math.max(80,Math.min(600,now()-received)):0;
  state=v;version=v.version;received=now();sequence=Math.max(sequence,v.record.inputSequence);
  if(active()||v.record.checkpoint?.status==='rejected')pending=-Infinity;return true;
 }
 function request(i:SkyWingIntent){
  if(!fresh()||!state||!validSkyWingIntent(i))return false;
  if(i.action==='launch'&&(!state.launchReady||locked()))return false;
  if(i.action==='controls'&&state.record.checkpoint?.status!=='flying')return false;
  if(!send(JSON.stringify({type:'event',kind:'sky-wing-action',domainRevision:revision,intent:i})))return false;
  if(i.action==='launch')pending=now()+6000;return true;
 }
 function controls(pitch:number,turn:number){
  if(now()-lastSend<200)return false;
  if(!request({action:'controls',controls:{sequence:sequence+1,pitch,turn}}))return false;
  sequence++;lastSend=now();return true;
 }
 function camera(){
  const b=state?.record.checkpoint?.engine.flight;if(!b)return;
  const a=previous?.engine.flight;
  if(!a||!fresh()||blend<=0||Math.hypot(b.east-a.east,b.north-a.north,b.height-a.height)>25)return b;
  const t=Math.min(1,Math.max(0,(now()-received)/blend)),d=Math.atan2(Math.sin(b.heading-a.heading),Math.cos(b.heading-a.heading));
  return {...b,east:a.east+(b.east-a.east)*t,north:a.north+(b.north-a.north)*t,height:a.height+(b.height-a.height)*t,heading:a.heading+d*t};
 }
 return {join,disconnect,invalidate:()=>{received=-Infinity;previous=undefined;blend=0;},receive,request,controls,camera,locked,fresh,view:()=>state,snapshot:()=>fresh()?state:undefined,release:()=>active()&&request({action:'release'})};
}
