/** X01's small private seat/offer frame. It is presentation only. Server
 * independently validates authenticated fresh foot, same berth epoch,
 * earned orbital state and real mounted D19 visual/support leases. */
export const x01CockpitFoot=Object.freeze({east:274.92,north:448.53,height:-5.91188184916973});
export type X01SeatFoot=Readonly<{east:number;north:number;height:number}>;
export type X01SeatContext=Readonly<{domainId:string;domainRevision:number;foot:X01SeatFoot;pc?:boolean}>;
export type X01SeatStatus=Readonly<{seatable:boolean;seated:boolean;departureReady:boolean}>;
export type X01SeatFrame=Readonly<X01SeatStatus&{domain:'weiyang-hub';domainRevision:number}>;
export function readX01SeatFrame(raw:unknown):X01SeatFrame|undefined{
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return;
 const p=raw as Record<string,unknown>;
 if(Object.keys(p).sort().join(',')!=='departureReady,domain,domainRevision,seatable,seated'||p.domain!=='weiyang-hub'||!Number.isSafeInteger(p.domainRevision)||Number(p.domainRevision)<0||typeof p.seatable!=='boolean'||typeof p.seated!=='boolean'||typeof p.departureReady!=='boolean'||p.seated&&!p.seatable||p.departureReady&&!p.seated)return;
 return {domain:p.domain,domainRevision:Number(p.domainRevision),seatable:p.seatable,seated:p.seated,departureReady:p.departureReady};
}
/** Device policy hint from the actual connection request, not from a
 * player action. It is not an admission proof; earned and V/S checks remain
 * mandatory. Missing/mobile headers fail closed for a new X01 seat. */
export function desktopX01Request(headers:Readonly<Record<string,string|string[]|undefined>>|undefined):boolean{
 if(!headers)return false;
 const ua=headers['user-agent'],mobile=headers['sec-ch-ua-mobile'];
 return typeof ua==='string'&&ua.length<=1024&&mobile!=='?1'&&
  !/Android|Mobile|iPhone|iPad|iPod|Tablet|Windows Phone/i.test(ua)&&
  /Windows NT|Macintosh|X11|CrOS/i.test(ua);
}
