// A view is valid only for the exact accepted movement sequence of this peer.
// The packet supplies angles only; standing height, position, and expiry are server facts.
type Foot={east:number;north:number;height:number};
type Anchor={sequence:number;domain:string;grounded:boolean;at:number;eyeHeight:number;yaw:number;foot:Foot};
export function createCraterWorkshopView(clock:()=>number,accepted:()=>Anchor|undefined){
 let view:{anchor:Anchor;heading:number;pitch:number}|undefined;
 const finite=Number.isFinite;
 function fresh(a:Anchor|undefined,now:number):a is Anchor{return !!a&&a.domain==='west'&&a.grounded===true&&Number.isSafeInteger(a.sequence)&&
  finite(now)&&finite(a.yaw)&&finite(a.at)&&a.at<=now&&now-a.at<=1000&&a.eyeHeight>=.5&&a.eyeHeight<=2.2&&[a.foot.east,a.foot.north,a.foot.height].every(finite);}
 return {
  record(sequence:number,heading:number,pitch:number){
   const a=accepted();if(!fresh(a,clock())||sequence!==a.sequence||!finite(heading)||Math.abs(heading)>Math.PI||Math.abs(Math.atan2(Math.sin(heading-a.yaw),Math.cos(heading-a.yaw)))>2*Math.PI/65536||!finite(pitch)||Math.abs(pitch)>Math.PI/2)return false;
   view={anchor:{...a,foot:{...a.foot}},heading:Math.atan2(Math.sin(a.yaw),Math.cos(a.yaw)),pitch};return true;
  },
  read(){const a=accepted(),v=view,b=v?.anchor;if(!fresh(a,clock())||!v||!b||b.sequence!==a.sequence||b.at!==a.at||b.yaw!==a.yaw||b.eyeHeight!==a.eyeHeight||
    a.foot.east!==b.foot.east||a.foot.north!==b.foot.north||a.foot.height!==b.foot.height)return;
   return {sequence:a.sequence,at:a.at,domain:a.domain,grounded:true,pose:{...a.foot,eyeHeight:a.eyeHeight,heading:v.heading,pitch:v.pitch}};
  },
  clear(){view=undefined;}
 };
}
