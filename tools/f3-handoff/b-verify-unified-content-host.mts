/** Read-only application of the fixed-base handoff, checking every old
 * line and TypeScript's actual checker without touching the public host. */
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import ts from 'typescript';
const file='src/client/engine/vertical-slice-main.ts',base='25e29a990212db49a75430cbadde85664c4876ee';
const original=execFileSync('git',['show',base+':'+file],{encoding:'utf8',maxBuffer:8*1024*1024}).replace(/\r/g,'');
const lines=original.split('\n'),out:string[]=[];
const patch=readFileSync('tools/f3-handoff/b-original-content-unified-host.patch','utf8').replace(/\r/g,'').split('\n');
let at=0,hunks=0,adds=0,removed=0;
for(let i=3;i<patch.length;){
 if(!patch[i]){i++;continue;}
 const h=patch[i++]!.match(/^@@ -(\d+),(\d+) \+(\d+),(\d+) @@/);assert(h);
 const start=Number(h[1])-1;assert(start>=at);out.push(...lines.slice(at,start));at=start;
 let old=0,next=0;
 while(i<patch.length&&!patch[i]!.startsWith('@@ ')){
  const l=patch[i++]!;if(!l&&i===patch.length)break;
  if(l.startsWith('+')){out.push(l.slice(1));adds++;next++;continue;}
  assert(l.startsWith(' ')||l.startsWith('-')||l==='');
  assert.equal(lines[at++],l.slice(1),'base context line '+at);old++;
  if(l.startsWith('-'))removed++;else{out.push(l.slice(1));next++;}
 }
 assert.equal(old,+h[2]!);assert.equal(next,+h[4]!);hunks++;
}
out.push(...lines.slice(at));const merged=out.join('\n');
for(const name of ['createOriginalTownLightTrail','createOriginalTownClockFace','createOriginalPostPlaques','createOriginalStreetLamps','createOriginalPlazaScenery','createOriginalTownClouds','createOriginalTownWindows','createOriginalFirstMineDeepWorksArt','createOriginalCraterFloorWorklights']){
 assert.equal(merged.split(name).length-1,2,name+' import and constructor exactly once');
}
assert(merged.includes("state.nearbyInteraction ? 'E · 与钟楼铃场互动' : trailLight ? 'E · 点亮'+trailLight.label : windowLight ? 'E · '+windowLight.label"));
console.log(JSON.stringify({base,hunks,adds,removed,publicHostUntouched:true}));
const config=ts.readConfigFile('tsconfig.json',ts.sys.readFile),cfg=ts.parseJsonConfigFileContent(config.config,ts.sys,'.');
// B's worktree predates some F7 presence/transport changes. Use the actual
// immutable base versions of files that F7 added/changed, while retaining
// B-only additions. No synthetic type stubs and no writes to the checkout.
const overlay=new Map<string,string>([[resolve(file).toLowerCase(),merged]]);
const changed=execFileSync('git',['diff','--name-only','--diff-filter=AM','HEAD',base,'--','src','tools'],{encoding:'utf8'}).split(/\r?\n/).filter(p=>/\.(ts|mts|json)$/.test(p)&&p!==file);
for(const p of changed)overlay.set(resolve(p).toLowerCase(),execFileSync('git',['show',base+':'+p],{encoding:'utf8',maxBuffer:16*1024*1024}));
const host=ts.createCompilerHost(cfg.options),get=host.getSourceFile.bind(host),exists=host.fileExists.bind(host),read=host.readFile.bind(host);
host.fileExists=name=>overlay.has(resolve(name).toLowerCase())||exists(name);
host.readFile=name=>overlay.get(resolve(name).toLowerCase())??read(name);
host.getSourceFile=(name,lang,onError,fresh)=>{const content=overlay.get(resolve(name).toLowerCase());return content===undefined?get(name,lang,onError,fresh):ts.createSourceFile(name,content,lang,true);};
console.log('Actual fixed-main dependency overlays: '+changed.length);
const program=ts.createProgram([file],cfg.options,host);
const d=ts.getPreEmitDiagnostics(program);
if(d.length){console.log(ts.formatDiagnosticsWithColorAndContext(d,{getCurrentDirectory:ts.sys.getCurrentDirectory,getCanonicalFileName:x=>x,getNewLine:()=>ts.sys.newLine}));process.exitCode=1;}
console.log('B combined host + actual dependency typecheck: '+d.length+' diagnostics');
