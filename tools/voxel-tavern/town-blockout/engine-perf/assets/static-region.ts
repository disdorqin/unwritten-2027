/** Renderer-independent residency contract for offline static region packs.
 *
 * A region pack is a derived representation of one bounded piece of the static
 * world (`verify-engine-perf-profile.mjs --export-pack`). This planner decides
 * only whether that representation should be resident, visible or released; the
 * world stays authoritative in the host and the pack is a proxy of it.
 * Friend1/F-F02 owns evolution; the HOST adapter applies plans, not this file.
 */

import type {PerfFoot} from '../residency.ts';

export type StaticRegionBounds = Readonly<{west:number;east:number;south:number;north:number}>;
export type StaticRegionTier = 'near'|'middle'|'far'|'unloaded';
/** Metres from the player to the region bounds. `visible` shows the pack, `load`
 * starts fetching/decoding it, `unload` keeps it resident while walking away. */
export type StaticRegionPolicy = Readonly<{visible:number;load:number;unload:number;hysteresis:number}>;
/** 80m matches the sampled station pack (one 40m-radius bake is 80m wide). */
export const initialStaticRegionPolicy:StaticRegionPolicy=Object.freeze({visible:80,load:160,unload:240,hysteresis:24});

export type StaticRegionPlan = Readonly<{
  regionId:string;
  revision:string;
  tier:StaticRegionTier;
  distance:number;
  visible:boolean;
  resident:boolean;
}>;

const tiers:readonly StaticRegionTier[]=['near','middle','far','unloaded'];
const rank:Record<StaticRegionTier,number>={near:0,middle:1,far:2,unloaded:3};

/** Closest distance in metres from `foot` to the region bounds (0 when inside).
 * E/N are world metres, matching residency.ts; render Z=-N. */
export function staticRegionDistance(bounds:StaticRegionBounds,foot:PerfFoot):number{
  return Math.hypot(
    Math.max(bounds.west-foot.east,foot.east-bounds.east,0),
    Math.max(bounds.south-foot.north,foot.north-bounds.north,0),
  );
}

export function planStaticRegionResidency(
  region:Readonly<{regionId:string;revision:string;bounds:StaticRegionBounds}>,
  foot:PerfFoot,
  previous:StaticRegionTier='unloaded',
  policy:StaticRegionPolicy=initialStaticRegionPolicy,
):StaticRegionPlan{
  const {bounds}=region;
  if(![foot.east,foot.north,bounds.west,bounds.east,bounds.south,bounds.north,policy.visible,policy.load,policy.unload,policy.hysteresis].every(Number.isFinite)
  ||bounds.west>bounds.east||bounds.south>bounds.north
  ||policy.visible<0||policy.load<policy.visible||policy.unload<policy.load||policy.hysteresis<0){
    throw new RangeError('Invalid static region or residency policy');
  }
  const distance=staticRegionDistance(bounds,foot);
  const limits=[policy.visible,policy.load,policy.unload];
  let next=limits.findIndex(limit=>distance<=limit);
  if(next<0)next=3;
  // Promotion is immediate; demotion has a distance buffer to stop churn.
  let old=rank[previous];
  while(old<next&&distance>limits[old]!+policy.hysteresis)old+=1;
  const tier=tiers[Math.min(old,next)]!;
  return {
    regionId:region.regionId,
    revision:region.revision,
    tier,
    distance,
    visible:tier==='near',
    resident:tier==='near'||tier==='middle',
  };
}
