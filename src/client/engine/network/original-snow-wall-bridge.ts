import {decodeSnowfightRelay,type SnowfightRelayEvent} from '../../../presence/snowfight-events';
import {WALL_TOWN_CAP} from '../../../presence/snowfight';

export type OriginalSnowWallBlock=Readonly<Extract<SnowfightRelayEvent,{kind:'wall-set'}>>;
const key=({gx,gy,layer}:{gx:number;gy:number;layer:number})=>gx+','+gy+','+layer;
const empty:readonly OriginalSnowWallBlock[]=[];
/** The original server owns every block. Exact, bounded binary state only;
 * no optimistic placement, damage, or collision/permission grant. */
export function createOriginalSnowWallBridge(){
 const blocks=new Map<string,OriginalSnowWallBlock>();
 let view=empty,admitted=false;
 function join(allowed:boolean){admitted=allowed;blocks.clear();view=empty;}
 function receive(frame:ArrayBuffer){
  // Current original producer sends up to 20 x 12B snapshot rows, or a
  // 40-block (203B) clear. Reject malformed batches atomically.
  if(!admitted||frame.byteLength>240)return false;
  const records=decodeSnowfightRelay(frame);if(!records)return false;
  let changed=false;
  for(const r of records){
   if(r.kind==='wall-clear'){for(const b of r.blocks)if(blocks.delete(key(b)))changed=true;continue;}
   const id=key(r),old=blocks.get(id);
   if(!old&&blocks.size>=WALL_TOWN_CAP)continue;
   if(old?.ownerId===r.ownerId&&old.team===r.team&&old.hp===r.hp)continue;
   blocks.set(id,r);changed=true;
  }
  if(changed)view=blocks.size?[...blocks.values()]:empty;
  return true;
 }
 return {join,receive,read:()=>view,disconnect:()=>join(false)};
}
