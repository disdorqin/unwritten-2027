/** Derive exact upper landing S only from the frozen source cut GLB and
 * original surveyed headframe. No resampling and no transport grant. */
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {createTerrainGrid,worldBounds} from '../../voxel-tavern/town-blockout/terrain.ts';
import {ar30SurfacePort} from '../../voxel-tavern/town-blockout/town-a-r30-surface-port.ts';
import {mountWestCraterRoad} from '../../voxel-tavern/town-blockout/town-za22-crater-road.ts';
import {buildCraterRailExtension} from '../../voxel-tavern/town-blockout/town-crater-rail-extension.ts';
import {surveyBR30ReturnHeadframe} from '../../voxel-tavern/town-blockout/town-b-r30-return-headframe.ts';
const sha=b=>createHash('sha256').update(b).digest('hex'),root='public/models/world-v4/legacy/original-return-r1/';
const manifestBytes=readFileSync(root+'manifest.json');
assert.equal(sha(manifestBytes),'ea468e1f3a29922e0ae76f16868bf1d4158cb85eafcd9fe75a84140063c506a9');
const manifest=JSON.parse(manifestBytes),pin=manifest.assets.find(a=>a.id==='surface-cut'),raw=readFileSync('public'+pin.uri);
assert.equal(sha(raw),pin.sha256);assert.equal(raw.length,pin.bytes);
for(const [p,h] of Object.entries(manifest.source))assert.equal(execFileSync('git',['hash-object',p],{encoding:'utf8'}).trim(),h);
const grid=createTerrainGrid(),port=ar30SurfacePort(),road=mountWestCraterRoad(worldBounds.depth,n=>grid.groundHeightAt(0,n),{unifiedStory:port.story}),rail=buildCraterRailExtension(grid,road),assembly=port.attach(road,rail);
try{
 const survey=surveyBR30ReturnHeadframe(road);
 assert.deepEqual(survey.axis,manifest.geometry.axis);assert.deepEqual(survey.approach,manifest.geometry.upper);
 const {axis,approach,bend}=survey,scope={west:Math.min(axis.east,bend.east)-3,east:Math.max(axis.east,bend.east)+3,south:Math.min(axis.north,bend.north)-3,north:Math.max(axis.north,bend.north)+3};
 const size=raw.readUInt32LE(12),j=JSON.parse(raw.subarray(20,20+size)),bin=raw.subarray(28+size),node=j.nodes[1],m=node.matrix,pr=j.meshes[node.mesh].primitives[0],acc=j.accessors[pr.attributes.POSITION],view=j.bufferViews[acc.bufferView];
 assert.equal(acc.componentType,5126);assert.equal(acc.type,'VEC3');assert.equal(pr.indices,undefined);assert.equal(acc.count%3,0);assert.equal(view.byteStride??12,12);
 const vertices=[],triangles=[],start=(view.byteOffset??0)+(acc.byteOffset??0);
 const pos=i=>{const x=bin.readFloatLE(start+i*12),y=bin.readFloatLE(start+i*12+4),z=bin.readFloatLE(start+i*12+8);return [m[0]*x+m[4]*y+m[8]*z+m[12],-(m[2]*x+m[6]*y+m[10]*z+m[14]),m[1]*x+m[5]*y+m[9]*z+m[13]]};
 for(let i=0;i<acc.count;i+=3){
  const points=[pos(i),pos(i+1),pos(i+2)];
  if(Math.min(...points.map(p=>p[0]))>scope.east||Math.max(...points.map(p=>p[0]))<scope.west||Math.min(...points.map(p=>p[1]))>scope.north||Math.max(...points.map(p=>p[1]))<scope.south)continue;
  const a=vertices.length;vertices.push(...points);triangles.push([a,a+1,a+2]);
 }
 const data={schemaVersion:1,candidateOnly:true,mountAllowed:false,entryAllowed:false,authority:'none',manifestSha256:sha(manifestBytes),surfaceSha256:pin.sha256,scope,axis,approach,bend,yaw:survey.yaw,apertureSide:survey.apertureSide,worldBoxes:manifest.geometry.worldBoxes,vertices,triangles};
 const bytes=Buffer.from(JSON.stringify(data)+'\n'),path=root+'upper-support-r1.json';
 if(process.argv.includes('--build')){assert(!existsSync(path));writeFileSync(path,bytes)}else assert.deepEqual(readFileSync(path),bytes);
 console.log(JSON.stringify({sha256:sha(bytes),bytes:bytes.length,triangles:triangles.length,vertices:vertices.length,scope,approach,bend}));
}finally{assembly.dispose()}
