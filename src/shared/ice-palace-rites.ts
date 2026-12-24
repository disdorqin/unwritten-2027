export const icePalaceRiteSites = {
  lever: { stand: [-13, .12, -1.30], fixture: [-13, .12, -2.63] },
  harvest: { stand: [-5.95, .12, -5.43], fixture: [-5.95, .12, -6.62] },
  solstice: { stand: [1.40, .12, 6.97], fixture: [1.40, .12, 8.25] },
} as const;

export const icePalaceRiteReach = .85;
/** Original palace construction origin (world ENH metres). */
export const icePalaceOriginENH = [484,72,12] as const;
export const icePalaceRiteHeightTolerance = .55;

/** The one loose ship fragment in the palace wreckage, in palace-local coordinates. */
export const icePalaceFragmentId = 'ice-palace-coil-fragment';
export const icePalaceFragmentStand = [.35, .12, -5.47] as const;
export type IcePalaceRite = keyof typeof icePalaceRiteSites;
export type IcePalaceSolsticeRite = 'closed' | 'ready' | 'completed';
export type IcePalaceRiteState = Readonly<{
  frozen: boolean;
  leverAvailable: boolean;
  harvestAvailable: boolean;
  solsticeRite: IcePalaceSolsticeRite;
}>;
export type IcePalaceLakeConditions = Readonly<{ frozen: boolean; showUnderIceGlow: boolean }>;
export type IcePalaceRiteSnapshot = Readonly<{
  lake: IcePalaceLakeConditions | undefined;
  rites: IcePalaceRiteState;
}>;

export function icePalaceRiteWorldFoot(rite:IcePalaceRite){
 const [x,y,z]=icePalaceRiteSites[rite].stand;
 return {east:icePalaceOriginENH[0]+x,north:icePalaceOriginENH[1]-z,height:icePalaceOriginENH[2]+y};
}
export function atIcePalaceRite(rite:IcePalaceRite,p:{east:number;north:number;height:number},reach=icePalaceRiteReach){
 const a=icePalaceRiteWorldFoot(rite);
 return [p.east,p.north,p.height,reach].every(Number.isFinite)&&reach>=0&&Math.abs(p.height-a.height)<=.10&&Math.hypot(p.east-a.east,p.north-a.north)<=reach;
}
export function isIcePalaceRite(value: unknown): value is IcePalaceRite {
  return typeof value === 'string' && Object.hasOwn(icePalaceRiteSites, value);
}
