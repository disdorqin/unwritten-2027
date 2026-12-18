import {originalTourTrackChunk} from '../../../shared/world-v4/original-tour-package';
import type {SupportIndex} from '../physics/support';
import {BODY_RADIUS} from '../player/walk-sim';

/** A saved point on a real rail stair can rest on a cardinal foot probe
 * before its centre reaches the next tread. Reuse the normal walking probes
 * and v1 centimetre tolerance only for the already accepted original track. */
export function originalTourRestoreHeight(p:{east:number;north:number;height?:number},support:SupportIndex){
  const {east,north,height}=p;
  if(height===undefined||![east,north,height].every(Number.isFinite))return;
  const q={east,north,domainId:'town',heightH:height+.0051,maxDrop:.0102,rim:true};
  for(const [de,dn] of [[-BODY_RADIUS,0],[BODY_RADIUS,0],[0,-BODY_RADIUS],[0,BODY_RADIUS]] as const){
    const h=support.query({...q,east:east+de,north:north+dn});
    if(h?.chunkId===originalTourTrackChunk&&!support.bodyBlocked({east,north,domainId:'town',radius:BODY_RADIUS,standH:h.topH,supportHeight:h.topH}))return h.topH;
  }
}
