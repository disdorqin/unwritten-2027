/** Deterministic distribution of the one C17 browser kernel and selection.
 * No second terrain implementation, no Node IR comparison in browser. */
import {build} from 'esbuild';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const lab='tools/asset-pipeline/import-source/space-terrain-lab/';
const target='public/models/world-v4/terrain/';
const dest='src/client/engine/world/';
const sha=b=>createHash('sha256').update(b).digest('hex');
const donor=Buffer.concat([0,1,2].map(i=>Buffer.from(readFileSync(lab+'vendor/cosmos-terrain/pkg/wasm-part-'+i+'.b64','utf8').trim(),'base64')));
assert.equal(donor.length,50954);assert.equal(sha(donor),'5527114c5ab508e692b5028f6d08bd12bde431ce8fa2d4087f38418c49c80a9d');
// Redact only equal-length Rust debug paths *before* deriving the served
// filename and SHA. A post-build rewrite invalidates the runtime's pin.
const wasm=Buffer.from(donor.toString('latin1').replaceAll('/home/barth','/q2buildsrc'),'latin1');
assert.equal(wasm.length,donor.length);
const before=await WebAssembly.compile(donor),after=await WebAssembly.compile(wasm);
for(const view of [WebAssembly.Module.imports,WebAssembly.Module.exports])assert.deepEqual(view(after),view(before));
const opts={bundle:true,platform:'browser',target:'es2022',minify:true,define:{__UW_COSMOS_WASM_SHA__:JSON.stringify(sha(wasm))},legalComments:'inline',tsconfig:lab+'tsconfig.json',write:false,metafile:true};
const main=await build({...opts,format:'esm',entryPoints:[lab+'runtime-exports.ts']});
const worker=await build({...opts,format:'iife',entryPoints:[lab+'browser-worker.ts']});
for(const r of [main,worker]){
 assert(!Object.keys(r.metafile.inputs).some(p=>p.endsWith('/engines.ts')),'Node comparison leaked into runtime');
 assert(r.outputFiles.length===1);
}
mkdirSync(target,{recursive:true});
const m=main.outputFiles[0].contents,w=worker.outputFiles[0].contents;
const workerName='cosmos-worker-'+sha(w).slice(0,16)+'.js',wasmName='cosmos-'+sha(wasm).slice(0,16)+'.wasm';
writeFileSync(dest+'cosmos-selection.generated.js',m);
writeFileSync(target+workerName,w);
writeFileSync(target+wasmName,wasm);
const manifest={schemaVersion:1,canonicalRevision:'10d95a4bb477e03b532bb0da8b4ddf492a323554',mainSha256:sha(m),worker:{uri:'/models/world-v4/terrain/'+workerName,sha256:sha(w),bytes:w.byteLength},wasm:{uri:'/models/world-v4/terrain/'+wasmName,sha256:sha(wasm),bytes:wasm.length},authority:'none',candidateOnly:true};
writeFileSync(dest+'cosmos-runtime-artifacts.generated.json',JSON.stringify(manifest,null,2)+'\n');
console.log(JSON.stringify(manifest));
