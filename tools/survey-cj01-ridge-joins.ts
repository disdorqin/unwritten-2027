/** One finite endpoint re-selection against the actual production ridge.
 * No terrain changes or graph search. Reject over-budget/too steep joins. */
import {Group} from 'three';
import {createTerrainGrid,worldBounds} from './voxel-tavern/town-blockout/terrain';
import {mountWestCraterRoad} from './voxel-tavern/town-blockout/town-za22-crater-road';
import {createTownRailway} from './voxel-tavern/town-blockout/town-railway';
import {buildCraterRailExtension} from './voxel-tavern/town-blockout/town-crater-rail-extension';
import {mountProductionRidge} from './voxel-tavern/town-blockout/town-d-r30-production-ridge';
const grid=createTerrainGrid(),west=mountWestCraterRoad(worldBounds.depth,n=>grid.groundHeightAt(0,n)),rail=createTownRailway(grid,()=>0),branch=buildCraterRailExtension(grid,west,rail.route.points);
const ridge=mountProductionRidge(new Group(),grid,{loop:rail.route.points,branch:branch.samples});
const sample=(route:typeof ridge.roads[number]['route'])=>route.filter((p,i)=>i===0||i===route.length-1||Math.floor(p.cum/8)>Math.floor(route[i-1]!.cum/8));
const starts=sample(ridge.roads[2]!.route),ends=[...sample(ridge.roads[0]!.route),...sample(ridge.roads[1]!.route)];
let pairs=0,gradePairs=0,stairPairs=0;
const rows:{from:typeof starts[number];to:typeof ends[number];length:number;grade:number;maxCut:number;maxFill:number;protectedCount:number;cost:number}[]=[];
const stairRows:typeof rows=[];
for(const from of starts)for(const to of ends){
 pairs++;
 const dx=to.east-from.east,dn=to.north-from.north,dh=to.height-from.height,length=Math.hypot(dx,dn),grade=Math.abs(dh)/length;
 if(length<12||length>700||grade>.48)continue;
 if(grade<=.12)gradePairs++;else stairPairs++;
 let maxCut=0,maxFill=0,protectedCount=0;
 const count=Math.ceil(length/2);
 for(let k=0;k<=count;k++)for(const off of [-1.25,0,1.25]){
  const t=k/count,e=from.east+t*dx-dn/length*off,n=from.north+t*dn+dx/length*off,h=from.height+t*dh;
  const ground=ridge.field.heightAt(e,n);
  if(ground===undefined||ridge.ownership.distance(e,n)<=0){protectedCount++;continue;}
  maxCut=Math.max(maxCut,ground-h);maxFill=Math.max(maxFill,h-ground);
 }
 const row={from,to,length,grade,maxCut,maxFill,protectedCount,cost:Math.max(maxCut,maxFill)+length/1000};
 (grade<=.12?rows:stairRows).push(row);
}
const sort=(a:typeof rows[number],b:typeof rows[number])=>a.protectedCount-b.protectedCount||a.cost-b.cost;
console.log(JSON.stringify({pairs,gradePairs,stairPairs,ramp:rows.sort(sort).slice(0,5),stairs:stairRows.sort(sort).slice(0,5)},null,2));
ridge.dispose();
