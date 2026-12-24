import {r30DeepFrames,r30LayerWorld} from '../../../../tools/voxel-tavern/town-blockout/town-c-r30-deep-layer-contract';
/** Existing original registered underground route domains. This list allows
 * projection of an authenticated recovery ticket only, not domain admission.
 * The target camp, exact foot, prepared V/S and server CAS remain required. */
const sources=new Set(['underground/mine','underground/crystal','underground/mine-2','underground/warrior-city','underground/palace','underground/link/minus140-to-minus165','underground/link/minus165-to-minus190']);
export function originalUndergroundRecoverySource(domain:string){return sources.has(domain)}

/** Exact original R30 palace forecourt recovery source. Other registered
 * underground domains retain the existing mine-camp fallback only. */
export const originalPalaceRecoveryFoot=Object.freeze(r30LayerWorld(r30DeepFrames.minus190,{east:-1.3,north:100.8,height:-2.4}));
export function originalPalaceRecoveryFootMatches(p:{east:number;north:number;height?:number}){
 return p.height!==undefined&&[p.east,p.north,p.height].every(Number.isFinite)&&Math.hypot(p.east-originalPalaceRecoveryFoot.east,p.north-originalPalaceRecoveryFoot.north,p.height-originalPalaceRecoveryFoot.height)<=.025;
}
export function originalUndergroundReconnectTarget(source:string,target:string,p:{east:number;north:number;height?:number}){
 return originalUndergroundRecoverySource(source)&&(target==='underground/mine'||source==='underground/palace'&&target==='underground/palace'&&originalPalaceRecoveryFootMatches(p));
}