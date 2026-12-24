import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {Group} from 'three';
import {createTerrainGrid,layout} from '../../tools/voxel-tavern/town-blockout/terrain';
import {createTownRailway} from '../../tools/voxel-tavern/town-blockout/town-railway';
import {buildPineCamp} from '../../tools/voxel-tavern/town-blockout/town-pine-camp';
import {addScenery} from '../../tools/voxel-tavern/town-blockout/scenery';
import {addDistrictHousing} from '../../tools/voxel-tavern/town-blockout/district-layout';
import {addStreetscape} from '../../tools/voxel-tavern/town-blockout/streetscape';
import {extensionRoadClearance} from '../../tools/voxel-tavern/town-blockout/town-extension';
import {SupportIndex} from '../../src/client/engine/physics/support';
import {prepareLegacyTownTerrainSamples} from '../../src/client/engine/physics/legacy-town-terrain';
import {createOriginalTownObstacleLeases,loadOriginalTownObstacles,prepareOriginalTownObstacles} from '../../src/client/engine/world/original-town-obstacles';
import {clocktowerLanternPosts} from '../../src/client/engine/world/original-clocktower-lanterns';
import pin from '../../src/shared/original-town-obstacles-pin.json';

test('same authority districts/streets and exact terrain grid agree with client across real wall/circle boundaries and air',async()=>{
  const read=readFileSync('public'+pin.uri);
  const data=await loadOriginalTownObstacles(async uri=>{
    assert.equal(uri,pin.uri+'?v='+pin.sha256);
    return Uint8Array.from(read).buffer;
  });
  await assert.rejects(()=>loadOriginalTownObstacles(async()=>{
    const corrupt=Uint8Array.from(read);corrupt[20]=corrupt[20]!^1;return corrupt.buffer;
  }),/digest/);
  const grid=createTerrainGrid(),rail=createTownRailway(grid,()=>0),pine=buildPineCamp(grid),root=new Group();
  const scenery=addScenery(root,grid,pine.keepClear);
  const districts=addDistrictHousing(root,grid,scenery.placementBlocked,rail.keepClear);
  const streets=addStreetscape(root,grid,(e,n,r)=>districts.keepClear(e,n,r)||extensionRoadClearance(e,n,r)||pine.keepClear(e,n,r));
  const support=new SupportIndex(),east=clocktowerLanternPosts.map(p=>support.registerSurface(p));
  const prepared=await prepareLegacyTownTerrainSamples();
  const clientGrid=createTerrainGrid({samples:prepared.samples});
  const lease=createOriginalTownObstacleLeases(support,data,clientGrid.heightAt);
  assert.throws(()=>prepareOriginalTownObstacles(data,(e,n)=>grid.heightAt(e,n)+.001),/datum/);
  lease.sync(true,true);lease.sync(true,true);
  assert.equal(support.diagnostics.analyticSurfaces,pin.houses+pin.street+pin.ownedEast);
  const threshold=1e-7,q=(east:number,north:number,dy=0,domainId='town')=>({east,north,standH:grid.heightAt(east,north)+dy,radius:.27,domainId});
  let samples=0;
  const check=(e:number,n:number)=>{
    const server=districts.blocked(e,n)||streets.blocked(e,n);
    for(const height of [0,1.36]){
      assert.equal(!!support.bodyBlockingSurfaces(q(e,n,height)).length,server,'movement boundary '+e+','+n+' @'+height);
      assert.equal(support.bodyBlockingSurfaces(q(e,n,height,'underground/warrior-city')).length,0);
      assert.equal(support.query({east:e,north:n,heightH:grid.heightAt(e,n)+5,maxDrop:10,domainId:'town'}),null,
        'body mask cannot certify ground or roof');
      samples++;
    }
  };
  for(const {walls} of data.houses)for(const [w,s,e,n] of walls){
    check((w+e)/2,(s+n)/2);
    for(const d of [-threshold,0,threshold]){
      check(w-.27+d,(s+n)/2);check(e+.27+d,(s+n)/2);
      check((w+e)/2,s-.27+d);check((w+e)/2,n+.27+d);
    }
  }
  for(const {x,n,radius} of streets.bodyBlockingCircles){
    check(x,n);
    for(const d of [-threshold,0,threshold]){
      check(x-radius-.26+d,n);check(x+radius+.26+d,n);
      check(x,n-radius-.26+d);check(x,n+radius+.26+d);
    }
  }
  const [spawnE,spawnN]=layout.plaza.spawn;check(spawnE!,spawnN!);
  assert.equal(support.bodyBlockingSurfaces(q(spawnE!,spawnN!)).length,0);
  assert(samples>=12000);
  lease.sync(false,true);assert.equal(support.diagnostics.analyticSurfaces,pin.street+pin.ownedEast);
  lease.dispose();for(const r of east)r();
  assert.equal(support.diagnostics.analyticSurfaces,0);
});
