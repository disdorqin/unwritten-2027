import {BoundingBox,Vec3,type Entity} from 'playcanvas';
import manifest from '../../../shared/original-town-housing-pin.json';
import {createPinnedHorizonVisual,type PinnedHorizonPool} from './pinned-horizon-visual';
const bounds:Readonly<Record<string,number[]>>=manifest.batchBounds;
function prepareHousing(entity:Entity){
 const seen=new Set<string>();let instances=0,paths=0;
 for(const render of entity.findComponents('render')){
  const id=render.entity.name,b=bounds[id],draw=render.meshInstances?.[0];
  if(!b||b.length!==6||seen.has(id)||!draw||render.meshInstances!.length!==1)throw Error('original district batch identity mismatch '+id);
  seen.add(id);
  if(draw.instancingData){instances+=draw.instancingCount;const box=new BoundingBox();box.setMinMax(new Vec3(b[0]!,b[1]!,b[2]!),new Vec3(b[3]!,b[4]!,b[5]!));draw.setCustomAabb(box);draw.cull=true;}
  else paths++;
 }
 if(seen.size!==Object.keys(bounds).length||instances!==manifest.instances||paths!==manifest.paths)throw Error('incomplete district geometry');
}
export function createOriginalTownHousing(world:Entity,pool:PinnedHorizonPool,error:(e:unknown)=>void){
 const pin={uri:manifest.uri,bytes:manifest.bytes,sha256:manifest.sha256,kind:'V' as const};
 return createPinnedHorizonVisual(world,pool,{assetId:'original-town-housing',uri:pin.uri,contentHash:pin.sha256,byteLength:pin.bytes,verifiedPins:[pin]},error,undefined,prepareHousing);
}
