import assert from 'node:assert/strict';
import test from 'node:test';
import {createOriginalPlanetSiteCatalog} from '../../src/server/original-planet-site-catalog';

const catalog=createOriginalPlanetSiteCatalog(process.env.UW4_PLANET_SOURCE_ROOT??'.');
test('the same closed catalog selects exactly six independent world districts, not ship variants or authority',()=>{
 const names=['alien-red-landing','alien-red-quarry','alien-garden-dome','alien-garden-isles','alien-signal-relay','alien-signal-observatory'];
 for(const [i,legacy] of names.entries()){
  const id='candidate-x0'+(i+1),s=catalog.select(id)!;
  assert.equal(s.legacyReferenceOnly,legacy);
  assert.equal(s.chunks.length,64);assert(s.placements.length>=64);
  assert(s.support.length>=80);assert.equal(s.authority,'none');assert.equal(s.mountAllowed,false);assert.equal(s.entryAllowed,false);
  assert(s.placements.every(p=>p.package===s.packageId&&s.chunks.includes(p.sourceChunk)));
  assert.equal(new Set(s.visual.map(p=>p.uri)).size,s.visual.length);
  assert(!s.visual.some(p=>p.uri.includes('-parent-r3')));
  catalog.read(s.index);
  for(const n of s.notices)catalog.read(n);
  for(const v of s.visual)catalog.read(v);
  for(const [,side] of s.support){catalog.read(side.source);if(side.v2Candidate)catalog.read(side.v2Candidate);}
 }
 const heights=[22.07,31.07,21.07,28.07,26.07,25.07];
 for(const [i,h] of heights.entries()){
  const pad=catalog.readAuthoredPad('candidate-x0'+(i+1))!;
  assert.deepEqual(pad.arrive,[64,64,h]);assert.deepEqual(pad.returnFrom,[64,64,h]);
  assert.equal(pad.mountAllowed,false);
 }
 for(const wrong of ['alien-red-landing','x01','candidate-x07','candidate-x01/../x02','candidate-x1'])assert.equal(catalog.select(wrong),undefined);
});
test('X01 canyon exact V/S and visual dependencies really exist; raw heightfields do not grant support',()=>{
 const site=catalog.select('candidate-x01')!;
 catalog.read(site.index);
 for(const p of site.visual)catalog.read(p);
 for(const [,s] of site.support)catalog.read(s.source);
 const tile=site.support.find(([id])=>id.endsWith('.terrain-1-1'))![1];
 assert.equal(tile.category,'heightfield-provider-required');assert.equal(tile.v2Candidate,null);
 const y=JSON.parse(catalog.read(tile.source).toString('utf8'));
 assert.equal(y.kind,'exact-triangulated-heightfield');assert.equal(y.resolution,33);
 assert(y.heightsEN[0].every((h:number)=>Number.isFinite(h)));
 const original=site.visual[0]!;
 assert.throws(()=>catalog.read({...original,sha256:'0'.repeat(64)}),/pin mismatch/);
 assert.throws(()=>catalog.read({path:'public/models/../unreviewed',sha256:original.sha256}),/unreviewed/);
});

test('source terrain matches both actual mesh triangles and both sides of every district seam',()=>{
 for(let d=1;d<=6;d++){
  const id='candidate-x0'+d,site=catalog.select(id)!,terrain=catalog.readTerrainSurface(id)!;
  assert.equal(terrain.tiles,64);assert.equal(terrain.mountAllowed,false);assert.equal(terrain.authority,'none');
  const tile=JSON.parse(catalog.read(site.support.find(([key])=>key.endsWith('.terrain-1-1'))![1].source).toString('utf8'));
  const g=tile.heightsEN;
  assert.equal(terrain.sample(64,64),g[0][0]);
  let cell:[number,number]|undefined;
  for(let i=0;i<32&&!cell;i++)for(let j=0;j<32;j++)if(Math.abs(g[i][j]+g[i+1][j+1]-g[i+1][j]-g[i][j+1])>1e-4){cell=[i,j];break;}
  assert(cell,'need a nonplanar cell so bilinear cannot pass');
  const [i,j]=cell,a=g[i][j],b=g[i+1][j],c=g[i][j+1],z=g[i+1][j+1];
  const e=64+2*i,n=64+2*j;
  assert(Math.abs(terrain.sample(e+1.5,n+.5)!-(a*.25+b*.5+z*.25))<1e-9);
  assert(Math.abs(terrain.sample(e+.5,n+1.5)!-(a*.25+c*.5+z*.25))<1e-9);
  assert(Number.isFinite(terrain.sample(512,512)));
  assert.equal(terrain.sample(512.001,0),undefined);assert.equal(terrain.sample(NaN,5),undefined);
 }
 assert.equal(catalog.readTerrainSurface('alien-red-landing'),undefined);
});

