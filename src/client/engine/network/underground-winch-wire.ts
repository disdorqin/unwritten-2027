import type {DepartureFoot} from '../../../shared/underground-protected-wire';
export type WinchOffer=Readonly<{sourceFoot:DepartureFoot;handle:Readonly<Omit<DepartureFoot,'yaw'>>;revision:number;busy:boolean;turns:number}>;
const object=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const finite=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v);
export function parseWinchOffer(raw:unknown,validFoot:(d:string,f:DepartureFoot)=>boolean):WinchOffer|undefined{
 if(!object(raw)||!object(raw.sourceFoot)||!object(raw.handle)||!Number.isSafeInteger(raw.revision)||Number(raw.revision)<0||
   typeof raw.busy!=='boolean'||!finite(raw.turns)||raw.turns<0||raw.turns>=3)return;
 const f=raw.sourceFoot,h=raw.handle;
 if(![f.east,f.north,f.height,f.yaw,h.east,h.north,h.height].every(finite))return;
 const sourceFoot=Object.freeze({east:Number(f.east),north:Number(f.north),height:Number(f.height),yaw:Number(f.yaw)});
 const handle=Object.freeze({east:Number(h.east),north:Number(h.north),height:Number(h.height)});
 if(!validFoot('west',sourceFoot)||!validFoot('west',{...handle,yaw:0}))return;
 return Object.freeze({sourceFoot,handle,revision:Number(raw.revision),busy:raw.busy,turns:raw.turns});
}
export function sameWinchOffer(a:WinchOffer|undefined,b:WinchOffer|undefined):boolean{
 return !!a&&!!b&&a.revision===b.revision&&!a.busy&&!b.busy&&
 Math.hypot(a.handle.east-b.handle.east,a.handle.north-b.handle.north,a.handle.height-b.handle.height)<1e-6&&
 Math.hypot(a.sourceFoot.east-b.sourceFoot.east,a.sourceFoot.north-b.sourceFoot.north,a.sourceFoot.height-b.sourceFoot.height)<=.025;
}
