/** Capture a separately identified diagnostic V asset, never overwrite R1.
 * Usage inside manager: node .../legacy-mine-production-art-export.mjs --capture
 * Read-only checks: --verify candidate.glb, or --self-test. */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {createServer} from 'node:http';
import {execFileSync} from 'node:child_process';

const sha=b=>createHash('sha256').update(b).digest('hex');
const originalPath='public/models/world-v4/legacy/original-return-r1/mine-cut.glb';
const originalSha='067d4bdca976ca860c9ea26b00414a3c6bd5b436f47c581bf65053f3aa943ffd';
const original=readFileSync(originalPath);
assert.equal(sha(original),originalSha);
const reference='dbd2c6e018a0fa989d333f3818a748050cdfc37b';
const owners=['town-c-r30-camp-art.ts','underground-domain-scene.ts','town-c-r30-return-shaft-trial.ts','town-c-r30-return-shaft-production.ts'].map(n=>'tools/voxel-tavern/town-blockout/'+n);
function parse(b){
 assert.equal(b.toString('ascii',0,4),'glTF');
 assert.equal(b.readUInt32LE(4),2);assert.equal(b.readUInt32LE(8),b.length);
 const n=b.readUInt32LE(12);assert.equal(b.toString('ascii',16,20),'JSON');assert.equal(b.toString('ascii',24+n,28+n),'BIN\0');
 return {j:JSON.parse(b.subarray(20,20+n)),bin:b.subarray(28+n)};
}
function accessor(d,i,type,component){
 const a=d.j.accessors[i],v=d.j.bufferViews[a.bufferView];
 assert.equal(a.type,type);assert.equal(a.componentType,component);assert.equal(v.buffer,0);assert.equal(a.sparse,undefined);
 const width={SCALAR:1,VEC2:2,VEC3:3}[type]*({5121:1,5123:2,5125:4,5126:4}[component]);
 const stride=v.byteStride??width,off=(v.byteOffset??0)+(a.byteOffset??0);assert(stride>=width);
 assert(off+(a.count-1)*stride+width<=d.bin.length);
 return {count:a.count,at:i=>{assert(i>=0&&i<a.count);const k=off+i*stride;return d.bin.subarray(k,k+width)}};
}
function signatures(d,withArt=false){
 const meshNodes=d.j.nodes.filter(n=>n.mesh!==undefined);
 assert.equal(meshNodes.length,1);assert.equal(d.j.meshes.length,1);
 const node=meshNodes[0],rows=[],seen=new Set(),textureSet=new Set();
 assert.equal(d.j.animations,undefined);assert.equal(d.j.skins,undefined);
 for(const p of d.j.meshes[node.mesh].primitives){
  assert.equal(p.mode??4,4);
  const vs=accessor(d,p.attributes.POSITION,'VEC3',5126),ns=accessor(d,p.attributes.NORMAL,'VEC3',5126);
  assert.equal(vs.count,ns.count);
  const ic=p.indices===undefined?undefined:d.j.accessors[p.indices].componentType;
  const is=ic===undefined?undefined:accessor(d,p.indices,'SCALAR',ic);
  const iAt=k=>is?is.at(k).readUIntLE(0,is.at(k).length):k;
  const count=is?.count??vs.count;assert.equal(count%3,0);
  if(withArt){
   assert(!seen.has(p.material),'one primitive per original material');seen.add(p.material);
   const uv=accessor(d,p.attributes.TEXCOORD_0,'VEC2',5126);
   assert.equal(uv.count,vs.count);
   for(let k=0;k<uv.count;k++)assert(Number.isFinite(uv.at(k).readFloatLE(0))&&Number.isFinite(uv.at(k).readFloatLE(4)));
   const mat=d.j.materials[p.material];assert.equal(mat.doubleSided,true);
   const tex=mat.pbrMetallicRoughness?.baseColorTexture;
   if(tex){
    const t=d.j.textures[tex.index],s=d.j.samplers[t.sampler],im=d.j.images[t.source];
    assert.equal(s.magFilter,9728);assert.equal(s.minFilter,9728);assert.equal(s.wrapS??10497,10497);assert.equal(s.wrapT??10497,10497);
    assert.notEqual(im.bufferView,undefined);assert.equal(im.uri,undefined);assert.equal(im.mimeType,'image/png');
    textureSet.add(t.source);
   }
  }
  for(let i=0;i<count;i+=3){
   const ids=[iAt(i),iAt(i+1),iAt(i+2)];
   rows.push(ids.map(k=>vs.at(k).toString('hex')+ns.at(k).toString('hex')).join(''));
  }
 }
 if(withArt){assert(seen.size>=2&&seen.size<=4);assert(textureSet.size>=1&&textureSet.size<=3);}
 return {matrix:node.matrix,rows:rows.sort(),materials:seen.size,textures:textureSet.size};
}
const base=signatures(parse(original));assert.equal(base.rows.length,16882);
const compare=(candidate)=>{
 const r=signatures(parse(candidate),true);assert.deepEqual(r.matrix,base.matrix);
 assert.deepEqual(r.rows,base.rows,'same ordered vertex/normal bytes per triangle, including winding and multiplicity');
 return {positionsNormalsAndWindingIdentical:true,triangles:r.rows.length,materials:r.materials,textures:r.textures};
};
if(process.argv[2]==='--self-test'){
 const altered=Buffer.from(original);const d=parse(altered);const p=d.j.meshes[0].primitives[0];
 const a=d.j.accessors[p.attributes.POSITION],v=d.j.bufferViews[a.bufferView];
 const k=(v.byteOffset??0)+(a.byteOffset??0);d.bin.writeFloatLE(d.bin.readFloatLE(k)+.25,k);
 assert.notDeepEqual(signatures(d).rows,base.rows);
 assert.throws(()=>compare(original),'textureless trial R1 must not pass the appearance checker');
 console.log(JSON.stringify({status:'PASS',referenceTriangles:base.rows.length}));
}else if(process.argv[2]==='--verify'){
 console.log(JSON.stringify(compare(readFileSync(process.argv[3]))));
}else if(process.argv[2]==='--capture'){
 const scratch=process.env.DEVSPACE_MANAGED_TEMP;assert(scratch,'manager workspace required');
 for(const p of owners){
  const hash=cmd=>execFileSync('git',cmd,{encoding:'utf8'}).trim();
  assert.equal(hash(['hash-object',p]),hash(['rev-parse',reference+':'+p]),'production material source drift: '+p);
 }
 const {build}=await import('esbuild'),{chromium}=await import('playwright');
 const bundle=(await build({entryPoints:['tools/asset-pipeline/import-source/legacy-mine-production-art-export.browser.ts'],bundle:true,write:false,platform:'browser',format:'esm'})).outputFiles[0].text;
 const server=createServer((req,res)=>{
  if(req.url==='/'){res.setHeader('Content-Type','text/html');return res.end('<script type="module" src="/capture.js"></script>');}
  if(req.url==='/capture.js'){res.setHeader('Content-Type','text/javascript');return res.end(bundle);}
  res.writeHead(404).end();
 });
 let browser;
 try{
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH??'C:/Program Files/Google/Chrome/Application/chrome.exe',args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  const page=await browser.newPage();
  page.on('pageerror',e=>console.error(e.message));
  await page.goto('http://127.0.0.1:'+server.address().port+'/');
  await page.waitForFunction(()=>typeof window.captureOriginalProductionRock==='function');
  const {base64,...metrics}=await page.evaluate(()=>window.captureOriginalProductionRock());
  const candidate=Buffer.from(base64,'base64'),proof=compare(candidate),dir=join(scratch,'evidence');
  mkdirSync(dir,{recursive:true});
  writeFileSync(join(dir,'production-rock-v-candidate.glb'),candidate,{flag:'wx'});
  const result={source:reference,sourcePin:originalSha,sha256:sha(candidate),bytes:candidate.length,authority:'none',defaultMount:false,...metrics,...proof};
  writeFileSync(join(dir,'production-rock-v-candidate.json'),JSON.stringify(result,null,2),{flag:'wx'});
  console.log(JSON.stringify(result));
 }finally{await browser?.close();await new Promise(r=>server.close(r));}
}else throw Error('Specify --self-test, --verify path, or --capture');
