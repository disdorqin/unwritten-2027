#!/usr/bin/env node
'use strict';
// Pure build identity attestation for a disposable, already-built town-preview dist.
// Prints the marker deriving from Vite output; never takes an unchecked release env.
const fs=require('node:fs/promises'),path=require('node:path'),crypto=require('node:crypto');
const ident=/^[0-9a-f]{40}$/;
const asset=/^\/assets\/[A-Za-z0-9_.-]+-[A-Za-z0-9_-]{8,64}\.(?:m?js|css)$/;
async function attest(root, expected){
  if(!ident.test(expected??''))throw Error('expected exact pinned source SHA');
  root=await fs.realpath(root);
  const html=path.join(root,'town-blockout.html'),manifest=path.join(root,'town-static-cache-manifest.json');
  for(const file of [html,manifest])if(await fs.realpath(file)!==file||!(await fs.stat(file)).isFile())throw Error('build file is missing or not inside dist');
  const index=await fs.readFile(html,'utf8');
  const ready=JSON.parse(await fs.readFile(manifest,'utf8'));
  if(ready.schema!==1||ready.release!==expected||!Array.isArray(ready.entry)||!Array.isArray(ready.assets)||
    ready.entry.length<1||ready.entry.length>12||ready.assets.length>2048)throw Error('build manifest schema or exact revision mismatch');
  if(new Set(ready.entry).size!==ready.entry.length)throw Error('duplicate entry bundle path');
  if(!ready.entry.some(x=>typeof x==='string'&&asset.test(x)&&/\.m?js$/.test(x)&&index.includes(x)))
    throw Error('production HTML does not refer to a declared executable entry asset');
  for(const key of ready.entry){
    if(typeof key!=='string'||!asset.test(key))throw Error('invalid emitted entry asset path');
    const matches=ready.assets.filter(x=>x?.path===key);
    if(matches.length!==1)throw Error('entry asset missing or duplicated in manifest');
    const meta=matches[0], file=path.join(root,key.slice(1));
    if(await fs.realpath(file)!==file||!(await fs.stat(file)).isFile())throw Error('entry asset leaves dist or is not a file');
    const raw=await fs.readFile(file);
    if(raw.length!==meta.bytes||crypto.createHash('sha256').update(raw).digest('hex')!==meta.sha256)
      throw Error('built asset failed byte/hash validation: '+key);
  }
  return 'town-preview '+ready.release;
}
module.exports={attest};
if(require.main===module){
  const [dist,sha,...rest]=process.argv.slice(2);
  if(!dist||!sha||rest.length){console.error('Usage: node town-qa-release-marker.cjs path/to/disposable/dist full_sha');process.exitCode=64;}
  else attest(dist,sha).then(x=>console.log(x)).catch(e=>{console.error(e.message);process.exitCode=1;});
}
