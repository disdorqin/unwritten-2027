import {readFileSync} from 'node:fs';
import {buildBR30NativeRoute} from '../verify-b-r30-native-route';
import {createTerrainGrid,worldBounds} from '../voxel-tavern/town-blockout/terrain';
import {ar30SurfacePort} from '../voxel-tavern/town-blockout/town-a-r30-surface-port';
import {mountWestCraterRoad,craterWestSurvey} from '../voxel-tavern/town-blockout/town-za22-crater-road';
import {buildCraterRailExtension} from '../voxel-tavern/town-blockout/town-crater-rail-extension';
import {createTownRailway} from '../voxel-tavern/town-blockout/town-railway';
import {mountWestMountainGround,westMountainTrackProtection} from '../voxel-tavern/town-blockout/town-night-a-summit-west-ground';
import {createMountedPresenceWestWalk} from '../voxel-tavern/town-blockout/mounted-presence-west-walk';
import {createOriginalFirstShaftSupport} from '../../src/client/engine/physics/original-first-shaft';
const r=buildBR30NativeRoute(),grid=createTerrainGrid(),port=ar30SurfacePort();
const road=mountWestCraterRoad(worldBounds.depth,n=>grid.groundHeightAt(0,n),{unifiedStory:port.story});
const rail=createTownRailway(grid,()=>0),branch=buildCraterRailExtension(grid,road,rail.route.points);
const mountain=mountWestMountainGround(road.heightAt,{west:craterWestSurvey.west,east:0,south:road.terrainBoundary.renderNorth,north:worldBounds.depth},westMountainTrackProtection([branch.samples,branch.narrowSamples,branch.sidingSamples]));
const g=(e:number,n:number)=>mountain.heightAt(e,n)??road.heightAt(e,n);
const w=createMountedPresenceWestWalk({road,assembly:port.attach(road,branch),groups:[road.group,branch.group],groundAt:g,readyAt:(e,n)=>road.terrainReadyAt(e,n)||mountain.readyAt(e,n)});
const s=createOriginalFirstShaftSupport(JSON.parse(readFileSync('public/models/world-v4/legacy/original-first-shaft-r1/support-r1.json','utf8')),'shaft');
type P={east:number;north:number;height:number};
function check(a:P,b:P){const count=Math.max(1,Math.ceil(Math.hypot(b.east-a.east,b.north-a.north)/.08));let last=a;
 for(let i=1;i<=count;i++){const t=i/count,east=a.east+(b.east-a.east)*t,north=a.north+(b.north-a.north)*t,height=w.floorAt({east,north,height:last.height},last.height);if(height===undefined)return {bad:{east,north,last},i,count};const next={east,north,height};if(!w.supportsStep(last,next))return {bad:{east,north,last},i,count};last=next}return {count,last};}
const via={east:-134.8617581591962,north:190.2290909090909,height:r.floor.height};
const direct=check(r.floor,s.winch),legs=[check(r.floor,via),check(via,s.winch)];
if(legs.some(l=>l.bad)||!s.supportsWinch(s.winch)||!w.supports(s.winch))throw Error('original route/handle unavailable');
let tested=0;for(const de of [-.15,0,.15])for(const dn of [-.15,0,.15]){
 const p={...via,east:via.east+de,north:via.north+dn};
 if(check(r.floor,p).bad||check(p,s.winch).bad)throw Error('approach tolerance regression');
 tested++;
}
console.log(JSON.stringify({scope:'geometry only, not player or night authority',floor:r.floor,via,winch:s.winch,direct,legs,toleranceSamples:tested,departures:s.approaches.filter(p=>s.supportsDeparture(p)).length}));
