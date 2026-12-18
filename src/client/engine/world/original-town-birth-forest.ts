import type {Entity} from 'playcanvas';
import type {LoadKey} from '../assets/registry';
import {createPinnedHorizonVisual,type PinnedHorizonPool} from './pinned-horizon-visual';
import meta from './original-town-birth-forest-pin.json';

export const originalTownBirthForestPin={...meta.pin,kind:'V'} as const;
const key:LoadKey={assetId:'original-town-birth-forest',uri:originalTownBirthForestPin.uri,
  contentHash:originalTownBirthForestPin.sha256,byteLength:originalTownBirthForestPin.bytes,
  verifiedPins:[originalTownBirthForestPin]};
const cells=[...meta.cells.west,...meta.cells.east];
/** Wide-only prototype: all four A cells must be beyond the original 26m
 * detailed→wide hysteresis boundary; use camera EN rather than avatar heading. */
export function originalTownBirthForestPanorama(east:number,north:number){
  if(!Number.isFinite(east)||!Number.isFinite(north))return false;
  const size=meta.cellSizeM;
  return cells.every(([x,n])=>{
    const e0=x!*size,n0=n!*size;
    return Math.hypot(Math.max(0,e0-east,east-e0-size),Math.max(0,n0-north,north-n0-size))>meta.alwaysWideBeyondM;
  });
}
export function createOriginalTownBirthForest(world:Entity,pool:PinnedHorizonPool,error:(e:unknown)=>void){
  return createPinnedHorizonVisual(world,pool,key,error);
}
