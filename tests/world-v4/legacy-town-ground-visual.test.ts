import {test} from 'node:test';import assert from 'node:assert/strict';
import {Application,NullGraphicsDevice,Mesh,SEMANTIC_COLOR} from "playcanvas";
import {createLegacyTownGroundVisual,buildLegacyTownGroundTile,buildOriginalTownWaterVisual,blendTerrainSnowColors,updateTerrainSnowColors} from '../../src/client/engine/world/legacy-town-ground-visual';
import {worldBounds,createTerrainGrid,layout,waterHeight} from '../../tools/voxel-tavern/town-blockout/terrain';
import {createTownWater} from '../../tools/voxel-tavern/town-blockout/town-water';
const W=worldBounds.width+1,D=worldBounds.depth+1;
test('original native town V uses exactly the same upward 1m triangles as S, and resident tile edges match',()=>{
 const samples={elevation:new Float32Array(W*D),surfaces:new Uint8Array(W*D)};
 for(let n=0;n<D;n++)for(let e=0;e<W;e++){samples.elevation[n*W+e]=Math.fround(12+Math.sin(e*.08)*2+Math.cos(n*.07));samples.surfaces[n*W+e]=e%5;}
 const rect={west:192,east:256,south:128,north:192},grid=createTerrainGrid({samples});
 const fine=buildLegacyTownGroundTile(samples,rect,true),far=buildLegacyTownGroundTile(samples,rect,false);
 assert.equal(fine.indices.length/3,8192);assert(far.indices.length<fine.indices.length);assert.equal(fine.positions.length/3,65*65);
 const edge=(m:typeof fine)=>{const a=new Map<string,number>();for(let i=0;i<m.positions.length;i+=3){const e=m.positions[i]!,n=-m.positions[i+2]!;if(e===0||e===64||n===0||n===64)a.set(e+','+n,m.positions[i+1]!);}return a;};
 assert.deepEqual([...edge(far)].sort(),[...edge(fine)].sort());
 for(const m of [fine,far])for(let i=0;i<m.positions.length;i+=3)assert.equal(m.positions[i+1],grid.groundHeightAt(rect.west+m.positions[i]!,rect.south-m.positions[i+2]!));
 for(let i=0;i<fine.indices.length;i+=3){const [a,b,c]=[...fine.indices.subarray(i,i+3)].map(x=>x*3);const p=fine.positions;assert((p[b+2]!-p[a+2]!)*(p[c]!-p[a]!)-(p[b]!-p[a]!)*(p[c+2]!-p[a+2]!)>0);}
 const masked=buildLegacyTownGroundTile(samples,rect,true,(e,n)=>e<200&&n<136);assert.equal(masked.indices.length/3,8192-128);
});
test('original river and lake inlet water surface survives migration at the same flat height',()=>{
 const samples={elevation:new Float32Array(W*D).fill(12),surfaces:new Uint8Array(W*D)};
 const grid=createTerrainGrid({samples});
 const sections=createTownWater(grid).sections;
 const water=buildOriginalTownWaterVisual(samples);
 assert.equal(water.triangles,(sections.length-1)*2+2);
 assert.equal(water.positions.length,water.triangles*9);
 for(let i=1;i<water.positions.length;i+=3)assert.equal(water.positions[i],waterHeight);
 for(let i=0;i<water.normals.length;i+=3)assert.equal(water.normals[i+1],1);
 const first=(sections.length-1)*18;
 const [[ax,an],[bx,bn]]=layout.lake.inlet as [[number,number],[number,number]];
 const dx=bx-ax,dn=bn-an,len=Math.hypot(dx,dn),ux=dx/len,uz=-dn/len,wx=dn/len,wz=dx/len;
 const cx=(ax+bx)/2,cz=-(an+bn)/2,halfLength=len/2,halfWidth=7.9/2;
 const corner=(su:number,sw:number)=>[cx+su*halfLength*ux+sw*halfWidth*wx,waterHeight,cz+su*halfLength*uz+sw*halfWidth*wz];
 const expected=[corner(-1,-1),corner(-1,1),corner(1,-1),corner(1,-1),corner(-1,1),corner(1,1)].flat();
 for(let i=0;i<expected.length;i++)assert.ok(Math.abs(water.positions[first+i]!-expected[i]!)<1e-3);
});
test('original terrain snow retention is baked per vertex and blends like the 3.x shader',()=>{
 const rect={west:192,east:200,south:128,north:136};
 const natural={elevation:new Float32Array(W*D).fill(12),surfaces:new Uint8Array(W*D)};
 const tile=buildLegacyTownGroundTile(natural,rect,true);
 assert.equal(tile.snow.length*4,tile.colors.length);
 assert(tile.snow.every(v=>v>=211&&v<=228));
 const submerged={elevation:new Float32Array(W*D).fill(4),surfaces:new Uint8Array(W*D)};
 assert(buildLegacyTownGroundTile(submerged,rect,true).snow.every(v=>v===0));
 const road={elevation:new Float32Array(W*D).fill(12),surfaces:new Uint8Array(W*D).fill(4)};
 assert(buildLegacyTownGroundTile(road,rect,true).snow.every(v=>v===0));
 const raw=new Uint8Array([100,100,100,255,0,0,0,255]),mask=new Uint8Array([255,0]);
 const half=blendTerrainSnowColors(raw,mask,.5);
 assert.deepEqual([...half.subarray(0,4)],[192,195,198,255]);
 assert.deepEqual([...half.subarray(4,8)],[0,0,0,255]);
 assert.throws(()=>blendTerrainSnowColors(raw,new Uint8Array([1]),.5));
});
test('legacy linear snow mix preserves unretained bytes and quantizes only output',()=>{
 const channel=(byte:number)=>byte<=10?byte/(255*12.92):((byte/255+.055)/1.055)**2.4;
 const raw=new Uint8Array([0,127,255,38,150,135,120,255,140,120,100,17]);
 const mask=new Uint8Array([255,219,0]);
 for(const cover of [.136,.483,1,0,.483]){
  const colors=blendTerrainSnowColors(raw,mask,cover);
  if(cover===0)assert.deepEqual(colors,raw);
  for(let i=0;i<3;i++){
   assert.equal(colors[4*i+3],raw[4*i+3]);
   for(let c=0;c<3;c++){
    const j=i*4+c,t=mask[i]!/255*cover;
    const original=channel(raw[j]!)*(1-t)+[.93,.96,1][c]!*t;
    assert.ok(Math.abs(channel(colors[j]!)-original)<.0045,'nearest sRGB/UNORM8 quantization bound');
    if(!t)assert.equal(colors[j],raw[j]);
   }
  }
  if(cover===1)assert.deepEqual([...colors.subarray(0,4)],[247,250,255,38]);
 }
});

