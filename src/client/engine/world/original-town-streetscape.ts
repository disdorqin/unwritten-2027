import {BoundingBox,Vec3,type Entity} from 'playcanvas';
import manifest from '../../../shared/original-town-streetscape-pin.json';
import {createPinnedHorizonVisual,type PinnedHorizonPool} from './pinned-horizon-visual';

const bounds:Readonly<Record<string,number[]>>=manifest.batchBounds;
const count=Object.keys(bounds).length;
function applyOriginalBatchBounds(entity:Entity){
  const seen=new Set<string>();
  for(const render of entity.findComponents('render')){
    const id=render.entity.name,[x0,y0,z0,x1,y1,z1]=bounds[id]??[];
    const draw=render.meshInstances?.[0];
    if(z1===undefined||!draw?.instancingData||render.meshInstances!.length!==1||seen.has(id))
      throw Error('Original streetscape batch identity mismatch: '+id);
    seen.add(id);
    const min=new Vec3(x0,y0,z0),max=new Vec3(x1,y1,z1),box=new BoundingBox();
    box.setMinMax(min,max);
    draw.setCustomAabb(box);draw.cull=true;
  }
  if(seen.size!==count)throw Error('Original streetscape instanced batches missing');
}

export function createOriginalTownStreetscape(world:Entity,pool:PinnedHorizonPool,error:(e:unknown)=>void){
  const pin={uri:manifest.uri,sha256:manifest.sha256,bytes:manifest.bytes,kind:'V' as const};
  return createPinnedHorizonVisual(world,pool,{assetId:'original-town-streetscape',uri:pin.uri,
    contentHash:pin.sha256,byteLength:pin.bytes,verifiedPins:[pin]},error,undefined,applyOriginalBatchBounds);
}
