import {execFileSync} from 'node:child_process';
import {planets,IR,CJ,WASM_SHA} from './engines.ts';
import {availableParallelism,cpus,totalmem,platform,release} from 'node:os';
const base='tools/asset-pipeline/import-source/space-terrain-lab/';
const records=[];let seq;const profile=process.argv[2]??'raw';
for(const p of planets)for(let trial=0;trial<3;trial++)for(const engine of trial%2===0?['cosmos','inertialref']:['inertialref','cosmos']){
 const out=execFileSync(process.execPath,['node_modules/tsx/dist/cli.mjs','--tsconfig',base+'tsconfig.json',base+'benchmark.ts',engine,p.id,profile],{encoding:'utf8',timeout:120000});
 const row=JSON.parse(out.trim());seq=row.requestSequence;records.push({...row.results[0],trial:trial+1});
}
const quantile=(a:number[],q:number)=>[...a].sort((x,y)=>x-y)[Math.ceil(a.length*q)-1];
const summary=planets.flatMap(p=>['inertialref','cosmos'].map(engine=>{
 const rr=records.filter(x=>x.engine===engine&&x.planet===p.id),cold=rr.flatMap(x=>x.coldMs),warm=rr.flatMap(x=>x.warmMs);
 return {engine,planet:p.id,repeats:rr.length,coldSamples:cold.length,warmSamples:warm.length,coldP50ms:quantile(cold,.5),coldP95ms:quantile(cold,.95),coldMaxMs:Math.max(...cold),warmP95ms:quantile(warm,.95),nativeP50ms:quantile(rr.map(x=>x.nativeBuildMs),.5),copyP95ms:quantile(rr.map(x=>x.copyMs),.95),localTransferP95ms:quantile(rr.map(x=>x.localTransferMs),.95),rssDeltaMaxBytes:Math.max(...rr.map(x=>x.rssDeltaBytes)),heapDeltaMaxBytes:Math.max(...rr.map(x=>x.heapDeltaBytes)),arrayBuffersDeltaMaxBytes:Math.max(...rr.map(x=>x.arrayBuffersDeltaBytes)),sameHashAcrossProcesses:rr.every(x=>x.sameHash&&x.hash===rr[0].hash),cacheBytes:rr[0].cacheBytes,cacheHitsPerRun:rr[0].cacheHits,patchBytes:rr[0].patchBytes};}));
console.log(JSON.stringify({candidateOnly:true,mountAllowed:false,environment:{node:process.version,platform:platform(),release:release(),cpu:cpus()[0].model,logical:availableParallelism(),ramBytes:totalmem()},IR,CJ,WASM_SHA,planets,profile,resolution:65,requestSequence:seq,summary,records,scope:'Each process independent; allocation deltas are not peak RSS, GPU or VRAM. Fixed area profiles are lab inputs, not existing planet replacements.'}));
