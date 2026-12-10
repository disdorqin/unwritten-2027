import type {SupportSurfaceProvider} from './support';

/** Detached original room only. The caller owns mount/retirement alongside its matching V;
 * canonical mountain terrain retains the apron. This port grants no transport or gameplay action. */
export const upperWorkshopPin={uri:'/models/world-v4/legacy/original-upper-workshop-r1/source-collision.json',bytes:959,sha256:'f74379e4ec46be7705e6f14cc102ab220a7c0ebdf472e0aaf9d69dd9caba8967'} as const;

export async function decodeUpperWorkshopSurface(bytes:ArrayBuffer):Promise<SupportSurfaceProvider>{
  if(bytes.byteLength!==upperWorkshopPin.bytes)throw Error('upper workshop byte count mismatch');
  const sum=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');
  if(sum!==upperWorkshopPin.sha256)throw Error('upper workshop source hash mismatch');
  type Rect={e:number;n:number;halfE:number;halfN:number};
  const {room,spans,defaultRadius,verticalInset}=JSON.parse(new TextDecoder().decode(bytes)) as
    {room:Rect&{h:number};spans:(Rect&{lowH:number;highH:number})[];defaultRadius:number;verticalInset:number};
  const all=[room,...spans],id='original-upper-workshop-r1';
  const foot=(e:number,n:number,r:number)=>r>=0&&r<=.5&&Math.abs(e-room.e)<=room.halfE-r&&Math.abs(n-room.n)<=room.halfN-r;
  return {id,domainId:'summit',chunkId:id,sourceResource:upperWorkshopPin,centreFootOnly:true,
    bounds:{west:Math.min(...all.map(x=>x.e-x.halfE)),east:Math.max(...all.map(x=>x.e+x.halfE)),south:Math.min(...all.map(x=>x.n-x.halfN)),north:Math.max(...all.map(x=>x.n+x.halfN)),bottomH:Math.min(room.h,...spans.map(x=>x.lowH)),topH:Math.max(room.h,...spans.map(x=>x.highH))},
    sample:(e,n)=>foot(e,n,defaultRadius)?{heightH:room.h,normal:[0,0,1]}:null,
    walkSupport:q=>foot(q.east,q.north,q.radius)?room.h:undefined,
    blocksBody:q=>spans.some(x=>q.standH+q.bodyHeight>x.lowH+verticalInset&&q.standH<x.highH-verticalInset&&Math.abs(q.east-x.e)<x.halfE+q.radius&&Math.abs(q.north-x.n)<x.halfN+q.radius)
  };
}
