import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {performance} from 'node:perf_hooks';
import ts from 'typescript';
import * as current from '../../../tools/asset-pipeline/import-source/sky-space-core/combat.ts';
import {SHIPS} from '../../../tools/asset-pipeline/import-source/sky-space-core/flight.ts';
import type {ShipRole} from '../../../tools/asset-pipeline/import-source/sky-space-core/flight.ts';
const base='76798e63c64b17f2f971f188543473f507b629c1',dir='tools/asset-pipeline/import-source/sky-space-core';
const source=execFileSync('git',['show',base+':'+dir+'/combat.ts'],{encoding:'utf8'});
const js=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText.replace(/from ['"](\.\/[^'"]+)['"]/g,(_,p)=>'from '+JSON.stringify(pathToFileURL(resolve(dir,p)).href));
const original=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64')) as typeof current;
const permit={device:'pc',scope:'offline-candidate',allow:true} as const;
const roles=Object.keys(SHIPS) as ShipRole[],modes=['escort','defense'] as const,seeds=['D-F4-42','D-F4-loss','d20-replay-20261206'];
test('all four roles and both missions: every fixed tick matches pinned original combat',()=>{
 let ticks=0;const rows=[];
 for(const role of roles)for(const mode of modes)for(const seed of seeds){
  let a=original.createBattle(mode,seed,role,permit),b=current.createBattle(mode,seed,role,permit);
  while(a.outcome==='active'){
   const pilot=original.assistedPilot(a);assert.deepEqual(current.assistedPilot(b),pilot);
   a=original.tickBattle(a,pilot);b=current.tickBattle(b,pilot);assert.deepEqual(b,a);ticks++;
  }
  assert.notEqual(b.outcome,'active');
  rows.push({role,mode,seed,tick:b.tick,outcome:b.outcome,hits:b.playerHits,damage:b.playerDamage});
 }
 console.log('D20_EQUIVALENCE '+JSON.stringify({base,cases:rows.length,ticks,rows,bitExact:true,candidateOnly:true,mountAllowed:false}));
});
test('bounded CPU benchmark for identical seeded four-role workloads',()=>{
 const run=(api:typeof current)=>{
  const start=performance.now();let ticks=0;
  for(const role of roles)for(const mode of modes){
   let s=api.createBattle(mode,seeds[0]!,role,permit);
   while(s.outcome==='active'){s=api.tickBattle(s,api.assistedPilot(s));ticks++;}
  }
  return {ms:performance.now()-start,ticks};
 };
 run(original);run(current);
 const rows=[];
 for(let i=0;i<3;i++){const a=run(i%2===0?original:current),b=run(i%2===0?current:original),old=i%2===0?a:b,next=i%2===0?b:a;assert.equal(old.ticks,next.ticks);rows.push({oldMs:old.ms,newMs:next.ms,ticks:old.ticks});}
 console.log('D20_BENCHMARK '+JSON.stringify({rows,scope:'CPU pure combat reducer and AI, not production FPS'}));
});
