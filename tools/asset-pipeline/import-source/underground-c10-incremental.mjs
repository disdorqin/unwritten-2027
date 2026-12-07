// Only the new F1 and C03 geometry; original C6 and S remain unchanged.
import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';import assert from 'node:assert/strict';
const p='assets-source/world-v4/underground/c6-pre/',out=p+'c10-incremental/',read=f=>JSON.parse(fs.readFileSync(f,'utf8')),hash=b=>crypto.createHash('sha256').update(b).digest('hex'),dump=(f,d)=>{fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,JSON.stringify(d,null,2)+'\n')};
const packs=[...read(p+'f1-frontier-caps.json').caps,...read(p+'f1-interiors.json').overlays,read(p+'f1-upper-ring.json'),...read(p+'c03-crystal-closures.json').assets];
const deps=new Map(),manifests=[];
for(const pack of packs){const raw=fs.readFileSync(pack.manifest);assert.equal(hash(raw),pack.manifestSha256);manifests.push({pack:pack.pack,uri:pack.manifest,sha256:pack.manifestSha256});
for(const [uri,d] of Object.entries(pack.dependencies??pack.resourceDependencies)){const b=fs.readFileSync('public'+uri);assert.equal(hash(b),d.sha256);assert.equal(b.length,d.bytes);if(deps.has(uri))assert.deepEqual(deps.get(uri),d);deps.set(uri,d);}
}
const groups=[...deps].filter(([uri,d])=>d.kind==='V'&&uri.endsWith('.glb')).map(([uri,d])=>({uri,...d})).sort((a,b)=>a.uri.localeCompare(b.uri));
const catalog={candidateOnly:true,mountAllowed:false,manifests,groups,dependencyCount:deps.size,supportCount:[...deps.values()].filter(d=>d.kind==='S').length,sourceRegistrySha256:hash(fs.readFileSync(p+'registry-candidate.json'))};
if(!process.argv.includes('--verify')){dump(out+'catalog.json',catalog);console.log('CATALOG',groups.length,deps.size);process.exit(0);}
assert.deepEqual(read(out+'catalog.json'),catalog);
const m=read(out+'meshopt-catalog.json');assert.equal(m.rows.length,groups.length);
const selected=m.rows.map(r=>{const g=groups.find(g=>g.uri===r.sourceUri);assert(g);assert.equal(g.sha256,r.sourceSha256);assert.equal(hash(fs.readFileSync('public'+r.uri)),r.sha256);assert.equal(r.exactDecoded,true);return {sourceUri:r.sourceUri,selectedUri:r.bytes<r.rawBytes?r.uri:r.sourceUri,rawBytes:r.rawBytes,selectedBytes:Math.min(r.rawBytes,r.bytes),fallback:r.sourceUri};});
const stats={packs:packs.length,uniqueDependencies:deps.size,independentS:catalog.supportCount,glbs:groups.length,exactViews:m.stats.bufferViews,rawBytes:m.stats.rawBytes,allCompressedBytes:m.stats.compressedBytes,selectedBytes:selected.reduce((n,r)=>n+r.selectedBytes,0),beneficial:selected.filter(r=>r.selectedUri!==r.sourceUri).length};
dump(out+'selection.json',{candidateOnly:true,mountAllowed:false,stats,selected,scope:'Optional meshopt only if smaller and approved by AB consumer; originals remain default; no S or base registry mutation; no GPU timing/light bake claim.'});console.log(JSON.stringify(stats));
