import type {SupportIndex,SupportSurfaceProvider} from '../physics/support';
/** Only the two authored fence panels. H, E and N are the original west lip surveyed by
 * mountWestCraterRoad; its procedural fenceBlocks callback isn't serialized into the static S. */
export const westLipFenceOwner='original-west/q1-crater/0:0';
export function bindWestLipFence(index:SupportIndex){
  const east=-70.53351673578946,north=159,topH=10.777305603027344+2.02;
  return index.registerSurface({id:'west.lip.original-fence',domainId:'west',chunkId:westLipFenceOwner,
    obstacleOnly:true,bounds:{west:east-.08,east:east+.08,south:north-4.43,north:north+4.43,bottomH:0,topH},
    sample:()=>null,blocksBody:q=>q.standH<topH&&Math.abs(q.east-east)<.08+q.radius&&Math.abs(Math.abs(q.north-north)-3.25)<1.18+q.radius});
}

/** Only the surveyed lip approach. Elsewhere or above its ground step budget,
 * retain ordinary ground selection (e.g. furniture, a higher deck or another room). */
export function westLipGroundStep(owner:string,domain:string,pin:string|undefined,surface:SupportSurfaceProvider){
  if(owner!==westLipFenceOwner||domain!=='west'||pin!=='07f7186716bad04c1203ceff5ddc4018deb21ff56c1bf449ce2f814adca3681e'||
      surface.id!=='original-west/q1-crater/0:0.root:uw.crater.q1-crater.region.0.0:surface:canonical-ground')return {};
  return {walkSupport(q:{east:number;north:number;standH:number;maxStep:number}){
    if(q.east< -75||q.east> -67||q.north<153||q.north>165)return;
    const h=surface.sample(q.east,q.north)?.heightH;
    return h!==undefined&&Math.abs(q.standH-h)<=q.maxStep?h:undefined;
  }};
}
