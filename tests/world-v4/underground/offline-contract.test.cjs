const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const cp=require('node:child_process');
const ts=require('typescript');
const {test}=require('node:test');
const ref='d4eea5d496f38441581e8b7d57a69713932eae84';
const root=path.resolve(__dirname,'../../..');
const out=path.join(root,'public/models/world-v4/underground');
const modules=new Map();
function readA(rel){
 if(modules.has(rel))return modules.get(rel).exports;
 const source=cp.execFileSync('git',['show',ref+':'+rel],{cwd:root,encoding:'utf8'});
 const {outputText}=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}});
 const module={exports:{}};modules.set(rel,module);
 new Function('require','module','exports',outputText)(name=>readA(path.posix.normalize(path.posix.join(path.posix.dirname(rel),name))+'.ts'),module,module.exports);
 return module.exports;
}
const {validateChunk}=readA('src/shared/world-v4/validate.ts');
const {parseCollisionSidecar,toSupportColliders}=readA('src/client/engine/physics/collision-sidecar.ts');
const read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
function glb(buf){
 assert.equal(buf.toString('ascii',0,4),'glTF');assert.equal(buf.readUInt32LE(4),2);assert.equal(buf.readUInt32LE(8),buf.length);
 const n=buf.readUInt32LE(12);assert.equal(buf.toString('ascii',16,20),'JSON');
 const d=JSON.parse(buf.toString('utf8',20,20+n));assert.equal(buf.toString('ascii',24+n,28+n),'BIN\0');
 const binary=buf.subarray(28+n);
 assert.equal(d.buffers[0].byteLength,binary.length);
 let triangles=0;const mn=[Infinity,Infinity,Infinity],mx=[-Infinity,-Infinity,-Infinity];
 for(const mesh of d.meshes)for(const p of mesh.primitives){
  const pos=d.accessors[p.attributes.POSITION],view=d.bufferViews[pos.bufferView],iv=d.accessors[p.indices],idx=d.bufferViews[iv.bufferView];
  assert.equal(pos.componentType,5126);assert.equal(iv.componentType,5125);assert.equal(iv.count%3,0);
  for(let i=0;i<pos.count;i++)for(let k=0;k<3;k++){const v=binary.readFloatLE(view.byteOffset+12*i+4*k);assert.ok(Number.isFinite(v));mn[k]=Math.min(mn[k],v);mx[k]=Math.max(mx[k],v);}
  for(let i=0;i<iv.count;i++)assert.ok(binary.readUInt32LE(idx.byteOffset+4*i)<pos.count);
  assert.equal(d.accessors[p.attributes.NORMAL].count,pos.count);assert.equal(d.accessors[p.attributes.TEXCOORD_0].count,pos.count);
  triangles+=iv.count/3;
 }
 return {triangles,min:[mn[0],-mx[2],mn[1]],max:[mx[0],-mn[2],mx[1]],images:d.images??[]};
}
for(const dir of fs.readdirSync(out,{withFileTypes:true}).filter(d=>d.isDirectory())){
 const base=path.join(out,dir.name),manifest=path.join(base,dir.name+'.chunk.json');if(!fs.existsSync(manifest))continue;
 test('offline '+dir.name+' uses pinned A schema and real GLB/canonical support',()=>{
  const m=read(manifest),side=read(path.join(base,'partition.sidecar.json')),r=validateChunk(m);
  assert.equal(r.ok,true,JSON.stringify(r.errors));assert.equal(side.candidateOnly,true);
  assert.ok(side.routeSamples>0);
  for(const a of m.assets){
   const c=parseCollisionSidecar(read(path.join(base,a.collision.uri)),a.assetId);
   const resolved=toSupportColliders(c,a.assetId+'.i00');assert.equal(resolved.truncated,false);
   assert.equal(a.collision.supportRequired,c.floors.length>0);
   const stats=side.stats.find(s=>s.region===a.assetId.split('.').at(-1));
   for(const l of a.visual.lods){
    const bytes=fs.readFileSync(path.join(base,l.uri)),data=glb(bytes),s=stats['lod'+l.level];
    assert.equal(s.bytes,bytes.length);assert.equal(s.triangles,data.triangles);
    assert.equal(s.sha256,require('node:crypto').createHash('sha256').update(bytes).digest('hex'));
    for(const im of data.images){
     const texture=Object.values(side.textureFiles??{}).find(t=>t.uri===im.uri);
     assert.ok(texture,'external texture declared by content sidecar');
     const file=path.resolve(base,im.uri);
     assert.ok(file.startsWith(path.join(out,'shared')+path.sep));
     const png=fs.readFileSync(file);assert.equal(texture.sha256,require('node:crypto').createHash('sha256').update(png).digest('hex'));
     assert.equal(png.toString('hex',0,8),'89504e470d0a1a0a');
    }
    if(l.level===0)for(const k of ['min','max'])for(let i=0;i<3;i++)assert.ok(Math.abs(data[k][i]-a.visual.bounds[k][i])<.0001);
   }
  }
 });
}
