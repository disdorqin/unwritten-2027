// Original district-local anchors, shared with the actual sky district renderer.
export const skyDreamResidentStations=[['陈星垣',-31,-19],['罗望舒',-20,12],['沈望云',18,-17]] as const;
export type SkyDreamResident=typeof skyDreamResidentStations[number][0];
/** Interaction hint ONLY. Server caller supplies its certified floor-local feet;
 * never accept a client position, award dialogue, or infer orbital permission here. */
export function skyDreamResidentAt(x:number,y:number,z:number):SkyDreamResident|undefined{
 if(![x,y,z].every(Number.isFinite)||Math.abs(y)>1.2)return;
 return skyDreamResidentStations.find(([,ax,az])=>(x-ax)**2+(z-az)**2<=1.2**2)?.[0];
}
