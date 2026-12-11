import type {PumpIntent,PumpView} from '../network/original-pump-wire';
/** Hold samples wait for the current authoritative revision; never replay an
 * overdue heartbeat. A lost focus/target must require another real press. */
export function createOriginalPumpInput(port:{offer:()=>PumpIntent|undefined;view:()=>PumpView|undefined;send:(i:PumpIntent)=>boolean;release:(i:PumpIntent)=>boolean;now:()=>number;schedule?:(f:()=>void,delay:number)=>()=>void}){
 let held=false,last=-Infinity,revision=-1,cancel:(()=>void)|undefined;
 function stop(){
  if(!held)return;held=false;last=-Infinity;revision=-1;cancel?.();cancel=undefined;
  const v=port.view();if(v?.own)port.release({action:'pump',role:'pump',hold:false,expectedRevision:v.revision});
 }
 function update(){
  if(!held)return false;
  const a=port.offer(),t=port.now();
  if(a?.role!=='pump'||!a.hold||!Number.isFinite(t)||t<last||t-last>1200){stop();return false;}
  if(t-last>=350&&a.expectedRevision!==revision&&port.send(a)){last=t;revision=a.expectedRevision;}
  return true;
 }
 function tick(){if(update())cancel=port.schedule?.(tick,100);}
 function begin(){
  if(held)return false;const a=port.offer(),t=port.now();if(a?.role!=='pump'||!a.hold||!Number.isFinite(t)||!port.send(a))return false;
  held=true;last=t;revision=a.expectedRevision;cancel=port.schedule?.(tick,100);return true;
 }
 return {begin,stop,update,active:()=>held};
}
