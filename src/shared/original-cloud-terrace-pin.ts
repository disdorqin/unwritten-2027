import pin from './original-cloud-terrace-pin.json' with {type:'json'};
export const originalCloudTerrace=pin;
/** Ring feet are centre-only; furniture uses the old rectangular body margins. */
export function originalCloudTerraceBlocks(east:number,north:number,feet:number,radius:number,body:number){
 const x=east-pin.mount[0]!,n=north-pin.mount[1]!,rx=x-pin.ring.east,rz=pin.ring.north-n,y=feet-pin.ring.height;
 return pin.feet.some(([x0,y0,z0,x1,y1,z1])=>
  rx>x0!&&rx<x1!&&rz>z0!&&rz<z1!&&y<y1!&&y+body>y0!)||
  (feet+body>=346.9&&feet<=351&&pin.furniture.some(c=>Math.abs(x-c.x)<radius+c.w/2&&Math.abs(-n-c.z)<radius+c.d/2&&feet<347+c.h));
}
