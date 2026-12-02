/** The cellar belongs to the original town office, not a new world domain.
 * All elevations below are in the original landmark-local frame. */
export const townOfficeCellar=Object.freeze({
 origin:{east:190,north:227,height:12},
 hole:{minX:7.05,maxX:9.2,minZ:-7.2,maxZ:-1.45},
 room:{minX:4.05,maxX:9.12,minZ:-7.05,maxZ:-1.35,floor:-3,ceiling:.28},
 stair:{x:8.12,width:1.96,topZ:-6.55,bottomZ:-1.67,top:.36,bottom:-3,steps:12},
 guide:{x:6.05,y:.36,z:-6.05},guideNpc:{x:5.35,y:.36,z:-6.55},
 stone:{x:4.78,y:-3,z:-5.3},stand:{x:5.75,y:-3,z:-5.3},
} as const);
export const cellarToWorld=(p:Readonly<{x:number;y:number;z:number}>)=>({
 east:townOfficeCellar.origin.east+p.x,north:townOfficeCellar.origin.north-p.z,height:townOfficeCellar.origin.height+p.y});
/** Lower only the interior lattice vertices covered by the office slab.
 * The outer plot boundary, exterior door, path and all other town geometry
 * remain unchanged. The same terrain worker and server sample this field. */
export function townOfficeCellarGround(east:number,north:number){
 return east>=193&&east<=199&&north>=228&&north<=234?8.68:undefined;
}
export function officeCellarSteps(){
 const s=townOfficeCellar.stair,run=(s.bottomZ-s.topZ)/s.steps,rise=(s.top-s.bottom)/s.steps;
 return Array.from({length:s.steps},(_,i)=>({x:s.x,z:s.topZ+(i+.5)*run,top:s.top-(i+1)*rise,width:s.width,depth:run}));
}
