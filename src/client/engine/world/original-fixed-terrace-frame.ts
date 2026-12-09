import type {CompiledChunk} from './domain-loader';
import type {SupportSurfaceProvider} from '../physics/support';
import {terraceSolidHits} from '../../../../tools/voxel-tavern/town-blockout/town-fixed-terrace-frame';
import front from './original-fixed-terrace-frame-pin.json';
import rear from './original-rear-gate-frame-pin.json';
import type {Bounds,Vec3} from '../../../shared/world-v4/schema';

/** Fixed sides of the original E300 cloud gate ONLY: terrain supplies the
 * floor, C2 retains the movable middle bar. Index the visual and exact
 * blocker together through the existing mountain loader; no access grant. */
function fixedFrame(id:string,domainId:string,p:Pick<typeof front,'uri'|'bytes'|'sha256'|'bounds'|'origin'>,blocksBody:NonNullable<SupportSurfaceProvider['blocksBody']>){
 const assetId=id+'.frame',instanceId=id+'.i01';
 const pin={uri:p.uri,bytes:p.bytes,sha256:p.sha256,kind:'V'};
 const bounds=p.bounds as Bounds;
 const chunk:CompiledChunk={chunkId:id,domainId,bounds,assets:[{assetId,kind:'fixed-static',revision:p.sha256,
    visual:{materialFamily:'original-fixed-mountain-frame',lods:[{level:0,uri:p.uri,byteLength:p.bytes,sha256:p.sha256}]},
    collision:{uri:'source-grid://'+id,supportRequired:false}}],
    instances:[{instanceId,assetId,chunkId:id,domainId,transform:{position:p.origin as Vec3,rotation:[0,0,0,1],scale:[1,1,1]}}]};
 const surface:SupportSurfaceProvider={id:id+'.source',domainId,chunkId:id,instanceId,
    bounds:{west:bounds.min[0],east:bounds.max[0],south:bounds.min[1],north:bounds.max[1],bottomH:bounds.min[2],topH:bounds.max[2]},
    obstacleOnly:true,sourceResource:'inline',sample:()=>null,blocksBody};
 return {chunk,surface,pin};
}

export function originalFixedTerraceFrame(){
 return fixedFrame('original-front-fixed-frame/side-rails','mountain',front,q=>front.solids.some(s=>terraceSolidHits(s,q.east,q.north,q.standH,q.radius,q.bodyHeight)));
}
/** Back gate jambs/lintel only. Match mountMainSummitCableStations.blocked,
 * including its 25mm vertical contact tolerance; a lintel is not a floor. */
export function originalRearGateFrame(){
 return fixedFrame('original-rear-fixed-frame/gate','summit',rear,q=>rear.boxes.some(b=>{
   if(q.standH+q.bodyHeight-.025<=b.base||q.standH+.025>=b.top)return false;
   return Math.hypot(Math.max(b.west-q.east,q.east-b.east,0),Math.max(b.south-q.north,q.north-b.north,0))<q.radius;
 }));
}
