import type {Entity} from 'playcanvas';
import type {LoadKey} from '../assets/registry';
import {createPinnedHorizonVisual,type PinnedHorizonPool} from './pinned-horizon-visual';

export const originalFarCableTowerPin={
  uri:'/models/world-v4/legacy/original-front-cable-far.glb',
  sha256:'94bfd70f38ad6d8e120cfaf3810ae301893af761d19b73653fc0aab9859c320d',
  bytes:60128,kind:'V',
} as const;
const key:LoadKey={assetId:'original-front-cable-far',uri:originalFarCableTowerPin.uri,
  contentHash:originalFarCableTowerPin.sha256,byteLength:originalFarCableTowerPin.bytes,
  verifiedPins:[originalFarCableTowerPin]};
/** No transport state or support. */
export function createOriginalFarCableTowers(world:Entity,pool:PinnedHorizonPool,error:(e:unknown)=>void,now?:()=>number){
  return createPinnedHorizonVisual(world,pool,key,error,now);
}