test('authoritative snow phase whitens retained terrain relative to a clear phase at the same foot',()=>{
 // Same retained natural-snow vertex, two authoritative covers from the real
 // outdoor weather table: clear-snow (0.136) vs wind (0.483). The snow phase
 // must be measurably brighter toward the original snow palette.
 const raw=new Uint8Array([150,135,120,255]),mask=new Uint8Array([219]);
 const clear=blendTerrainSnowColors(raw,mask,.136),snow=blendTerrainSnowColors(raw,mask,.483);
 const lum=(c:Uint8Array)=>c[0]!*.299+c[1]!*.587+c[2]!*.114;
 assert.ok(lum(snow)>lum(clear)+15,`snow phase must visibly whiten terrain: ${lum(clear).toFixed(1)} -> ${lum(snow).toFixed(1)}`);
 // Roads/water/rock (zero retention) stay unchanged in either phase.
 const bare=new Uint8Array([60,60,60,255]),zero=new Uint8Array([0]);
 assert.deepEqual([...blendTerrainSnowColors(bare,zero,.483)],[...bare]);
});

test('snow update uploads exactly the color stream, preserving all original geometry bytes',()=>{
 const canvas={width:64,height:64,style:{},addEventListener(){},removeEventListener(){},getBoundingClientRect(){return {width:64,height:64,left:0,top:0}}} as unknown as HTMLCanvasElement;
 const app=new Application(canvas,{graphicsDevice:new NullGraphicsDevice(canvas)});
 const data=buildLegacyTownGroundTile({elevation:new Float32Array(W*D).fill(12),surfaces:new Uint8Array(W*D)},{west:192,east:256,south:128,north:192},true);
 const make=()=>{const mesh=new Mesh(app.graphicsDevice);mesh.setPositions(data.positions);mesh.setNormals(data.normals);mesh.setColors32(data.colors);mesh.setIndices(data.indices);mesh.update();return mesh;};
 const ref=make(),fast=make();
 try{
  const bytes=(mesh:Mesh)=>{const data=mesh.vertexBuffer!.lock();return ArrayBuffer.isView(data)?new Uint8Array(data.buffer,data.byteOffset,data.byteLength):new Uint8Array(data);};
  const vb=fast.vertexBuffer!,before=bytes(fast).slice(),ib=fast.indexBuffer[0];
  const color=vb.getFormat().elements.find(e=>e.name===SEMANTIC_COLOR)!;
  const bounds=fast.aabb.clone(),size=vb.numBytes;
  for(const cover of [.136,.483,.91,0]){
   const colors=blendTerrainSnowColors(data.colors,data.snow,cover);
   ref.setColors32(colors);ref.update();
   const sent=updateTerrainSnowColors(fast,colors);
   assert.equal(sent,colors.byteLength);assert.equal(fast.vertexBuffer,vb);assert.equal(fast.indexBuffer[0],ib);
   assert.deepEqual(bytes(fast),bytes(ref));
   assert.deepEqual(bytes(fast).subarray(0,color.offset),before.subarray(0,color.offset));
   assert.deepEqual(fast.aabb,bounds);
  }
  console.log('C_TERRAIN_SNOW_UPLOAD '+JSON.stringify({vertices:vb.numVertices,fullBytes:size,changedBytes:data.colors.byteLength,reduction:size/data.colors.byteLength,scope:'vertex upload bytes only, no GPU wall-time claim'}));
 }finally{ref.destroy();fast.destroy();app.destroy();}
});

