import {validElevatorPacket,type ElevatorDeck,type ElevatorPacket,type ElevatorIntent} from './goal-b-elevator-wire.js';
export const weiyangDeckHeights={lower:-6,middle:0,upper:6} as const;
export const weiyangDeckNames={lower:'下层甲板',middle:'中层甲板',upper:'上层甲板'} as const;
const decks=['lower','middle','upper'] as const;
/** Same original car reducer: 0.75 s door, 1.5 m/s travel, 0.75 s door.
 * No extrapolation; presentation is derived from the current server packet. */
export function weiyangElevatorPose(packet:ElevatorPacket|undefined){
 if(!packet||!validElevatorPacket(packet))return;
 const {frame}=packet,from=weiyangDeckHeights[frame.deck];
 const doors:Record<ElevatorDeck,number>={lower:0,middle:0,upper:0};
 if(!frame.target){doors[frame.deck]=1;return {height:from,dock:frame.deck,doors};}
 const to=weiyangDeckHeights[frame.target],travel=Math.abs(to-from)/1.5,t=frame.elapsed;
 if(t<.75){doors[frame.deck]=1-t/.75;return {height:from,doors};}
 if(t<.75+travel)return {height:from+(to-from)*(t-.75)/travel,doors};
 const fraction=Math.min(1,Math.max(0,(t-.75-travel)/.75));
 doors[frame.target]=fraction;
 return {height:to,dock:packet.complete&&fraction>=1-1e-8?frame.target:undefined,doors};
}
/** Exact original central platform/sill/lobby floor union. A missing/stale
 * packet supplies no floor; only the docked, fully-open deck may own it. */
export function weiyangOpenCarWalk(packet:ElevatorPacket|undefined,height:number,east:number,north:number,radius:number){
 if(![east,north,radius].every(Number.isFinite)||radius<0)return false;
 const x=east-256,z=256-north,d=Math.hypot(x,z);
 if(d>3.6)return false;
 const pose=weiyangElevatorPose(packet);
 if(!pose?.dock||weiyangDeckHeights[pose.dock]!==height)return false;
 if(Math.abs(x)<=1.5-radius&&Math.abs(z)<=1.5-radius)return true;
 const raw=(a:number,b:number)=>{const r=Math.hypot(a,b);return (Math.abs(a)<=1.5&&Math.abs(b)<=1.5)||(Math.abs(a)<=.9&&b>=1.48&&b<=2.42)||(r>=2.15&&r<=7.1);};
 if(!raw(x,z))return false;
 for(let i=0;i<16;i++){const a=i*Math.PI/8;if(!raw(x+radius*Math.cos(a),z+radius*Math.sin(a)))return false;}
 return d>=2.15+radius||Math.abs(x)<=.9-radius&&z>=0;
}
export function weiyangElevatorOffers(packet:ElevatorPacket|undefined,foot:{east:number;north:number;height:number},grounded:boolean):ElevatorIntent[]{
 if(!packet?.actionReady||!validElevatorPacket(packet))return [];
 if(packet.passengerFoot)return packet.complete?[{action:'exit'}]:[];
 if(!grounded||packet.frame.occupied||packet.frame.target)return [];
 const deck=decks.find(d=>Math.abs(weiyangDeckHeights[d]-foot.height)<=.025);
 if(!deck)return [];
 if(Math.abs(foot.east-256)<=1.22&&Math.abs(foot.north-256)<=1.22&&packet.frame.deck===deck)
  return decks.filter(d=>d!==deck).map(target=>({action:'ride',target}));
 if(Math.abs(foot.east-256)<=1.3&&foot.north>=252.6&&foot.north<=253.58&&packet.frame.deck!==deck)
  return [{action:'call',target:deck}];
 return [];
}
export const sameElevatorIntent=(a:ElevatorIntent,b:ElevatorIntent)=>a.action===b.action&&(a.action==='exit'||b.action!=='exit'&&a.target===b.target);
