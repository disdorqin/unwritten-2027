/** Mutually exclusive variant of the frozen front-ridge S, using the
 * original connector builder. No new ownership or transport authority. */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {Group} from 'three';
import {createTerrainGrid,worldBounds} from '../../voxel-tavern/town-blockout/terrain.ts';
import {mountWestCraterRoad} from '../../voxel-tavern/town-blockout/town-za22-crater-road.ts';
import {createTownRailway} from '../../voxel-tavern/town-blockout/town-railway.ts';
import {buildCraterRailExtension} from '../../voxel-tavern/town-blockout/town-crater-rail-extension.ts';
import {mountProductionRidge} from '../../voxel-tavern/town-blockout/town-d-r30-production-ridge.ts';
import {frontRidgeR30Bounds as B} from '../../voxel-tavern/town-blockout/town-d-r30-front-ridge.ts';
const root='/models/world-v4/legacy/original-front-ridge-connector-r2',dir='public'+root,write=process.argv.includes('--write');
const sha=b=>createHash('sha256').update(b).digest('hex');
const save=(name,b)=>{if(write){mkdirSync(dir,{recursive:true});writeFileSync(dir+'/'+name,b)}else assert.deepEqual(readFileSync(dir+'/'+name),b);return {uri:root+'/'+name,sha256:sha(b),bytes:b.length}};
const base=readFileSync('public/models/world-v4/legacy/front-ridge-source-grid-r1.bin');
assert.equal(sha(base),'922d82cfccb2eb37440a3048e7647a4f5f461c5e56bfc65b08d447504ee27503');
const grid=createTerrainGrid(),rail=createTownRailway(grid,()=>0),west=mountWestCraterRoad(worldBounds.depth,n=>grid.groundHeightAt(0,n)),branch=buildCraterRailExtension(grid,west,rail.route.points);
const ridge=mountProductionRidge(new Group(),grid,{loop:rail.route.points,branch:branch.samples,rearConnectorCandidate:true});
try{
 const a=ridge.connectorAudit;
 assert(ridge.rearConnected&&a&&a.frozen===0&&a.oldMax===0&&a.roadMax<=8.00001&&a.cable.groundHits===0);
 assert(!ridge.transportReady&&!ridge.cloudSeam.domainReady);
 const W=B.east-B.west+1,H=B.north-B.south+1,C=W-1,R=H-1,head=32,mask=head+W*H*4;
 const out=Buffer.from(base);let changed=0,exactChanged=0,maxChange=0,owned=0,samples=0,blocked=0,maxSurfaceError=0;
 for(let n=0;n<H;n++)for(let e=0;e<W;e++){
  const k=head+(n*W+e)*4,h=ridge.field.vertexAt(B.west+e,B.south+n),delta=Math.abs(h-base.readFloatLE(k));
  if(delta>1e-5)changed++;if(delta>0)exactChanged++;maxChange=Math.max(maxChange,delta);out.writeFloatLE(h,k);
 }
 assert.equal(changed,a.changed);assert.equal(maxChange,a.maxChange);
 for(let n=0;n<R;n++)for(let e=0;e<C;e++){
  const k=n*C+e,had=!!(base[mask+(k>>3)]&(1<<(k&7))),owns=ridge.ownsCell(B.west+e,B.south+n);
  assert.equal(owns,had);if(owns)owned++;
 }
 assert.equal(owned,229581);assert.deepEqual(out.subarray(mask),base.subarray(mask));
 const frozen=JSON.parse(readFileSync('assets-source/world-v4/legacy/q1/q1-ridge-route-capture.json'));
 const originalRoads=ridge.roads.filter((_,i)=>i!==2);
 for(const [i,r] of originalRoads.entries())assert.deepEqual(r.route.map(({east,north,height,cum})=>({east,north,height,distance:cum})),frozen.roads[i].points);
 const connector=ridge.roads[2].route;
 for(let i=1;i<connector.length;i++){
  const a=connector[i-1],b=connector[i],de=b.east-a.east,dn=b.north-a.north,d=Math.hypot(de,dn),steps=Math.ceil(d/.25);
  for(let j=0;j<=steps;j++)for(const off of [-1.25,0,1.25]){
   const e=a.east+de*j/steps-dn/d*off,n=a.north+dn*j/steps+de/d*off,y=ridge.field.heightAt(e,n),h=ridge.heightAt(e,n);
   assert(Number.isFinite(y)&&Number.isFinite(h),'unowned connector foot');
   maxSurfaceError=Math.max(maxSurfaceError,Math.abs(y-h));samples++;
   if(ridge.blocked(e,n,h,.27))blocked++;
  }
 }
 assert.equal(blocked,0);assert.equal(maxSurfaceError,0);
 const support=save('support.bin',out),paths=['tools/voxel-tavern/town-blockout/town-d-r30-production-ridge.ts','tools/voxel-tavern/town-blockout/town-d-r30-rear-connector.ts','tools/voxel-tavern/town-blockout/town-d-r30-upper-roadbed.ts','LICENSE'];
 const review=save('support-review.json',Buffer.from(JSON.stringify({schemaVersion:1,selectionId:'original-front-ridge-connector-r2',candidateOnly:true,mountAllowed:false,entryAllowed:false,authority:'none',baseSupportSha256:sha(base),support,sources:paths.map(path=>({path,gitBlob:execFileSync('git',['hash-object',path],{encoding:'utf8'}).trim()})),owned,changed,exactChanged,maxChange,samples,blocked,maxSurfaceError,audit:a,connector,originalRoutesUnchanged:true,sourceRearConnected:true,productionRearConnected:false,transportReady:false,domainReady:false})+'\n'));
 console.log(JSON.stringify({support,review,owned,changed,exactChanged,maxChange,samples,blocked,maxSurfaceError,audit:a}));
}finally{ridge.dispose()}
