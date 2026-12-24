import type {TourRailPose} from './tour-rail-ride';

/** Presentation only. Consume a server wall-clock stamp plus a local monotonic receive
 * time. Never steer the guest/body or extend motion indefinitely after network loss. */
export function originalTourDisplayClock<V>(sha:string,clockAt:(serverMs:number)=>{update:(seconds:number)=>unknown;readonly vehicles:V;readonly seat?:TourRailPose},draw:(v:V,eye:TourRailPose|undefined)=>boolean){
 if(sha!=='d7230985df55252940b47200159fbb03a98d8bd0ba85aea6a5e14d8d680009c2')throw Error('original tour train model mismatch');
 let clock:ReturnType<typeof clockAt>|undefined,lastServer=-1,heard=-1,shown=-1,dirty=true,ended=false;
 return {
   ready:()=>!ended&&!!clock&&!dirty,
   observe(ms:number,receipt:number){
     if(ended||!Number.isSafeInteger(ms)||ms<0||!Number.isFinite(receipt)||receipt<0||ms<=lastServer||receipt<heard)return false;
     if(!clock){clock=clockAt(ms);shown=ms;}lastServer=ms;heard=receipt;return true;
   },
   render(monotonic:number){
     if(ended||!clock||!Number.isFinite(monotonic)||monotonic<heard)return false;
     // Hold at the last proved phase plus two 10Hz intervals during a gap. If a later
     // stamp falls behind extrapolation, hold rather than reversing the original train.
     const t=Math.max(shown,lastServer+Math.min(200,monotonic-heard));if(t===shown&&!dirty)return true;
     if(t>shown)clock.update((t-shown)/1000);shown=t;const ok=draw(clock.vehicles,clock.seat);dirty=!ok;return ok;
   },
   close(){ended=true;clock=undefined;}
 };
}
