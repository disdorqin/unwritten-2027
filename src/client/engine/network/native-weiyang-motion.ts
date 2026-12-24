/**
 * Track only a current, server-confirmed world foot (join/landing or active
 * transport ACK). The original candidate authority checks every .7 m sweep.
 * A long browser frame, delayed ACK or backpressure must never leave the
 * local body sending a plausible display point many metres past that anchor.
 * This bounds *horizontal input*, never teleports or creates a new foot.
 */
type Foot={east:number;north:number;height:number};
type Point={east:number;north:number};
const finite=(p:Foot)=>[p.east,p.north,p.height].every(Number.isFinite);
// Reserve 0.15 m of the source .7 m sweep for height and wire quantization.
const radius=.55;
export function createNativeWeiyangMotionEnvelope(){
 let anchor:{domain:string;revision:number;version:number;foot:Foot}|undefined;
 function reset(domain:string,revision:number,foot?:Foot){
  anchor=domain==='weiyang-hub'&&foot&&finite(foot)?{domain,revision,version:-1,foot:{...foot}}:undefined;
 }
 function accept(domain:string,revision:number,version:number,foot:Foot){
  if(domain!=='weiyang-hub'||!Number.isSafeInteger(version)||version<0||!finite(foot))return false;
  if(anchor&&(anchor.domain!==domain||anchor.revision!==revision||version<=anchor.version))return false;
  anchor={domain,revision,version,foot:{...foot}};return true;
 }
 function clip(domain:string,revision:number,from:Foot,to:Point):Point|undefined{
  if(domain!=='weiyang-hub')return undefined;
  // Missing/current-generation ACK must not invent a substitute anchor.
  if(!anchor||anchor.domain!==domain||anchor.revision!==revision||!finite(from)||![to.east,to.north].every(Number.isFinite))return {east:from.east,north:from.north};
  const ox=from.east-anchor.foot.east,oy=from.north-anchor.foot.north,dx=to.east-from.east,dy=to.north-from.north;
  if(ox*ox+oy*oy>radius*radius+1e-9)return {east:from.east,north:from.north};
  if((ox+dx)**2+(oy+dy)**2<=radius*radius)return;
  const a=dx*dx+dy*dy,b=ox*dx+oy*dy,c=ox*ox+oy*oy-radius*radius;
  if(a<1e-12)return {east:from.east,north:from.north};
  const t=Math.max(0,Math.min(1,(-b+Math.sqrt(Math.max(0,b*b-a*c)))/a));
  return {east:from.east+t*dx,north:from.north+t*dy};
 }
 return {reset,accept,clip};
}
/** Native D09 loading is a local resource decision, not dock permission.
 * Don't block or stall the active outer pressure-zone sequence. Cold restore
 * above the port may need the same resource before grounding is possible. */
export function shouldPrepareNativeD09(foot:Foot,groundReady:boolean,servicePhase?:string):boolean{
 return finite(foot)&&foot.north>=421.7&&foot.north<=449.5&&foot.height>=-6.24&&foot.height<=-5.73&&
  foot.east>=255.5&&foot.east<=276&&(servicePhase==='sealed'||!groundReady);
}

/** Failure of the unmounted mobile visual stage never authorizes a new
 * berth. From the certified D07 side, keep a normal physical retreat
 * possible while clipping any attempted step across the unfinished seam. */
export function clipD09MobileRetreat(from:Foot,to:Point,failed:boolean):Point|undefined{
 if(!failed||from.north<419||from.east>260.3||to.east<=260.3)return;
 const t=Math.max(0,Math.min(1,(260.3-from.east)/(to.east-from.east)));
 return {east:260.3,north:from.north+(to.north-from.north)*t};
}
