/** Exact source mesh S for the old first well; no entry grant. */
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {Group} from 'three';
import {createTerrainGrid,worldBounds} from '../../voxel-tavern/town-blockout/terrain.ts';
import {ar30SurfacePort} from '../../voxel-tavern/town-blockout/town-a-r30-surface-port.ts';
import {mountWestCraterRoad} from '../../voxel-tavern/town-blockout/town-za22-crater-road.ts';
import {buildCraterRailExtension} from '../../voxel-tavern/town-blockout/town-crater-rail-extension.ts';
import {mountUndergroundDomainHost} from '../../voxel-tavern/town-blockout/underground-domain-host.ts';
const sha=b=>createHash('sha256').update(b).digest('hex'),root='public/models/world-v4/legacy/original-first-shaft-r1/';
const manifestBytes=readFileSync(root+'manifest.json'),returnBytes=readFileSync('public/models/world-v4/legacy/original-return-r1/manifest.json');
assert.equal(sha(manifestBytes),'9473ea4028a9e0e2cbdd7e46a7d62fe6688cf68881b05a82139cf5f8a434e396');
assert.equal(sha(returnBytes),'ea468e1f3a29922e0ae76f16868bf1d4158cb85eafcd9fe75a84140063c506a9');
const manifest=JSON.parse(manifestBytes),ret=JSON.parse(returnBytes),g=manifest.geometry;
for(const [p,h] of Object.entries(manifest.source))assert.equal(execFileSync('git',['hash-object',p],{encoding:'utf8'}).trim(),h);
const pins=[ret.assets.find(x=>x.id==='surface-cut'),manifest.assets.find(x=>x.id==='sealed-cover'),ret.assets.find(x=>x.id==='mine-cut')];
const scope={west:Math.min(...g.approaches.map(p=>p.east),g.winch.east)-1.5,east:Math.max(...g.approaches.map(p=>p.east),g.winch.east)+1.5,south:Math.min(...g.approaches.map(p=>p.north),g.winch.north)-1.5,north:Math.max(...g.approaches.map(p=>p.north),g.winch.north)+1.5};
function mesh(pin,scope,filter=()=>true){
 const raw=readFileSync('public'+pin.uri);assert.equal(sha(raw),pin.sha256);assert.equal(raw.length,pin.bytes);
 const size=raw.readUInt32LE(12),j=JSON.parse(raw.subarray(20,20+size)),bin=raw.subarray(28+size),node=j.nodes[1],m=node.matrix,pr=j.meshes[node.mesh].primitives[0],acc=j.accessors[pr.attributes.POSITION],view=j.bufferViews[acc.bufferView];
 assert.equal(acc.componentType,5126);assert.equal(acc.type,'VEC3');assert.equal(view.byteStride??12,12);
 const vertices=[],triangles=[],start=(view.byteOffset??0)+(acc.byteOffset??0);
 const pos=i=>{const x=bin.readFloatLE(start+i*12),y=bin.readFloatLE(start+i*12+4),z=bin.readFloatLE(start+i*12+8);return [m[0]*x+m[4]*y+m[8]*z+m[12],-(m[2]*x+m[6]*y+m[10]*z+m[14]),m[1]*x+m[5]*y+m[9]*z+m[13]]};
 const ia=pr.indices===undefined?null:j.accessors[pr.indices],iv=ia&&j.bufferViews[ia.bufferView],offset=ia?(iv.byteOffset??0)+(ia.byteOffset??0):0;
 if(ia)assert.equal(ia.componentType,5123);
 const idx=i=>ia?bin.readUInt16LE(offset+i*2):i,count=ia?ia.count:acc.count;
 for(let i=0;i<count;i+=3){
  const ps=[pos(idx(i)),pos(idx(i+1)),pos(idx(i+2))];
  if(Math.min(...ps.map(p=>p[0]))>scope.east||Math.max(...ps.map(p=>p[0]))<scope.west||Math.min(...ps.map(p=>p[1]))>scope.north||Math.max(...ps.map(p=>p[1]))<scope.south||!filter(ps))continue;
  const a=vertices.length;vertices.push(...ps);triangles.push([a,a+1,a+2]);
 }
 assert.ok(triangles.length);return {vertices,triangles};
}
const grid=createTerrainGrid(),port=ar30SurfacePort(),road=mountWestCraterRoad(worldBounds.depth,n=>grid.groundHeightAt(0,n),{unifiedStory:port.story}),rail=buildCraterRailExtension(grid,road),assembly=port.attach(road,rail),parent=new Group();parent.add(road.group,rail.group);
const host=mountUndergroundDomainHost({parent,road});
try{
 assert.equal(host.kind,'ready');const old=host.firstShaft;assert.ok(old);for(const k of ['shaft','winch','pool','depthLine','ringRadius','approaches'])assert.deepEqual(old[k],g[k]);
 for(const e of [scope.west,scope.east])for(const n of [scope.south,scope.north])assert.ok(road.terrainReadyAt(e,n));
 const boxes=road.group.userData.colliders.filter(b=>b.max[0]>=scope.west-1&&b.min[0]<=scope.east+1&&-b.min[2]>=scope.south-1&&-b.max[2]<=scope.north+1).map(b=>({min:b.min,max:b.max}));
 const ground=mesh(pins[0],scope),cover=mesh(pins[1],scope,ps=>ps.every(p=>Math.abs(p[2]-g.shaft.height)<.025)),bedScope={west:g.pool.east-2,east:g.pool.east+2,south:g.pool.north-2,north:g.pool.north+2},bed=mesh(pins[2],bedScope,ps=>ps.every(p=>Math.abs(p[2]-g.bed.floor)<.001));
 const data={schemaVersion:1,candidateOnly:true,mountAllowed:false,entryAllowed:false,authority:'none',manifestSha256:sha(manifestBytes),sourcePins:pins.map(p=>({id:p.id,sha256:p.sha256})),scope,bedScope,geometry:g,lip:road.lip,boxes,ground,cover,bed};
 const bytes=Buffer.from(JSON.stringify(data)+'\n'),path=root+'support-r1.json';
 if(process.argv.includes('--build')){assert(!existsSync(path));writeFileSync(path,bytes)}else assert.deepEqual(readFileSync(path),bytes);
 console.log(JSON.stringify({sha256:sha(bytes),bytes:bytes.length,ground:ground.triangles.length,cover:cover.triangles.length,bed:bed.triangles.length,boxes:boxes.length,scope,lip:road.lip}));
}finally{if(host.kind==='ready')host.mounted.dispose();assembly.dispose()}
