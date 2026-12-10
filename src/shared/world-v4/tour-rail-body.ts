/** Exact moving OBB/cylinder test from town-railway.ts vehicleBlocks, expressed
 * directly in world ENH so both authorities can consume the same sampled consist.
 * A point-in-time query, not a swept movement or boarding authorization. */
type Car = {east:number;north:number;height:number;yaw:number;pitch:number};
export function tourRailBodyBlocks(cars:readonly Car[],east:number,north:number,feet:number,height:number,radius:number){
  for(const car of cars){
    const e=east-car.east,n=north-car.north,h=feet+height/2-car.height;
    if(e*e+n*n>(3.7+radius)**2)continue;
    const sy=Math.sin(car.yaw),cy=Math.cos(car.yaw),sp=Math.sin(car.pitch),cp=Math.cos(car.pitch);
    const along=e*sy+n*cy,side=e*cy-n*sy,up=h*cp-along*sp,forward=along*cp+h*sp;
    const extent=(v:number)=>height/2*Math.abs(v)+radius*Math.sqrt(Math.max(0,1-v*v));
    if(Math.abs(side)<1.22+radius&&up+extent(cp)>.055&&up-extent(cp)<3.33&&Math.abs(forward)<3.23+extent(sp))return true;
  }
  return false;
}
