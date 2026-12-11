// Mounted source geometry regression; not an ordinary browser/visitor receipt.
// node --import tsx tools/verification/f2-west-panel-escape.mjs
import assert from 'node:assert/strict';
import {createTerrainGrid,worldBounds} from '../../tools/voxel-tavern/town-blockout/terrain';
import {ar30SurfacePort} from '../../tools/voxel-tavern/town-blockout/town-a-r30-surface-port';
import {mountWestCraterRoad} from '../../tools/voxel-tavern/town-blockout/town-za22-crater-road';
import {createTownRailway} from '../../tools/voxel-tavern/town-blockout/town-railway';
import {buildCraterRailExtension} from '../../tools/voxel-tavern/town-blockout/town-crater-rail-extension';
import {createMountedPresenceWestWalk} from '../../tools/voxel-tavern/town-blockout/mounted-presence-west-walk';
const grid=createTerrainGrid(),port=ar30SurfacePort(),road=mountWestCraterRoad(worldBounds.depth,n=>grid.groundHeightAt(0,n),{unifiedStory:port.story}), rail=buildCraterRailExtension(grid,road,createTownRailway(grid,()=>0).route.points), assembly=port.attach(road,rail);
try {
 const west=createMountedPresenceWestWalk({road,groups:[road.group,rail.group],assembly,groundAt:road.heightAt,readyAt:road.terrainReadyAt});
 const foot=(east,north)=>{const h=road.heightAt(east,north);assert.notEqual(h,undefined);const height=west.floorAt({east,north,height:h});assert.notEqual(height,undefined);return {east,north,height};};
 const x=road.lip.east+1, ends=[x-1.875,x+1.875];
 for(const n of [156,162])for(const e of ends) {
  const other=ends.find(v=>v!==e), points=[[e,n],[e,159],[other,159],[other,n]];
  let prev=foot(e,n), count=0;
  for(const [toE,toN] of points.slice(1)){const a=prev,len=Math.ceil(Math.hypot(toE-a.east,toN-a.north)/.125);for(let j=1;j<=len;j++){const b=foot(a.east+(toE-a.east)*j/len,a.north+(toN-a.north)*j/len);assert.ok(west.supportsStep(prev,b)&&west.supportsStep(b,prev),JSON.stringify({prev,b}));prev=b;count++;}}
  assert.ok(road.fenceBlocks(x,n,road.lip.height,.27));console.log({e,n,count});
 }
}finally{assembly.dispose();}
