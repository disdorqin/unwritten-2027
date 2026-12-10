/** Original crater console aim. The server supplies accepted feet/view and surveyed geometry;
 * no player-supplied site, target, camera origin or item can authorize an action. */
type Point={east:number;north:number;height:number};
export type WorkshopStation='bellows'|'calibration'|'sorting'|'weighing'|'turnout';
type Site={id:WorkshopStation;center:Point;foot:Point;target:Point;yaw:number};
export type WorkshopControlTarget={station:WorkshopStation;index?:0|1|2;point:Point;radius:number};
export function createWorkshopAim(sites:readonly Site[]){
 const targets=sites.flatMap<WorkshopControlTarget>(s=>{
    if(s.id!=='calibration'&&s.id!=='sorting')return [{station:s.id,point:s.target,radius:.36}];
    const xStep=s.id==='calibration'?.43:.61;
    return ([0,1,2] as const).map(index=>{
      const x=(index-1)*xStep;
      return {station:s.id,index,point:{east:s.target.east+x*Math.cos(s.yaw),north:s.target.north+x*Math.sin(s.yaw),height:s.target.height},radius:s.id==='calibration'?.16:.22};
    });
  });
 function aimControl(feet:Point,heading:number,pitch:number,eyeHeight:number){
  if(![feet.east,feet.north,feet.height,heading,pitch,eyeHeight].every(Number.isFinite))return null;
  const ce=Math.sin(heading)*Math.cos(pitch),cn=Math.cos(heading)*Math.cos(pitch),ch=Math.sin(pitch);
  let best:WorkshopControlTarget|null=null,score=Infinity;
  for(const t of targets){
   const s=sites.find(s=>s.id===t.station)!;
   if((feet.east-s.center.east)*Math.sin(s.yaw)-(feet.north-s.center.north)*Math.cos(s.yaw)<.38||
      Math.hypot(feet.east-s.foot.east,feet.north-s.foot.north)>1.2||Math.abs(feet.height-s.foot.height)>.45)continue;
   const e=t.point.east-feet.east,n=t.point.north-feet.north,h=t.point.height-(feet.height+eyeHeight);
   const projection=e*ce+n*cn+h*ch,d=e*e+n*n+h*h;
   if(projection<=0||d>6.25)continue;
   const miss=(e-projection*ce)**2+(n-projection*cn)**2+(h-projection*ch)**2;
   if(miss<=t.radius*t.radius&&miss<score){best=t;score=miss;}
  }
  return best;
 }
 return {targets,aimControl};
}
