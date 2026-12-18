import {r30DepthLinks} from '../../../../tools/voxel-tavern/town-blockout/town-c-r30-deep-layer-contract';
import type {SupportIndex} from '../physics/support';
import {BODY_RADIUS} from '../player/walk-sim';
type Foot={east:number;north:number;height:number};
const links=new Map(r30DepthLinks.map(link=>['underground/link/'+link.id,link] as const));

/** Walking uses the capsule's highest contact on the slope; the existing
 * server sweep certifies the centre of the same authored floor. Only adjust
 * the transmitted height for a grounded foot on that exact mounted floor. */
export function originalR30WireFoot(domain:string,p:Foot,support:SupportIndex):{original:boolean;foot?:Foot}{
 const link=links.get(domain);
 if(!link)return {original:false,foot:p};
 const limit=BODY_RADIUS*link.grade+.001;
 const floor=support.query({east:p.east,north:p.north,heightH:p.height+.001,maxDrop:limit+.001,domainId:domain});
 if(floor?.chunkId!=='uw.c.legacy.r30.link.'+link.id||!floor.surfaceId?.endsWith(':surface:original-exact-contract-floor')||
    p.height-floor.topH>limit||floor.topH-p.height>.001)return {original:true};
 return {original:true,foot:{...p,height:floor.topH}};
}
