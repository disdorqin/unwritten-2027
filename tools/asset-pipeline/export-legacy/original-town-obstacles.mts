/** Exact body-only companion to the recovered town district and street visuals.
 * Do not extract support, heights of floors, or collision from GLB bounds. */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import {Group} from 'three';
import {createTerrainGrid} from '../../voxel-tavern/town-blockout/terrain';
import {createTownRailway} from '../../voxel-tavern/town-blockout/town-railway';
import {buildPineCamp} from '../../voxel-tavern/town-blockout/town-pine-camp';
import {addScenery} from '../../voxel-tavern/town-blockout/scenery';
import {addDistrictHousing} from '../../voxel-tavern/town-blockout/district-layout';
import {addStreetscape} from '../../voxel-tavern/town-blockout/streetscape';
import {extensionRoadClearance} from '../../voxel-tavern/town-blockout/town-extension';

const grid=createTerrainGrid(),rail=createTownRailway(grid,()=>0),pine=buildPineCamp(grid),root=new Group();
const scenery=addScenery(root,grid,pine.keepClear);
const district=addDistrictHousing(root,grid,scenery.placementBlocked,rail.keepClear);
const keep=(e:number,n:number,r:number)=>district.keepClear(e,n,r)||extensionRoadClearance(e,n,r)||pine.keepClear(e,n,r);
const streets=addStreetscape(root,grid,keep);
const pin=(name:string)=>JSON.parse(readFileSync('src/shared/'+name+'-pin.json','utf8'));
const vHousing=pin('original-town-housing'),vStreet=pin('original-town-streetscape'),
  east=pin('original-clocktower-east-lanterns') as {posts:Array<{east:number;north:number;ground:number;radius:number}>};
assert.equal(district.count,vHousing.homes);
assert.equal(streets.count,vStreet.props);
const houses=district.siteBlockingRects.map((rects,i)=>{
  const s=district.sites[i]!;
  return {at:[s.x,s.n,grid.heightAt(s.x,s.n)],
    walls:rects.map(r=>[r.e0,r.n0,r.e1,r.n1])};
});
const isEast=(x:number,n:number,radius:number)=>east.posts.some(p=>p.east===x&&p.north===n&&p.radius===radius);
assert.equal(streets.bodyBlockingCircles.filter(r=>isEast(r.x,r.n,r.radius)).length,east.posts.length);
const street=streets.bodyBlockingCircles.filter(r=>!isEast(r.x,r.n,r.radius))
  .map(r=>[r.x,r.n,r.radius,grid.heightAt(r.x,r.n)]);
// Scope packing for the old town. Refuse source changes that would require
// crossing the mounted 650m town/mountain boundary or the west seam.
for(const r of houses.flatMap(h=>h.walls))assert(r[0]!>.27&&r[3]!<649.73);
for(const [e,n,r] of street)assert(e!-r!-.26>0&&n!+r!+.26<650);
const data={schema:1,frame:'world-e-n-h',scope:'town-outdoor-body-only',
  visuals:{housing:vHousing.sha256,streets:vStreet.sha256},houses,street};
const bytes=Buffer.from(JSON.stringify(data)+'\n');
const result={uri:'/models/world-v4/legacy/original-town-obstacles-r1.json',
  sha256:createHash('sha256').update(bytes).digest('hex'),bytes:bytes.length,houses:houses.length,
  walls:houses.reduce((n,h)=>n+h.walls.length,0),street:street.length,ownedEast:east.posts.length};
const path='public'+result.uri,metadata='src/shared/original-town-obstacles-pin.json';
if(process.argv.includes('--write')){
  writeFileSync(path,bytes,{flag:'wx'});
  writeFileSync(metadata,JSON.stringify(result,null,2)+'\n',{flag:'wx'});
}else{
  assert.deepEqual(readFileSync(path),bytes);
  assert.deepEqual(JSON.parse(readFileSync(metadata,'utf8')),result);
}
console.log(JSON.stringify(result));
