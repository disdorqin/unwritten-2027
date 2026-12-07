/** Freeze the static mine-camp passage lighting candidate from exact existing
 * UV2 and irradiance bytes. No new geometry, no gameplay authority. */
import fs from 'node:fs';import crypto from 'node:crypto';import assert from 'node:assert/strict';
const root='public/models/world-v4/underground/runtime/',regPath=root+'c-p01-closed.registry.json',read=p=>JSON.parse(fs.readFileSync(p,'utf8')),sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const reg=read(regPath),pack='mine-camp-link',id='uw.c.native-fusion.mine-camp-link.shell.passage',receipt='assets-source/world-v4/underground/native-lighting/'+pack+'/bake.json';
const bake=read(receipt),asset=reg.sharedAssets[id],source=asset.visual.lods.find(l=>l.level===0);
const chunk=reg.chunks.find(c=>c.chunkId==='uw.c.connected.'+pack),members=chunk.instances.filter(i=>i.assetId===id);
assert.equal(members.length,1);assert.equal(asset.kind,'fixed-static');assert(!asset.stateBinding&&!asset.anchors?.length);
assert(chunk.instances.every(i=>['fixed-static','repeated-static'].includes(reg.sharedAssets[i.assetId].kind)&&!i.stateBinding),'dynamic occluder in isolated bake');
// Bake was authored against the exact local pack. Verify every occluder
// and lamp-prop placement survived the rigid assembly, not just the shell.
const originalPath='public/models/world-v4/underground/native-fusion/'+pack+'/'+pack+'.chunk.json',original=read(originalPath);
const recipePath='assets-source/world-v4/underground/native-fusion/'+pack+'/recipe.json',recipe=read(recipePath);
assert.equal(original.instances.length,chunk.instances.length);
const origin=members[0].transform,angle=2*Math.atan2(origin.rotation[2],origin.rotation[3]),cos=Math.cos(angle),sin=Math.sin(angle);
const near=(a,b)=>a.length===b.length&&a.every((x,i)=>Math.abs(x-b[i])<1e-7);
const context=original.instances.map(i=>{
 const x=chunk.instances.find(x=>x.instanceId.endsWith('.'+i.instanceId));assert(x&&x.assetId===i.assetId);
 const lod=original.assets.find(a=>a.assetId===i.assetId).visual.lods[0],selected=reg.sharedAssets[x.assetId].visual.lods[0];
 assert.equal(lod.uri,selected.uri);assert.equal(sha(fs.readFileSync('public'+lod.uri)),selected.sha256);
 const t=i.transform,[e,n,h]=t.position,[ox,oy,oz,ow]=origin.rotation,[xq,yq,zq,wq]=t.rotation;
 assert.equal(ox,0);assert.equal(oy,0);assert.equal(xq,0);assert.equal(yq,0);
 assert(near([origin.position[0]+e*cos-n*sin,origin.position[1]+e*sin+n*cos,origin.position[2]+h],x.transform.position));
 const q=[0,0,ow*zq+oz*wq,ow*wq-oz*zq];assert(near(q,x.transform.rotation)||near(q.map(v=>-v),x.transform.rotation));
 assert(near([t.scale[0],t.scale[2],t.scale[1]],x.transform.scale));
 return {instanceId:x.instanceId,assetId:x.assetId,sourceSha256:selected.sha256,transform:x.transform};
});
assert.equal(recipe.lamps.length,bake.lightCount);
const base='/models/world-v4/underground/native-lighting/'+pack+'/',uv2Uri=base+'passage-uv2.glb',textureUri=base+bake.texture;
const raw=fs.readFileSync('public'+source.uri),uv2=fs.readFileSync('public'+uv2Uri),png=fs.readFileSync('public'+textureUri);
assert.equal(sha(raw),source.sha256);assert.equal(sha(raw),bake.sourceSha256);assert.equal(sha(uv2),bake.uv2Sha256);assert.equal(sha(png),bake.sha256);
function parse(b){assert.equal(b.toString('ascii',0,4),'glTF');assert.equal(b.readUInt32LE(8),b.length);const n=b.readUInt32LE(12);return [JSON.parse(b.toString('utf8',20,20+n)),b.subarray(28+n,28+n+b.readUInt32LE(20+n))]}
const [a,ab]=parse(raw),[b,bb]=parse(uv2);assert(ab.equals(bb.subarray(0,ab.length)));
assert.deepEqual(b.bufferViews.slice(0,a.bufferViews.length),a.bufferViews);assert.deepEqual(b.accessors.slice(0,a.accessors.length),a.accessors);
let primitives=0,uvVertices=0;
const copy=structuredClone(b);
for(let m=0;m<a.meshes.length;m++)for(let i=0;i<a.meshes[m].primitives.length;i++){
 const p=copy.meshes[m].primitives[i],index=p.attributes.TEXCOORD_1,acc=b.accessors[index],view=b.bufferViews[acc.bufferView];
 assert.equal(acc.type,'VEC2');assert.equal(acc.componentType,5126);assert.equal(acc.count,a.accessors[a.meshes[m].primitives[i].attributes.POSITION].count);
 for(let i=0;i<acc.count*2;i++){const f=bb.readFloatLE((view.byteOffset??0)+i*4);assert(Number.isFinite(f)&&f>=0&&f<=1)}
 uvVertices+=acc.count;primitives++;delete p.attributes.TEXCOORD_1;
}
copy.accessors=copy.accessors.slice(0,a.accessors.length);copy.bufferViews=copy.bufferViews.slice(0,a.bufferViews.length);copy.buffers=a.buffers;assert.deepEqual(copy,a);
const images=(b.images??[]).map(im=>{assert(im.uri&&!/^(data:|blob:)/.test(im.uri));const uri=new URL(im.uri,'https://local.invalid'+uv2Uri).pathname,old=new URL(im.uri,'https://local.invalid'+source.uri).pathname;assert.equal(uri,old);const bytes=fs.readFileSync('public'+uri);return {uri,sha256:sha(bytes),bytes:bytes.length}});
assert.equal(png.toString('hex',0,8),'89504e470d0a1a0a');assert.equal(png[24],8);assert.equal(png[25],2);const size=png.readUInt32BE(16);assert.equal(size,png.readUInt32BE(20));assert.equal(size,bake.atlasSize);
let at=8;while(at<png.length){const n=png.readUInt32BE(at);assert(['IHDR','IDAT','IEND'].includes(png.toString('ascii',at+4,at+8)),'PNG contains color transform metadata');at+=n+12}
const entry={id:chunk.chunkId+'/lightmap-passage',chunkId:chunk.chunkId,domainId:chunk.domainId,uri:uv2Uri,sha256:sha(uv2),bytes:uv2.length,dependencyHash:sha(fs.readFileSync(receipt)),transform:members[0].transform,members:members.map(i=>({instanceId:i.instanceId,assetId:id,sourceSha256:source.sha256,transform:i.transform})),images,primitivesBefore:primitives,primitivesAfter:primitives,triangles:0,vertexCount:uvVertices,worldErrorM:0,
 lightmap:{context,sourcePackSha256:sha(fs.readFileSync(originalPath)),recipeSha256:sha(fs.readFileSync(recipePath)),uri:textureUri,sha256:sha(png),bytes:png.length,atlasSize:size,linearScale:bake.linearScale,texCoord:1,encoding:'linear-rgb8-scaled',decodedTextureBytes:size*size*8,sourceReceipt:receipt,sourceReceiptSha256:sha(fs.readFileSync(receipt))}};
const out={schemaVersion:1,candidateOnly:true,authority:'none',selectionId:'c-p01-closed',registrySha256:sha(fs.readFileSync(regPath)),groups:[entry]};
const bytes=JSON.stringify(out)+'\n';fs.writeFileSync(root+'c-p01-closed.lightmap-first.json',bytes);console.log(JSON.stringify({sha256:sha(bytes),group:entry.id,primitives,uvVertices,uv2Bytes:uv2.length,pngBytes:png.length,decodedTextureBytes:entry.lightmap.decodedTextureBytes,linearScale:bake.linearScale}));