test('all six authored landing centres clear the original four physical posts and capsule perimeter',()=>{
 for(let i=1;i<=6;i++){
  const pad=catalog.readAuthoredPad('candidate-x0'+i)!;
  assert.equal(pad.hasPadClearance(64,64,.27,1.65),true);
  assert.equal(pad.hasPadClearance(56,56,.27,1.65),false,'original south-west post');
  assert.equal(pad.hasPadClearance(54.1,64,.27,1.65),false,'radius extends past pad edge');
  assert.equal(pad.hasPadClearance(55,64,.27,1.65),true);
  assert.equal(pad.hasPadClearance(64,64,NaN,1.65),false);
  assert.equal(pad.mountAllowed,false);
 }
});

test('four actual pad edges per district step onto authored terrain and back without a ramp or an authority grant',()=>{
 for(let i=1;i<=6;i++){
  const result=catalog.surveyPadExits('candidate-x0'+i)!;
  assert.equal(result.routes.length,4);
  for(const {edge,feet,largestStep} of result.routes){
   assert.ok(edge.includes(54)||edge.includes(74));
   assert.equal(feet.length,25);
   assert.equal(feet[0]!.clearOnPad,true);
   assert.equal(feet.at(-1)!.height,feet.at(-1)!.soil);
   assert(Math.abs(largestStep-.07)<1e-6);
  }
  assert.equal(result.mountAllowed,false);assert.equal(result.entryAllowed,false);
 }
 assert.equal(catalog.surveyPadExits('alien-red-landing'),undefined);
});

test('both shipped pad LODs visibly contain the same four authored support corners and solid floor triangles',()=>{
 for(let i=1;i<=6;i++){
  const id='candidate-x0'+i,site=catalog.select(id)!,pad=catalog.readAuthoredPad(id)!;
  const matches=site.visual.filter(x=>/\/landing-pad-lod[01]\.glb$/.test(x.uri));
  assert.equal(matches.length,2);
  for(const v of matches){
   const bytes=catalog.read(v),len=bytes.readUInt32LE(12),start=28+len;
   const j=JSON.parse(bytes.subarray(20,20+len).toString('utf8'));
   assert.equal(j.meshes.length,1);assert.equal(j.meshes[0].primitives.length,1);
   assert(j.nodes.every((n:Record<string,unknown>)=>!n.matrix&&!n.translation&&!n.rotation&&!n.scale));
   const p=j.meshes[0].primitives[0];
   const accessor=(i:number)=>{
    const a=j.accessors[i],w=j.bufferViews[a.bufferView];assert(!w.byteStride&&!a.sparse);
    return {a,offset:start+(w.byteOffset??0)+(a.byteOffset??0)};
   };
   const pos=accessor(p.attributes.POSITION),idx=accessor(p.indices);
   assert.equal(pos.a.componentType,5126);assert.equal(pos.a.type,'VEC3');assert.equal(idx.a.componentType,5125);
   const coordinates=(k:number)=>[0,4,8].map(o=>bytes.readFloatLE(pos.offset+k*12+o)) as [number,number,number];
   const deck=new Set<string>(),faces:Set<string>[]=[];
   let area=0;
   for(let k=0;k<idx.a.count;k+=3){
    const points=[0,1,2].map(p=>coordinates(bytes.readUInt32LE(idx.offset+(k+p)*4)));
    // Post bottoms are coplanar decorative triangles, not deck coverage.
    if(!points.every(([x,y,z])=>Math.abs(y-.07)<1e-6&&Math.abs(x)===10&&Math.abs(z)===10))continue;
    const [a,b,c]=points;
    const face=new Set(points.map(([x,y,z])=>[x+pad.arrive[0],-z+pad.arrive[1],(y+pad.arrive[2]-.07).toFixed(4)].join(',')));
    faces.push(face);for(const corner of face)deck.add(corner);
    area+=Math.abs((b![0]-a![0])*(c![2]-a![2])-(b![2]-a![2])*(c![0]-a![0]))/2;
   }
   assert.equal(faces.length,2,v.uri+' top triangle count');
   assert.equal([...faces[0]!].filter(x=>faces[1]!.has(x)).length,2);
   assert.equal(area,400,v.uri+' visible top area');
   for(const [e,n,h] of pad.world)assert(deck.has([e,n,h.toFixed(4)].join(',')),v.uri+' visible S corner');
  }
 }
});
