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
const {validateChunk,validateWorld}=readA('src/shared/world-v4/validate.ts');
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
 assert.equal(catalog.assets.length,39);assert.equal(textures.size,33);assert.ok(textureIndex.sets.every(x=>/^[a-f0-9]{64}$/.test(x.dependencyHash)));
 for(const a of catalog.assets){
  const r=catalog.report.find(x=>x.assetId===a.assetId);assert.ok(r);
  const b=inspectGlb(a.visual.lods[0].uri,r.sha256);assert.equal(b.triangles,r.triangles);
  assert.equal(a.visual.lods[1].uri,a.visual.lods[0].uri);
  const c=parseCollisionSidecar(json(fromUri(a.collision.uri)),a.assetId);assert.equal(c.floors.length,0);
  assert.equal(a.collision.supportRequired,false);
 }
});
for(const name of ['mine-m1','cave-falls','dwarf-column-hall','mine-camp-link','return-cage-station','guard-vault-ring','warrior-wall-loop','camp-dormitory','camp-canteen','camp-tool-house','camp-infirmary','warrior-residence','warrior-forge','warrior-tavern','warrior-market','camp-campus','crystal-hall','river-transfer','palace-processional-hall','warrior-terraces','depth-minus140-to-minus165-landing','depth-minus140-to-minus165-descent','depth-minus165-to-minus190-landing','depth-minus165-to-minus190-descent','warrior-terraces-linked','camp-campus-return-linked','camp-return-link','palace-processional-linked','palace-guard-link','warrior-capacity-street']){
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
test('real mine to four-building camp candidate world stays chunked and unmounted',()=>{
 const dir=path.join(src,'native-assembly/mine-camp'),a=json(path.join(dir,'assembly.json')),r=json(path.join(dir,'route-audit.json'));
 const report=validateWorld(a.world,a.chunks);assert.equal(report.ok,true,JSON.stringify(report.errors));assert.equal(report.warnings.length,0,JSON.stringify(report.warnings));
 assert.equal(a.candidateOnly,true);assert.equal(a.chunks.length,7);
 assert.equal(r.triangleRayAudit.failed,0);assert.equal(r.dormitoryStairFailures,0);
 assert.equal(r.paths.length,5);assert.equal(r.dormitoryStairRays,108);
 for(const c of a.chunks){
  assert.ok(c.bounds.max[0]-c.bounds.min[0]<64&&c.bounds.max[1]-c.bounds.min[1]<64);
  for(const d of c.assets){
   for(const l of d.visual.lods)assert.ok(fs.statSync(fromUri(l.uri)).isFile());
   parseCollisionSidecar(json(fromUri(d.collision.uri)),d.assetId);
  }
  assert.ok(c.instances.every(i=>i.stateBinding===undefined));
 }
 assert.deepEqual(a.placements.find(p=>p.pack==='mine-camp-link').offsetENH,[33,10.5,0]);
 assert.deepEqual(a.placements.find(p=>p.pack==='camp-campus').offsetENH,[39,5,0]);
 const side=parseCollisionSidecar(json(path.join(dir,'placement-support.json')),'uw.c.mine-camp.offline');
 const union=toSupportColliders(side,'mine-camp.offline');assert.equal(union.truncated,false);
 for(const p of [[32.9,10.5],[33,10.5],[33.1,10.5],[38.9,10.5],[39,10.5],[39.1,10.5]]){
  assert.ok(union.floors.some(f=>Math.abs(f.topH)<.001&&f.footprint.west<=p[0]&&f.footprint.east>=p[0]&&f.footprint.south<=p[1]&&f.footprint.north>=p[1]),'missing support at seam '+p);
 }
 assert.ok(a.portals.every(p=>p.authority==='unbound'));
});
test('finished camp actual four furnished buildings and independent glazing',()=>{
 const dir=path.join(src,'native-assembly/mine-camp-finished'),a=json(path.join(dir,'assembly.json')),r=json(path.join(dir,'route-audit.json'));
 const report=validateWorld(a.world,a.chunks);assert.equal(report.ok,true,JSON.stringify(report.errors));assert.equal(report.warnings.length,0,JSON.stringify(report.warnings));
 assert.equal(a.chunks.length,7);assert.ok(a.placements.every(p=>p.source==='native-fusion'));
 assert.equal(r.triangleRayAudit.failed,0);assert.equal(r.dormitoryStairFailures,0);assert.equal(r.paths.length,5);
 for(const name of ['camp-dormitory','camp-canteen','camp-tool-house','camp-infirmary','warrior-residence','warrior-forge','warrior-tavern','warrior-market']){
  const d=json(path.join(src,'native-fusion',name,'recipe.json'));
  const windows=d.parts.filter(p=>p.tag==='glazed-window');assert.equal(windows.length,2);assert.ok(windows.every(p=>p.role==='blocker'));
  assert.equal(d.extra.originalDoorAndStair,true);
 }
});
test('offline station and locked core have actual closed barriers, no fake cage floor, two stair return',()=>{
 const audit=n=>json(path.join(src,'native-fusion',n,'special-audit.json'));
 const s=audit('return-cage-station'),v=audit('guard-vault-ring'),w=audit('warrior-wall-loop');
 assert.deepEqual([s.voidRays,s.closedGateRays,v.closedBarrierRays,w.stairRays],[121,45,348,216]);
 assert.ok(s.noCageSupport&&v.lockedCore&&w.completeReturnSamples>800);
 assert.ok([s,v,w].every(x=>x.failed===0));
 for(const [name,kind] of [['return-cage-station','landing-gate'],['return-cage-station','cage'],['guard-vault-ring','core-gate']]){
  const m=json(path.join(out,'native-fusion',name,name+'.chunk.json'));
  const asset=m.assets.find(a=>a.assetId.endsWith('.shell.'+kind));assert.equal(asset.kind,'dynamic-interactive');
  assert.equal(asset.collision.supportRequired,false);
  const side=parseCollisionSidecar(json(fromUri(asset.collision.uri)),asset.assetId);assert.equal(side.floors.length,0);
 }
});
test('complete warrior city six residences, three services, two-stair wall and two real D donor thresholds',()=>{
 const dir=path.join(src,'native-assembly/warrior-city-connected'),m=json(path.join(dir,'assembly.json')),r=json(path.join(dir,'route-audit.json'));
 const rep=validateWorld(m.world,m.chunks);assert.equal(rep.ok,true,JSON.stringify(rep.errors));assert.equal(rep.warnings.length,0,JSON.stringify(rep.warnings));
 assert.equal(m.candidateOnly,true);assert.equal(m.chunks.length,12);assert.equal(r.donorHomes,2);assert.equal(r.donorBinaryCopied,false);
 assert.equal(m.placements.filter(p=>p.pack==='warrior-residence').length,6);
 assert.equal(r.stairRays,1080);assert.equal(r.donorThresholdRays,204);assert.equal(r.failed,0);assert.equal(r.triangleRayAudit.failed,0);
 assert.equal(r.paths.length,12);
 assert.equal(m.externalDonor.homes.length,2);assert.ok(m.externalDonor.required.includes('canonical support adapter'));
 for(const h of m.externalDonor.homes)for(const c of h.components){
  const q=c.transform.rotation;assert.ok(Math.abs(Math.hypot(...q)-1)<1e-5);assert.equal(c.stateBinding,undefined);
 }
 assert.ok(m.portals.every(p=>p.authority==='unbound'));
});
test('real candidate links to return station and guard chamber, both locked barriers retained',()=>{
 for(const [name,n,points] of [['mine-camp-return-connected',9,[[88,31.95,0],[88,32.05,0],[88,37.95,0],[88,38.05,0]]],['palace-guard-connected',3,[[2.5,39.95,0],[2.5,40.05,0],[2.5,45.95,0],[2.5,46.05,0]]]]){
  const dir=path.join(src,'native-assembly',name),m=json(path.join(dir,'assembly.json')),r=json(path.join(dir,'route-audit.json'));
  const rep=validateWorld(m.world,m.chunks);assert.equal(rep.ok,true,JSON.stringify(rep.errors));assert.equal(rep.warnings.length,0,JSON.stringify(rep.warnings));
  assert.equal(m.chunks.length,n);assert.equal(r.failed,0);assert.equal(r.triangleRayAudit.failed,0);assert.ok(r.pathSamples>5000&&r.triangleRayAudit.rays>40000);
  const s=toSupportColliders(parseCollisionSidecar(json(path.join(dir,'placement-support.json')),'uw.c.'+name),name);
  assert.equal(s.truncated,false);assert.ok(m.portals.every(p=>p.authority==='unbound'));
  for(const [e,n,h] of points)assert.ok(s.floors.some(f=>Math.abs(f.topH-h)<.001&&f.footprint.west<=e&&f.footprint.east>=e&&f.footprint.south<=n&&f.footprint.north>=n),'seam support');
 }
 const p=n=>json(path.join(src,'native-fusion',n,'recipe.json'));
 assert.deepEqual(p('palace-processional-linked').parts.filter(x=>x.region==='sealed-gate'),p('palace-processional-hall').parts.filter(x=>x.region==='sealed-gate'));
});
test('actual 32/64/128 dwelling capacity manifests reference shared validated cells',()=>{
 const dir=path.join(src,'native-capacity'),p=json(path.join(dir,'cell-proof.json'));assert.equal(p.houses,8);assert.equal(p.triangleRayAudit.failed,0);assert.equal(p.seamAudit.failed,0);assert.equal(p.stairs,864);
 let fixedEntry;let previousInstances=0;
 for(const n of [32,64,128]){
  const d=path.join(dir,''+n),m=json(path.join(d,'assembly.json')),r=json(path.join(d,'capacity.json'));
  const rep=validateWorld(m.world,m.chunks);assert.equal(rep.ok,true,JSON.stringify(rep.errors));assert.equal(rep.warnings.length,0,JSON.stringify(rep.warnings));
  assert.equal(m.candidateOnly,true);assert.equal(m.placements.filter(x=>x.pack==='warrior-residence').length,n);
  assert.equal(m.cells.length,n/8);assert.equal(m.chunks.length,n/8*9);assert.equal(r.verifiedSeams,n/8-1);
  if(fixedEntry)assert.deepEqual(r.entry,fixedEntry);else fixedEntry=r.entry;
  if(previousInstances)assert.equal(r.total.instances,previousInstances*2);previousInstances=r.total.instances;
  for(const u of r.total.resourceUris)assert.ok(fs.statSync(fromUri(u)).isFile());
  for(const c of m.chunks)assert.ok(c.bounds.max[0]-c.bounds.min[0]<=64);
  assert.ok(r.farRoute.some(p=>p[0]>60*(n/8-1)+48));assert.deepEqual(r.farRoute[0],r.farRoute.at(-1));
 }
});
for(const group of ['mine','river','city','palace','mine-r3','river-r3','city-r3','palace-r3']){
 test('R2 scaled actual '+group+' rooms and physical seams',()=>{
  const dir=path.join(src,'scale-r2',group),m=json(path.join(dir,'assembly.json')),r=json(path.join(dir,'audit.json'));
  const rep=validateWorld(m.world,m.chunks);assert.equal(rep.ok,true,JSON.stringify(rep.errors));assert.equal(rep.warnings.length,0,JSON.stringify(rep.warnings));
  assert.equal(m.candidateOnly,true);assert.equal(m.authority,'unbound');assert.ok(r.newCells>=3&&r.seams.length>=3);
  for(const c of m.newCells){
   const d=path.join(src,'native-fusion',c.pack),e=json(path.join(d,'audit.json'));assert.equal(e.rayAudit.failed,0);assert.ok(e.routeSamples>0&&c.localRoutes.length>0);
   assert.ok(fs.statSync(path.join(d,'shell-near-preview.png')).isFile());
  }
  for(const s of r.seams)assert.ok(s.failed===0&&s.samples>0&&s.rays>0);
  if(group.endsWith('-r3')){
   const prior=json(path.join(src,'scale-r2',m.r2Base,'assembly.json'));
   assert.ok(m.chunks.length>prior.chunks.length&&r.newPhysicalCells>0);
   assert.equal(r.preservedR2Seams,m.priorUnchangedSeams.length);
   assert.equal(r.selectedNativeSupportRecords,m.physicalSupport.length);
   assert.equal(new Set(m.physicalSupport.map(s=>s.chunkId)).size,m.physicalSupport.length);
   assert.equal(m.physicalSupport.length+m.supportReviewOnly.length,m.chunks.length);
   for(const old of Object.keys(m.replacedVariants))assert.ok(!m.placements.some(p=>p.pack===old));
  }
  for(const c of m.chunks)for(const i of c.instances)assert.equal(i.stateBinding,undefined);
  for(const s of m.physicalSupport){const d=json(fromUri(s.localSidecar));assert.ok(d.floors.length>0);assert.equal(s.authority,'unbound')}
  assert.ok(m.portals.every(p=>p.authority==='unbound'));
 });
}
test('reviewed mine retains all physical chunks and reciprocal actual source rail tiles',()=>{
 const dir=path.join(src,'scale-r2/mine-r3-reviewed'),m=json(path.join(dir,'assembly.json')),a=json(path.join(dir,'audit.json')),r=json(path.join(dir,'rail-graph.json'));
 const rep=validateWorld(m.world,m.chunks);assert.equal(rep.ok,true,JSON.stringify(rep.errors));assert.equal(rep.warnings.length,0,JSON.stringify(rep.warnings));
 assert.equal(m.chunks.length,23);assert.equal(m.physicalSupport.length,23);assert.equal(m.supportReviewOnly.length,0);
 assert.equal(r.tiles,583);assert.equal(r.connectedTiles,r.tiles);assert.equal(r.edges,588);assert.equal(r.cycleRank,6);
 assert.equal(r.duplicateTiles,0);assert.equal(r.unmatchedPorts,0);assert.equal(r.prototypeRailTopRays,60);
 const tiles=new Map(r.records.map(t=>[t.position.join(','),t]));assert.equal(tiles.size,r.tiles);
 for(const t of tiles.values())for(const [x,y] of t.ports){
  const q=tiles.get([t.position[0]+1.5*x,t.position[1]+1.5*y].join(','));
  assert.ok(q&&q.ports.some(([a,b])=>a===-x&&b===-y));
 }
 for(const s of [...a.seams,...m.priorUnchangedSeams])assert.equal(s.failed,0);
 assert.equal(a.seams.length+m.priorUnchangedSeams.length,20);
 for(const old of Object.keys(m.replacedVariants))assert.ok(!m.placements.some(p=>p.pack===old));
});
test('R3 ship candidate keeps physical locked gate and isolated interior inspection',()=>{
 const name='r3-palace-sealed-ship',d=path.join(src,'native-fusion',name),r=json(path.join(d,'recipe.json')),a=json(path.join(d,'closed-gate-audit.json'));
 assert.equal(a.failed,0);assert.equal(a.rays,52);assert.equal(a.interiorInspectionOnly,true);
 assert.ok(r.routes.some(x=>x.id==='inside-inspection-only'));assert.ok(r.routes.some(x=>x.id==='ship-exterior-return'));
 const m=json(path.join(out,'native-fusion',name,name+'.chunk.json')),g=m.assets.find(x=>x.assetId.endsWith('.shell.locked-ship-gate'));
 assert.equal(g.kind,'dynamic-interactive');assert.equal(g.collision.supportRequired,false);
 const side=parseCollisionSidecar(json(fromUri(g.collision.uri)),g.assetId);assert.equal(side.floors.length,0);assert.ok(side.colliders.length>0);
});
test('full depth corridors preserve old rise and horizontal lengths with real tread evidence',()=>{
 for(const [id,length,drop] of [['minus140-to-minus165',134,25],['minus165-to-minus190',120,22.6]]){
  const dir=path.join(src,'native-assembly','depth-'+id),m=json(path.join(dir,'assembly.json')),r=json(path.join(dir,'route-audit.json'));
  const report=validateWorld(m.world,m.chunks);assert.equal(report.ok,true,JSON.stringify(report.errors));
  assert.equal(report.warnings.length,0,JSON.stringify(report.warnings));assert.equal(m.candidateOnly,true);
  assert.equal(r.length,length);assert.equal(r.heightDrop,drop);assert.equal(r.treads,200);assert.equal(r.treadRays,1224);assert.equal(r.failed,0);
  assert.equal(m.chunks.length,5);assert.equal(m.placements.length,22);assert.ok(r.maxDeviationFromOriginalAnalyticGrade<=.125);
  assert.ok(m.portals.every(p=>p.authority==='unbound'));
  const side=parseCollisionSidecar(json(path.join(dir,'placement-support.json')),'uw.c.depth.'+id);
  assert.equal(side.floors.length,202);assert.equal(toSupportColliders(side,'depth').truncated,false);
  for(const chunk of m.chunks)assert.ok(chunk.bounds.max[1]-chunk.bounds.min[1]<64);
 }
});
test('nineteen original and four R5 per-room UV2 bakes retain original mesh buffers and cache dependencies',()=>{
 const rootDir=path.join(src,'native-lighting');
 const rows=fs.readdirSync(rootDir,{withFileTypes:true}).filter(e=>e.isDirectory()).flatMap(e=>fs.readdirSync(path.join(rootDir,e.name)).filter(n=>n.endsWith('-bake.json')).map(n=>[e.name,n]));
 assert.equal(rows.filter(([name])=>!name.startsWith('r5-')).length,19);
 assert.equal(rows.filter(([name])=>name.startsWith('r5-')).length,4);
 for(const [name,file] of rows){
  const d=json(path.join(rootDir,name,file)),region=file.replace('-bake.json','');
  const m=json(path.join(out,'native-fusion',name,name+'.chunk.json')),a=m.assets.find(a=>a.assetId===d.sourceAssetId);
  assert.ok(a&&a.kind==='fixed-static');
  const orig=fs.readFileSync(fromUri(a.visual.lods[0].uri)),uv=fs.readFileSync(path.join(out,'native-lighting',name,region+'-uv2.glb'));
  const split=b=>{const n=b.readUInt32LE(12);return {j:JSON.parse(b.toString('utf8',20,20+n)),bin:b.subarray(28+n)}};
  const p=split(orig),q=split(uv);assert.equal(sha(orig),d.sourceSha256);assert.equal(sha(uv),d.uv2Sha256);assert.ok(q.bin.subarray(0,p.bin.length).equals(p.bin));
  for(const mesh of q.j.meshes)for(const prim of mesh.primitives)assert.equal(q.j.accessors[prim.attributes.TEXCOORD_1].count,q.j.accessors[prim.attributes.POSITION].count);
  const png=fs.readFileSync(path.join(out,'native-lighting',name,d.texture));assert.equal(sha(png),d.sha256);
  assert.equal(png.readUInt32BE(16),1024);assert.equal(png.readUInt32BE(20),1024);
  assert.ok(d.nonzeroIslandFraction>.08&&d.irradianceStd>0&&d.actualOccluderMeshes>0);
  assert.ok(/^[a-f0-9]{64}$/.test(d.dependencyHash));
 }
});
test('actual UV2 lightmap proof preserves original shell triangle buffers',()=>{
 const dir=path.join(out,'native-lighting/mine-camp-link'),e=json(path.join(src,'native-lighting/mine-camp-link/bake.json'));
 const m=json(path.join(out,'native-fusion/mine-camp-link/mine-camp-link.chunk.json'));
 const a=m.assets.find(a=>a.assetId===e.sourceAssetId);
 const original=fs.readFileSync(fromUri(a.visual.lods[0].uri)),uv2=fs.readFileSync(path.join(dir,'passage-uv2.glb'));
 const parse=b=>{const n=b.readUInt32LE(12);return {j:JSON.parse(b.toString('utf8',20,20+n)),bin:b.subarray(28+n)}};
 const p=parse(original),q=parse(uv2);
 assert.equal(sha(original),e.sourceSha256);assert.equal(sha(uv2),e.uv2Sha256);
 assert.ok(q.bin.subarray(0,p.bin.length).equals(p.bin));
 for(const mesh of q.j.meshes)for(const prim of mesh.primitives){
  const u=q.j.accessors[prim.attributes.TEXCOORD_1],v=q.j.bufferViews[u.bufferView];
  assert.equal(u.count,q.j.accessors[prim.attributes.POSITION].count);
  assert.equal(u.type,'VEC2');
  for(let i=0;i<u.count*2;i++){const x=q.bin.readFloatLE(v.byteOffset+i*4);assert.ok(x>=0&&x<=1)}
 }
 const png=fs.readFileSync(path.join(dir,e.texture));
 assert.equal(sha(png),e.sha256);assert.equal(png.readUInt32BE(16),512);assert.equal(png.readUInt32BE(20),512);
 assert.equal(e.texCoord,1);assert.equal(e.candidateOnly,true);assert.ok(e.nonzeroIslandFraction>.25);
 assert.ok(e.irradianceStd>0);assert.equal(e.actualOccluderMeshes,10);assert.equal(e.lightCount,2);
 assert.ok(e.bakeEngine.includes('DIRECT+INDIRECT'));
});
