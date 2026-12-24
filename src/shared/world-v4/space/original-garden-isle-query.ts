/** Exact original Goal-B floating isle support, renderer-free. The same
 * formulas now serve the legacy owner and verified client support package. */
type Point={east:number;north:number};
type Island=Readonly<Point&{top:number;underside:number;radius:number;segments:number}>;
export type OriginalGardenIsleProfile=Readonly<{
 islands:readonly Island[];reachable:Island;stairEnd:Point;stairStart:Point;treadWidth:number;routeLength:number;treadCount:number;
 supportedStartHeight:number;rise:number;sideEast:number;sideNorth:number;landingEnd:Point;bridgeLength:number;
 launchDx:number;launchDn:number;launchStart:number;launchEnd:number;launchHalf:number;
 pierBounds:readonly Readonly<Point&{bottom:number;top:number}>[];
}>;
export type GardenSupport=Readonly<{height:number;kind:'island-top'|'stair'|'landing'|'launch-platform'}>;
const fullTurn=Math.PI*2;
function inTopDisk(island: Island, east: number, north: number, margin = 0) {
  const dx = east - island.east;
  const dz = -north + island.north;
  if (Math.hypot(dx, dz) > island.radius - margin) return false;
  const angle = Math.atan2(dz, dx);
  const sector = fullTurn / island.segments;
  const normalized = ((angle % sector) + sector) % sector - sector / 2;
  const polygonApothem = island.radius * Math.cos(sector / 2);
  return Math.hypot(dx, dz) * Math.cos(normalized) <= polygonApothem - margin;
}

export function createOriginalGardenIsleQuery(profile:OriginalGardenIsleProfile,terrainSupport:(east:number,north:number)=>number|undefined){
 const {islands,reachable,stairEnd,stairStart,treadWidth,routeLength,treadCount,supportedStartHeight,rise,sideEast,sideNorth,landingEnd,bridgeLength,launchDx,launchDn,launchStart,launchEnd,launchHalf,pierBounds}=profile;
  function launchLocal(east:number,north:number){
    const dx=east-reachable.east,dn=north-reachable.north;
    return {along:dx*launchDx+dn*launchDn,lateral:dx*launchDn-dn*launchDx};
  }
  function landingLocal(east:number,north:number){
    const dx=east-stairEnd.east,dn=north-stairEnd.north;
    return {along:(dx*(landingEnd.east-stairEnd.east)+dn*(landingEnd.north-stairEnd.north))/bridgeLength,
      lateral:dx*sideEast+dn*sideNorth};
  }
  function landingSupportAt(east:number,north:number):GardenSupport|undefined{
    const p=landingLocal(east,north);
    return p.along>=-.06&&p.along<=bridgeLength+.06&&Math.abs(p.lateral)<=treadWidth/2-.28?{height:reachable.top,kind:'landing'}:undefined;
  }
  function launchSupportAt(east:number,north:number):GardenSupport|undefined{
    const p=launchLocal(east,north);
    return p.along>=launchStart&&p.along<=launchEnd&&Math.abs(p.lateral)<=launchHalf-.28?{height:reachable.top,kind:'launch-platform'}:undefined;
  }

  function stairSupportAt(east: number, north: number): GardenSupport | undefined {
    const dx = stairEnd.east - stairStart.east;
    const dn = stairEnd.north - stairStart.north;
    const lengthSquared = dx * dx + dn * dn;
    const rawT=((east-stairStart.east)*dx+(north-stairStart.north)*dn)/lengthSquared;
    if(rawT < -.025/routeLength || rawT > 1+.025/routeLength)return undefined;
    const t=Math.max(0,Math.min(1,rawT));
    const nearestEast = stairStart.east + dx * t;
    const nearestNorth = stairStart.north + dn * t;
    if (Math.hypot(east - nearestEast, north - nearestNorth) > treadWidth / 2 - .12) return undefined;
    const index = Math.min(treadCount - 1, Math.max(0, Math.floor(t * treadCount)));
    const terrain = terrainSupport(nearestEast, nearestNorth);
    if (terrain === undefined || !Number.isFinite(terrain)) return undefined;
    const height = supportedStartHeight + rise * (index + 1);
    return { height, kind: 'stair' };
  }

  function supportAt(east: number, north: number): GardenSupport | undefined {
    if (![east, north].every(Number.isFinite)) return undefined;
    if (inTopDisk(reachable, east, north, .32)) return { height: reachable.top, kind: 'island-top' };
    return landingSupportAt(east,north)??launchSupportAt(east,north)??stairSupportAt(east, north);
  }

  function surfaceAt(east: number, north: number, feet: number): GardenSupport | undefined {
    if (!Number.isFinite(feet)) return undefined;
    let support = supportAt(east, north);
    if (support?.kind === 'island-top') {
      if (feet >= reachable.top - .05 && Math.abs(feet - reachable.top) <= .55) return support;
      support = landingSupportAt(east,north)??stairSupportAt(east, north);
    }
    if (!support || Math.abs(feet - support.height) > (support.kind === 'stair' ? .18+1e-6 : .55)) return undefined;
    return support;
  }

  function blocked(east: number, north: number, feet: number, bodyHeight = 1.8, radius = .28) {
    if (![east, north, feet, bodyHeight, radius].every(Number.isFinite) || bodyHeight <= 0 || radius < 0) return true;
    if(pierBounds.some(p=>feet<p.top&&feet+bodyHeight>p.bottom&&Math.hypot(east-p.east,north-p.north)<=.58+radius))return true;
    const departure=launchLocal(east,north),landing=landingLocal(east,north);
    // Rails have tangible shoulder bounds. Central approach remains clear.
    if(feet<reachable.top+1.04&&feet+bodyHeight>reachable.top &&
      ((departure.along>=12&&departure.along<=18.95&&Math.abs(Math.abs(departure.lateral)-1.58)<=radius+.06) ||
      (landing.along>=0&&landing.along<=bridgeLength&&Math.abs(Math.abs(landing.lateral)-1.50)<=radius+.06)))return true;
    if(feet<reachable.top-.12&&feet+bodyHeight>reachable.top-.24&&
      departure.along>=launchStart-radius&&departure.along<=launchEnd+radius&&Math.abs(departure.lateral)<=launchHalf+radius)return true;
    const support=surfaceAt(east,north,feet);
    if(support?.kind==='stair'){
      const dx=east-stairStart.east,dn=north-stairStart.north,lateral=dx*sideEast+dn*sideNorth;
      if(Math.abs(Math.abs(lateral)-1.50)<=radius+.06)return true;
      // Stairs now finish before the rock; no blanket collision exemption.
    }
    const overlapsRock = (island: Island) => {
      if (feet >= island.top || feet + bodyHeight <= island.underside) return false;
      const vertical = Math.max(0, Math.min(1, (Math.max(feet, island.underside) - island.underside) /
        (island.top - island.underside)));
      const rockRadius = island.radius * (.24 + .76 * vertical);
      return Math.hypot(east - island.east, north - island.north) <= rockRadius + radius;
    };
    return islands.some(overlapsRock);
  }

 return {supportAt,surfaceAt,blocked};
}
