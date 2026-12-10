import {sameWinchOffer,type WinchOffer} from '../network/underground-winch-wire';
/** Continuous original held-input stream. No synthetic catch-up samples
 * after a suspended frame, no auto-resume after focus, revision or owner loss. */
export function createFirstShaftWinchInput(port:{
 offer:()=>WinchOffer|undefined;send:(offer:WinchOffer)=>boolean;release:()=>boolean;now:()=>number;schedule?:(f:()=>void,delay:number)=>()=>void;
}){
 let held:WinchOffer|undefined,last=-Infinity,cancel:(()=>void)|undefined;
 function stop(){
  if(!held)return;
  held=undefined;last=-Infinity;cancel?.();cancel=undefined;port.release();
 }
 function update(){
  if(!held)return false;
  const current=port.offer(),t=port.now();
  if(!sameWinchOffer(held,current)||!Number.isFinite(t)||t<last){stop();return false;}
  if(t-last<100)return true;
  last=t;port.send(current!);return true;
 }
 function tick(){
  if(update())cancel=port.schedule?.(tick,Math.max(1,100-(port.now()-last)));
 }
 function begin(){
  if(held)return false;
  const offer=port.offer();if(!offer||offer.busy)return false;
  held=offer;last=-Infinity;tick();return !!held;
 }
 return {begin,stop,update,active:()=>!!held};
}
