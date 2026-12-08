import type { MineCreature } from '../../../../shared/mine-bestiary.js';
import type { U19MineCartSnapshot } from '../../../../presence/underground-mainline-cart.js';

export type LocalPoint = Readonly<{x:number;y:number;z:number}>;
export type LegacyVisualInstance = Readonly<{
  position: LocalPoint;
  yaw: number;
  scale: LocalPoint;
  colorSRGB: number;
}>;

const oreColors = [0x64717b,0x7a6856,0x525e68,0x968b78,0x6d7673];
const fragmentColors:Record<MineCreature,number> = {
  'snow-clump':0xc6d5dd,'skeleton-miner':0xb9b7a2,'zombie-miner':0x657064,
  'rock-snake':0x626b67,'crystal-bat':0x7896a6,
};

/** Local instance transforms for the ore prototype. The original U19 host supplies accepted cargo. */
export function projectOreBin(cargo:U19MineCartSnapshot['cargo']|undefined):LegacyVisualInstance[] {
  if (!cargo || !Number.isSafeInteger(cargo.pieces) || cargo.pieces<=0 ||
      typeof cargo.oreId!=='string' || !cargo.oreId.trim()) return [];
  let seed=0;
  for(const char of cargo.oreId) seed=(seed*31+char.charCodeAt(0))>>>0;
  const count=Math.min(36,cargo.pieces*3);
  return Array.from({length:count},(_,i)=>{
    const slot=i*5%12;
    return {
      position:{x:(slot%3-1)*.175,y:.412+Math.floor(i/12)*.087,z:(Math.floor(slot/3)-1.5)*.19},
      yaw:(i*17+seed%23)*.071,
      scale:{x:.145,y:.080+i%3*.010,z:.15},
      colorSRGB:oreColors[(seed+i*7)%oreColors.length]!,
    };
  });
}

export type ConfirmedFragmentBurst = Readonly<{
  actorId:string;
  species:MineCreature;
  position:LocalPoint;
  startedMs:number;
}>;

/**
 * Particle stream in the original encounter-root frame. Supply bursts only for transitions
 * already confirmed by the encounter owner; remove vanished actors and expired events there.
 * Changes no damage, drops, inventory, collision or clock. Age is in host-clock milliseconds.
 */
export function projectDefeatFragments(bursts:readonly ConfirmedFragmentBurst[], nowMs:number):LegacyVisualInstance[] {
  const result:LegacyVisualInstance[]=[];
  if(!Number.isFinite(nowMs))return result;
  const seen=new Set<string>();
  for(const burst of bursts) {
    if(result.length>=224)break;
    if(!burst.actorId || seen.has(burst.actorId) || !Object.hasOwn(fragmentColors,burst.species) ||
       ![burst.startedMs,burst.position.x,burst.position.y,burst.position.z].every(Number.isFinite)) continue;
    seen.add(burst.actorId);
    const t=Math.max(0,(nowMs-burst.startedMs)/1000);
    if(t>=.85)continue;
    const spread=.10+t*.45, dy=Math.max(.025,.11+.48*t-.75*t*t), s=.10*(1-t/.85);
    for(let i=0;i<8;i++) {
      const angle=i*Math.PI/4;
      result.push({
        position:{x:burst.position.x+Math.cos(angle)*spread,y:burst.position.y+dy,z:burst.position.z+Math.sin(angle)*spread},
        yaw:angle+t*2,scale:{x:s,y:s*.75,z:s},colorSRGB:fragmentColors[burst.species],
      });
    }
  }
  return result;
}

/** Preserve native wheel and axle-marker instance pivots using accepted route chainage in metres. */
export function projectCartWheels(travelMetres:number) {
  if(!Number.isFinite(travelMetres))return [];
  const radius=.155, angle=-(travelMetres%(2*Math.PI*radius))/radius;
  return [-.365,.365].flatMap(z=>[-.5,.5].map(x=>({
    roller:{x,y:radius,z,rotationX:angle},
    fastener:{x:x+Math.sign(x)*.042,y:radius+.091*Math.cos(angle),z:z+.091*Math.sin(angle)},
  })));
}
