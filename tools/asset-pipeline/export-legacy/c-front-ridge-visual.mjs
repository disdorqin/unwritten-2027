/** Repack the original Q1 ridge capture, not a new terrain generator.
 * The existing builder supplies its exact authored index streams. The source
 * vertex attributes and material/texture must match the frozen capture.
 * Candidate output only, no registry/entry/transport grant. */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {Group} from 'three';
import {createTerrainGrid,worldBounds} from '../../voxel-tavern/town-blockout/terrain.ts';
import {mountWestCraterRoad} from '../../voxel-tavern/town-blockout/town-za22-crater-road.ts';
import {createTownRailway} from '../../voxel-tavern/town-blockout/town-railway.ts';
import {buildCraterRailExtension} from '../../voxel-tavern/town-blockout/town-crater-rail-extension.ts';
import {mountProductionRidge} from '../../voxel-tavern/town-blockout/town-d-r30-production-ridge.ts';
import {glbDocument} from './q1/q1-resource-closure.mjs';

const source='assets-source/world-v4/legacy/runtime/Scene_town-d-r30-front-ridge.glb';
const connectorMode=process.argv.includes('--connector-r2'),baseUri='/models/world-v4/legacy/original-front-ridge-r1';
const uri=connectorMode?'/models/world-v4/legacy/original-front-ridge-connector-r2':baseUri,dir='public'+uri;
const sha=b=>createHash('sha256').update(b).digest('hex');
const captureSha='3a816b46da279ed3551a2aebd5f87027db8d51f3f24ad0e332595074ce565049';
const supportUri=connectorMode?uri+'/support.bin':'/models/world-v4/legacy/front-ridge-source-grid-r1.bin';
const supportSha=connectorMode?'5d3cfc2dcde9c7f1b54c60326181cf4b157324f92f4922b95d332d9282974818':'922d82cfccb2eb37440a3048e7647a4f5f461c5e56bfc65b08d447504ee27503';
const bytes=readFileSync(source);assert.equal(sha(bytes),captureSha);
const support=readFileSync('public'+supportUri);assert.equal(sha(support),supportSha);
const doc=glbDocument(bytes),bin=28+bytes.readUInt32LE(12);
const names={POSITION:'position',NORMAL:'normal',COLOR_0:'color',TEXCOORD_0:'uv'};
const grid=createTerrainGrid(),west=mountWestCraterRoad(worldBounds.depth,n=>grid.groundHeightAt(0,n));
const rail=createTownRailway(grid,()=>0),branch=buildCraterRailExtension(grid,west,rail.route.points);
const ridge=mountProductionRidge(new Group(),grid,{loop:rail.route.points,branch:branch.samples,rearConnectorCandidate:connectorMode});
const writing=process.argv.includes('--write');
const save=(name,b)=>{if(writing){mkdirSync(dir,{recursive:true});writeFileSync(dir+'/'+name,b)}else assert.deepEqual(readFileSync(dir+'/'+name),b);return {uri:uri+'/'+name,sha256:sha(b),bytes:b.length}};
const baseReview=connectorMode?JSON.parse(readFileSync('public'+baseUri+'/review.json')):null;
if(baseReview)assert.equal(sha(readFileSync('public'+baseUri+'/review.json')),'b30affeb0f77c2a4b52e3c5d221cc30153525812e401d3f44ea68d8af48fb3ce');
const viewBytes=id=>{const v=doc.bufferViews[id];assert.equal(v.buffer,0);return bytes.subarray(bin+(v.byteOffset??0),bin+(v.byteOffset??0)+v.byteLength)};
function glb(json,payload){
 const j=Buffer.from(JSON.stringify(json)),jp=Buffer.concat([j,Buffer.alloc((4-j.length%4)%4,0x20)]),bp=Buffer.concat([payload,Buffer.alloc((4-payload.length%4)%4)]);
 const out=Buffer.alloc(28+jp.length+bp.length);
 out.write('glTF');out.writeUInt32LE(2,4);out.writeUInt32LE(out.length,8);out.writeUInt32LE(jp.length,12);out.writeUInt32LE(0x4e4f534a,16);jp.copy(out,20);
 out.writeUInt32LE(bp.length,20+jp.length);out.writeUInt32LE(0x004e4942,24+jp.length);bp.copy(out,28+jp.length);
 return out;
}
function pack(node,primitive,geometry){
 const original=geometry.index.array;
 assert(original.length>0&&original.length%3===0);
 const used=[],remap=new Map(),indices=Buffer.alloc(original.length*2);
 for(let i=0;i<original.length;i++){
  const v=original[i];if(!remap.has(v)){remap.set(v,used.length);used.push(v)}
  indices.writeUInt16LE(remap.get(v),i*2);
 }
 const accessors=[],bufferViews=[],parts=[];let offset=0;
 function push(data,target,extra={}){
  const padding=(4-offset%4)%4;if(padding){parts.push(Buffer.alloc(padding));offset+=padding}
  const id=bufferViews.length;bufferViews.push({buffer:0,byteOffset:offset,byteLength:data.length,target,...extra});parts.push(data);offset+=data.length;return id;
 }
 const attributes={};
 for(const [semantic,name] of Object.entries(names)){
  const a=doc.accessors[primitive.attributes[semantic]],v=doc.bufferViews[a.bufferView],size=geometry.getAttribute(name).itemSize,originalBytes=viewBytes(a.bufferView);
  assert.equal(v.byteStride??size*4,size*4);assert.equal(a.componentType,5126);
  const data=Buffer.alloc(used.length*size*4),min=Array(size).fill(Infinity),max=Array(size).fill(-Infinity);
  for(let i=0;i<used.length;i++){
   const start=(a.byteOffset??0)+used[i]*size*4;
   if(connectorMode){const attr=geometry.getAttribute(name);for(let k=0;k<size;k++)data.writeFloatLE(attr.array[used[i]*size+k],(i*size+k)*4);}
   else originalBytes.copy(data,i*size*4,start,start+size*4);
   for(let k=0;k<size;k++){const x=data.readFloatLE((i*size+k)*4);min[k]=Math.min(min[k],x);max[k]=Math.max(max[k],x)}
  }
  attributes[semantic]=accessors.length;accessors.push({bufferView:push(data,34962,{byteStride:size*4}),componentType:5126,count:used.length,type:a.type,min,max});
 }
 const index=accessors.length;accessors.push({bufferView:push(indices,34963),componentType:5123,count:original.length,type:'SCALAR',min:[0],max:[used.length-1]});
 const payload=Buffer.concat(parts);
 const json={asset:{version:'2.0',generator:'UNWRITTEN original ridge repack r1'},scene:0,scenes:[{nodes:[0]}],nodes:[{name:node.name,mesh:0}],meshes:[{primitives:[{mode:4,attributes,indices:index,material:0}]}],
  materials:doc.materials,textures:doc.textures,samplers:doc.samplers,images:[{uri:'grain.png'}],accessors,bufferViews,buffers:[{byteLength:payload.length}]};
 const out=glb(json,payload);
 // Explicit exact roundtrip of each index into original vertex identity.
 for(let i=0;i<original.length;i++)assert.equal(used[indices.readUInt16LE(i*2)],original[i]);
 return {out,vertices:used.length,triangles:original.length/3};
}
try{
 const root=doc.nodes[doc.scenes[doc.scene??0].nodes[0]],selected=root.children.map(i=>doc.nodes[i]).filter(n=>n.name==='town-d-r30-front-ridge');
 assert.equal(selected.length,1);assert.equal(selected[0].children.length,78);
 assert(!root.matrix&&!root.translation&&!root.rotation&&!root.scale);
 assert(!selected[0].matrix&&!selected[0].translation&&!selected[0].rotation&&!selected[0].scale);
 assert.equal(doc.images.length,1);assert.equal(doc.images[0].mimeType,'image/png');
 assert.equal(doc.materials.length,1);assert.equal(doc.textures.length,1);
 const texture=save('grain.png',viewBytes(doc.images[0].bufferView));
 if(connectorMode)assert.deepEqual(readFileSync('public'+baseReview.texture.uri),viewBytes(doc.images[0].bufferView));
 const meshes=new Map(ridge.model.group.children.map(m=>[m.name,m]));
 const levels=[new Map([...meshes].map(([id,m])=>[id,m.geometry]))];
 ridge.model.updateView(1e6,1e6,false);levels.push(new Map([...meshes].map(([id,m])=>[id,m.geometry])));
 ridge.model.updateView(1e6,1e6,true);levels.push(new Map([...meshes].map(([id,m])=>[id,m.geometry])));
 const tiles=[],totals=[0,1,2].map(level=>({level,vertices:0,triangles:0,encodedBytes:0}));let attributesCompared=0,ownedCells=0;
 for(const ni of selected[0].children){
  const node=doc.nodes[ni],mesh=meshes.get(node.name),p=doc.meshes[node.mesh].primitives[0];
  assert(mesh&&!node.matrix&&!node.translation&&!node.rotation&&!node.scale);
  const fine=levels[0].get(node.name),pos=doc.accessors[p.attributes.POSITION];
  for(const [sem,name] of Object.entries(names)){
   const a=doc.accessors[p.attributes[sem]],attr=fine.getAttribute(name),src=viewBytes(a.bufferView);
   assert.equal(a.count,attr.count);
   for(let i=0;i<a.count*attr.itemSize;i++){if(!connectorMode)assert.equal(src.readFloatLE((a.byteOffset??0)+i*4),attr.array[i]);else assert(Number.isFinite(attr.array[i]));attributesCompared++}
  }
  const scope={west:pos.min[0],east:pos.max[0],south:-pos.max[2],north:-pos.min[2]};
  const cols=scope.east-scope.west+1,expected=[];
  let minH=pos.min[1],maxH=pos.max[1];
  if(connectorMode){minH=Infinity;maxH=-Infinity;const attr=fine.getAttribute('position');for(let i=0;i<attr.count;i++){const e=attr.getX(i),n=-attr.getZ(i),h=attr.getY(i);assert.equal(h,ridge.field.vertexAt(e,n));const off=32+((n-270)*641+e)*4;assert.equal(h,support.readFloatLE(off));minH=Math.min(minH,h);maxH=Math.max(maxH,h)}}
  for(let n=scope.south;n<scope.north;n++)for(let e=scope.west;e<scope.east;e++)if(ridge.ownsCell(e,n)){
   const i=(n-scope.south)*cols+e-scope.west;expected.push(i,i+1,i+cols,i+1,i+cols+1,i+cols);ownedCells++;
  }
  assert.deepEqual(Array.from(fine.index.array),expected);
  const boundary=g=>new Set(Array.from(g.index.array).filter(i=>i%cols===0||i%cols===cols-1||i<cols||i>=cols*(scope.north-scope.south)));
  const edge=boundary(fine),lods=[];
  for(let level=0;level<3;level++){
   const geo=levels[level].get(node.name);assert.deepEqual(boundary(geo),edge,'original LOD boundary '+node.name);
   const {out,vertices,triangles}=pack(node,p,geo);
   const name=node.name+'-'+sha(out).slice(0,16)+'.glb';
   const old=baseReview?.tiles.find(t=>t.id===node.name)?.lods[level];
   let pin;
   if(old?.sha256===sha(out)){assert.deepEqual(readFileSync('public'+old.uri),out);pin={uri:old.uri,sha256:old.sha256,bytes:old.bytes};}
   else pin=save(name,out);
   lods.push({level,...pin,vertices,triangles});
   totals[level].vertices+=vertices;totals[level].triangles+=triangles;totals[level].encodedBytes+=out.length;
  }
  tiles.push({id:node.name,domainId:'mountain',scope,bounds:{min:[scope.west,scope.south,minH],max:[scope.east,scope.north,maxH]},transform:{position:[0,0,0],rotation:[0,0,0,1],scale:[1,1,1]},lods});
 }
 assert.equal(ownedCells,229581);assert.equal(totals[0].triangles,459162);assert.equal(attributesCompared,3361930);
 assert.equal(ridge.rearConnected,connectorMode);assert.equal(ridge.transportReady,false);assert.equal(ridge.cloudSeam.domainReady,false);
 const manifest={schemaVersion:1,candidateOnly:true,mountAllowed:false,entryAllowed:false,authority:'none',selectionId:'original-front-ridge-r1',source:{path:source,sha256:captureSha},support:{uri:supportUri,sha256:supportSha,bytes:support.length},texture,tiles,totals,attributesCompared,ownedCells,pending:['original obstacles and exact fence/transport authority','actual GPU visual and player route acceptance','rear/summit connection']};
 if(connectorMode){
  const gridReview=readFileSync(dir+'/support-review.json');assert.equal(sha(gridReview),'a47ec1bc199dc913173a93f9ad5dc0daff40edd81410eb80f564b8fe300d9872');
  Object.assign(manifest,{selectionId:'original-front-ridge-connector-r2',baseSelectionId:'original-front-ridge-r1',baseReviewSha256:'b30affeb0f77c2a4b52e3c5d221cc30153525812e401d3f44ea68d8af48fb3ce',mutuallyExclusive:true,sourceRearConnected:true,productionRearConnected:false,sourceConnectorReviewSha256:sha(gridReview),textureAliases:[baseReview.texture,texture],connectorAudit:ridge.connectorAudit,reusedLodReferences:tiles.flatMap(t=>t.lods).filter(l=>l.uri.startsWith(baseUri+'/')).length,changedTiles:tiles.filter(t=>t.lods.some(l=>!l.uri.startsWith(baseUri+'/'))).map(t=>t.id),pending:['connector-specific forest/road furniture/retaining banks, original fence and transport authority','actual GPU visual and normal host player route acceptance','rear/summit connection']});
 }
 const pin=save('review.json',Buffer.from(JSON.stringify(manifest,null,2)+'\n'));
 console.log(JSON.stringify({manifest:pin,texture,tiles:tiles.length,totals,attributesCompared,ownedCells,uniqueGlbs:new Set(tiles.flatMap(t=>t.lods.map(l=>l.uri))).size}));
}finally{ridge.dispose()}
