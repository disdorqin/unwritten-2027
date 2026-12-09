// Original snow-wing integrator, actual immutable terrain support grid.
 // Offline test entitlement only; never issue a network permission.
import { readFileSync, writeFileSync } from 'node:fs';
import { createSnowWingFlight, snowWingSpec } from '../../../src/shared/snow-wing.js';
import assert from 'node:assert/strict';
const base='assets-source/world-v4/alien/x04-garden-pillar-sanctuary';
const read=(f:string)=>JSON.parse(readFileSync(f,'utf8'));
const idx=read(base+'/index.json');
const grid=Array.from({length:257},()=>Array<number>(257).fill(NaN));
for(const f of idx.chunks){
 const c=read(base+'/'+f); for(const i of c.instances){
  if(!i.instanceId.startsWith('terrain-'))continue;
  const [,e,n]=i.instanceId.split('-').map(Number);
  const a=c.assets.find((a:any)=>a.assetId===i.assetId);
  const s=read(a.collision.uri);
  for(let j=0;j<=32;j++)for(let k=0;k<=32;k++){
   const x=e*32+j,y=n*32+k,z=s.heightsEN[j][k];
   if(Number.isFinite(grid[x][y]))assert.equal(grid[x][y],z);
   grid[x][y]=z;
  }
 }
}
function ground(e:number,n:number){
 if(e<0||e>512||n<0||n>512)return undefined;
 const x=Math.min(255,Math.floor(e/2)),y=Math.min(255,Math.floor(n/2)),u=e/2-x,v=n/2-y;
 const a=grid[x][y],b=grid[x+1][y],c=grid[x+1][y+1],d=grid[x][y+1];
 return u>=v?a+u*(b-a)+v*(c-b):a+v*(d-a)+u*(c-d);
}
const [east,north,height]=idx.r4GlideCandidate.edgeENH;
const path:number[][]=[[east,north,height]];
const wing=createSnowWingFlight(ground);
assert(!wing.launch({east,north,height,heading:Math.PI,speed:15,drop:20,claimed:false,pathClear:true}));
assert(wing.launch({east,north,height,heading:Math.PI,speed:15,drop:20,claimed:true,pathClear:true}));
let f=wing.snapshot()!;
for(let t=0;t<1200&&f.phase!=='landed';t++){
 f=wing.advance(1/60,{pitch:-.15,turn:0})!;
 path.push([f.east,f.north,f.height]);
}
console.log('touchdown',JSON.stringify(f));assert.equal(f.phase,'landed');assert.equal(f.touchdown,'soft');assert(f.north<180&&f.north>155);
assert(f.horizontalMetres>100);
const neutral=createSnowWingFlight(ground);
assert(neutral.launch({east,north,height,heading:Math.PI,speed:15,drop:20,claimed:true,pathClear:true}));
let n=neutral.snapshot()!;
for(let t=0;t<1200&&n.phase!=='landed';t++)n=neutral.advance(1/60,{pitch:0,turn:0})!;
assert.equal(n.phase,'landed');assert(n.north<155,'neutral pitch must not be reported as the road landing');
writeFileSync(base+'/r5-glide-integrator.json',JSON.stringify({testOnly:true,spec:snowWingSpec,path,touchdown:f,source:'original snow-wing.ts; actual original terrain triangles from independent support grid; open gate fixture, no permissions',flightStartSpeed:15,controls:{pitch:-.15,turn:0},rejectedNeutralPitchControl:{reason:'misses original flat return road',touchdown:n,controls:{pitch:0,turn:0}}},null,2)+'\n');
console.log('PASS original snow-wing integrator',f.horizontalMetres,f.elapsed,f.east,f.north,f.height,path.length);
