import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {readFileSync} from 'node:fs';
import {originalCraterTurnoutAlignment as align} from '../../../tools/voxel-tavern/town-blockout/original-crater-turnout-alignment.ts';
// Optional source root permits testing a scoped worktree against its actual original world builder.
const root=process.env.F1_ORIGINAL_ROOT||process.cwd();
const {createTerrainGrid,worldBounds}=await import(pathToFileURL(root+'/tools/voxel-tavern/town-blockout/terrain.ts').href);
const {mountWestCraterRoad}=await import(pathToFileURL(root+'/tools/voxel-tavern/town-blockout/town-za22-crater-road.ts').href);
const {buildCraterRailExtension}=await import(pathToFileURL(root+'/tools/voxel-tavern/town-blockout/town-crater-rail-extension.ts').href);
const {createTownRailway}=await import(pathToFileURL(root+'/tools/voxel-tavern/town-blockout/town-railway.ts').href);
const grid=createTerrainGrid(),road=mountWestCraterRoad(worldBounds.depth,(n:number)=>grid.groundHeightAt(0,n));
const source=buildCraterRailExtension(grid,road,createTownRailway(grid,()=>0).route.points).samples;
const plan=JSON.parse(readFileSync('assets-source/world-v4/legacy/q1/crater/turnout-r2/route.json','utf8'));
const violations=(p:typeof source)=>p.slice(1).filter((b:any,i:number)=>Math.abs(b.y-p[i].y)/Math.hypot(b.east-p[i].east,b.north-p[i].north)>.12).length;
const result=align(source,plan);assert.equal(violations(source),46);assert.equal(violations(result.points),0);
assert.deepEqual(result.points.slice(-450),source.slice(150));assert(result.minRadius>=22);assert(result.maxGrade<=.12);
const broken=structuredClone(plan);broken.points.at(-1).y+=.01;assert.throws(()=>align(source,broken),/gap/);
const slope=structuredClone(plan);slope.points[10].y+=5;assert.throws(()=>align(source,slope),/grade/);
console.log(JSON.stringify({oldGradeViolations:violations(source),newGradeViolations:0,originalTailPoints:450,points:result.points.length,maxGrade:result.maxGrade,minRadius:result.minRadius}));