test('settled terrain invalidates on movement, domain focus, ridge lease and remount',()=>{
 const canvas={width:64,height:64,style:{},addEventListener(){},removeEventListener(){},
  getBoundingClientRect(){return {width:64,height:64,left:0,top:0}}} as unknown as HTMLCanvasElement;
 const app=new Application(canvas,{graphicsDevice:new NullGraphicsDevice(canvas)});
 const v=createLegacyTownGroundVisual(app,{elevation:new Float32Array(W*D),surfaces:new Uint8Array(W*D)},
  {west:0,east:256,south:0,north:64});
 const settle=(e=8,d='town')=>{for(let i=0;i<6;i++)v.step(e,8,d);};
 try{
  v.setMounted(true);settle();assert.equal(v.count(),4);assert(v.readyAt(8,8));assert(!v.readyAt(240,8));
  const tile=()=>v.root.findByName('canonical-town-terrain:0,0');
  const first=tile();assert(first);settle();assert.equal(tile(),first);
  const mask=()=>true,owners=[{id:'ridge',scope:{west:0,east:64,south:0,north:64}}];
  v.setOwners(mask,owners);settle();
  assert.notEqual(tile(),first);const maskedTile=tile();
  for(let i=0;i<100;i++){v.setOwners(mask,structuredClone(owners));v.step(8,8,'town');}
  assert.equal(tile(),maskedTile,'identical streaming lease must not rebuild settled geometry');
  v.setOwners(undefined,[]);settle();assert(v.readyAt(8,8));
  settle(240);assert(v.readyAt(240,8));assert(!v.readyAt(8,8));
  settle(240,'west');assert(!v.readyAt(240,8));settle(240);assert(v.readyAt(240,8));
  v.setMounted(false);assert.equal(v.count(),0);v.setMounted(true);settle(240);assert(v.readyAt(240,8));
 }finally{v.destroy();app.destroy();}
});
