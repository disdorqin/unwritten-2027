const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process'),crypto=require('node:crypto');
const ts=require('typescript'),{test}=require('node:test');
const root=path.resolve(__dirname,'../../..');
const pub=path.join(root,'public'),out=path.join(pub,'models/world-v4/underground');
const src=path.join(root,'assets-source/world-v4/underground');
const ref='d4eea5d496f38441581e8b7d57a69713932eae84';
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
const {quatToRender}=readA('src/shared/world-v4/coordinates.ts');
const {parseCollisionSidecar,toSupportColliders}=readA('src/client/engine/physics/collision-sidecar.ts');
const json=p=>JSON.parse(fs.readFileSync(p,'utf8'));
const fromUri=u=>{const f=path.resolve(pub,u.replace(/^\/+/,''));assert.ok(f.startsWith(out+path.sep));return f};
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const catalog=json(path.join(src,'native-vki/compiled-catalog.json'));
const textureIndex=json(path.join(src,'native-vki/texture-index.json'));
const textures=new Map(textureIndex.sets.flatMap(s=>Object.values(s.maps).map(t=>[t.uri,t])));
function inspectGlb(uri,expected){
 const file=fromUri(uri),buf=fs.readFileSync(file);
 assert.equal(buf.toString('ascii',0,4),'glTF');assert.equal(buf.readUInt32LE(4),2);assert.equal(buf.readUInt32LE(8),buf.length);
 const n=buf.readUInt32LE(12),d=JSON.parse(buf.toString('utf8',20,20+n));
 assert.equal(d.asset.version,'2.0');assert.ok(d.meshes.length);
 if(expected)assert.equal(sha(buf),expected);
 for(const img of d.images??[]){
  const imgPath=path.resolve(path.dirname(file),img.uri);
  assert.ok(imgPath.startsWith(path.join(out,'native-materials')+path.sep),img.uri);
  const t=textures.get(path.basename(imgPath));assert.ok(t);
  const png=fs.readFileSync(imgPath);assert.equal(sha(png),t.sha256);assert.equal(png.toString('hex',0,8),'89504e470d0a1a0a');
  assert.equal(png.readUInt32BE(16),512);assert.equal(png.readUInt32BE(20),512);
 }
 let triangles=0;
 for(const mesh of d.meshes)for(const p of mesh.primitives){
  assert.equal(p.mode??4,4);assert.ok(d.accessors[p.attributes.POSITION].count>0);
  triangles+=(p.indices==null?d.accessors[p.attributes.POSITION].count:d.accessors[p.indices].count)/3;
 }
 return {triangles,images:(d.images??[]).length};
}
test('native original mesh catalog and eight shared upstream PBR texture sets',()=>{
 assert.equal(catalog.assets.length,39);assert.equal(textures.size,24);
 for(const a of catalog.assets){
  const r=catalog.report.find(x=>x.assetId===a.assetId);assert.ok(r);
  const b=inspectGlb(a.visual.lods[0].uri,r.sha256);assert.equal(b.triangles,r.triangles);
  assert.equal(a.visual.lods[1].uri,a.visual.lods[0].uri);
  const c=parseCollisionSidecar(json(fromUri(a.collision.uri)),a.assetId);assert.equal(c.floors.length,0);
  assert.equal(a.collision.supportRequired,false);
 }
});
for(const name of ['mine-m1','cave-falls','dwarf-column-hall']){
 test('fused '+name+' pinned A manifest, immutable native instances and support union',()=>{
  const dir=path.join(out,'native-fusion',name),sd=path.join(src,'native-fusion',name);
  const m=json(path.join(dir,name+'.chunk.json')),a=json(path.join(sd,'audit.json')),recipe=json(path.join(sd,'recipe.json'));
  const report=validateChunk(m);assert.equal(report.ok,true,JSON.stringify(report.errors));
  assert.equal(report.warnings.length,0,JSON.stringify(report.warnings));assert.equal(a.candidateOnly,true);
  assert.equal(a.rayAudit.failed,0);assert.ok(a.rayAudit.rays>0);assert.equal(a.nativeInstances,recipe.native.length);
  for(const def of m.assets){
   const side=parseCollisionSidecar(json(fromUri(def.collision.uri)),def.assetId);
   assert.equal(def.collision.supportRequired,side.floors.length>0);
   for(const l of def.visual.lods)inspectGlb(l.uri);
  }
  const placed=m.instances.filter(i=>i.instanceId.includes('.native.'));assert.equal(placed.length,recipe.native.length);
  for(let i=0;i<placed.length;i++){
   const r=recipe.native[i],inst=placed[i];assert.equal(inst.assetId,r.assetId);assert.deepEqual(inst.transform,r.transform);
   const q=quatToRender(inst.transform.rotation),rad=r.yawDegrees*Math.PI/180;
   assert.ok(Math.abs(q[0])<1e-8&&Math.abs(q[2])<1e-8);
   assert.ok(Math.abs(Math.sin(rad/2)-q[1])<1e-7||Math.abs(Math.sin(rad/2)+q[1])<1e-7);
   assert.deepEqual(inst.transform.scale,[r.scaleENH[0],r.scaleENH[2],r.scaleENH[1]]);
  }
  const support=parseCollisionSidecar(json(path.join(dir,'placement-support.json')),m.chunkId);
  const s=toSupportColliders(support,m.chunkId+'.offline');assert.ok(s.floors.length>0);assert.equal(s.truncated,false);
  assert.ok(s.blockers.length>0);
  assert.ok(m.instances.every(i=>i.stateBinding===undefined),'local candidate cannot grant gameplay authority');
  assert.ok(recipe.portals.every(p=>p.authority==='unbound'));
 });
}
