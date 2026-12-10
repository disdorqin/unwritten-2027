import {workfaceSupport,workfaceVisual} from '../../../shared/original-workface-pins';
export {workfaceVisual};
type Box={min:[number,number,number];max:[number,number,number]};
type Round={p:{east:number;north:number;height:number};r:number;h:number};
type Shape={authority:string;source:string;schemaVersion:number;asset:{bytes:number;sha256:string};gallery:[number,number,number,number,number,number][];bay:Box[];prep:Box[];dressing:Round[];arch:Round[]};
export async function loadWorkfaceProps(get:(p:typeof workfaceSupport)=>Promise<ArrayBuffer>){
 const raw=await get(workfaceSupport),hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',raw)),b=>b.toString(16).padStart(2,'0')).join('');
 if(raw.byteLength!==workfaceSupport.bytes||hash!==workfaceSupport.sha256)throw Error('original workface S pin mismatch');
 const p=JSON.parse(new TextDecoder().decode(raw)) as Shape;
 if(p.authority!=='none'||p.schemaVersion!==1||p.source!=='original-mine-first-workface'||p.asset.sha256!==workfaceVisual.sha256||p.asset.bytes!==workfaceVisual.bytes)
   throw Error('original workface V/S pair mismatch');
 const dis=(x:number,z:number,a:Box)=>Math.hypot(Math.max(a.min[0]-x,x-a.max[0],0),Math.max(a.min[2]-z,z-a.max[2],0));
 return (x:number,z:number,e:number,n:number,y:number,r:number,h:number)=>
   p.gallery.some(([px,py,pz,wx,wy,wz])=>py+wy>y+.025&&py-wy<y+h&&Math.hypot(Math.max(0,Math.abs(x-px)-wx),Math.max(0,Math.abs(z-pz)-wz))<r)||
   p.bay.some(b=>b.max[1]>y+.025&&b.min[1]<y+h&&dis(x,z,b)<r)||
   p.prep.some(b=>b.max[1]>y+.025&&b.min[1]<y+h&&dis(e,-n,b)<r)||
   p.dressing.some(b=>Math.abs(y-b.p.height)<h&&y<b.p.height+b.h&&Math.hypot(e-b.p.east,n-b.p.north)<r+b.r)||
   p.arch.some(b=>y+h>b.p.height&&y<b.p.height+b.h&&Math.hypot(e-b.p.east,n-b.p.north)<r+b.r);
}
