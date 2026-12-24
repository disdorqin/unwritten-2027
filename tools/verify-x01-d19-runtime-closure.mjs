// Actual X01/D19 Node runtime reader closure, not a replacement gameplay test.
// Run inside the final OCI; --context also proves the tracked Docker COPY list.
// Empty temporary journal only, never a guest, departure or authorization.
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,readdirSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {loadX01StaticHull} from './asset-pipeline/import-source/sky-space-core/x01-static-hull.ts';
import {originalX01Prelaunch,X01_BERTH_HANDOFF_TICK} from './voxel-tavern/town-blockout/x01-prelaunch.ts';
import {createX01SpaceMissionHost} from './voxel-tavern/town-blockout/x01-space-mission-host.ts';
import {readD19LandingSource,D19_LANDING_SOURCE_PINS} from '../src/shared/world-v4/space/d19-landing-source.ts';
import {readVerifiedD19Threshold,D19_THRESHOLD_REGISTRY} from '../src/shared/world-v4/space/d19-threshold-source.ts';
import {readVerifiedD09Candidate} from '../src/shared/world-v4/space/d09-hatch-geometry.ts';
import {readVerifiedD09Ship,attachD19Threshold,attachD19BerthSupport,readD19BerthRoute,D19_BERTH_ROUTE_PIN,D19_BERTH_MOTION_PINS} from '../src/shared/world-v4/space/d09-expedition-support.ts';
import {createD09DynamicResourceOwner} from '../src/presence/d09-dynamic-resource-owner.ts';
const paths=new Set();
const read=path=>{
 assert(typeof path==='string'&&!path.startsWith('/')&&!path.split('/').some(x=>x==='..'||x==='.'),'unexpected runtime path '+path);
 paths.add(path);
 return readFileSync(path);
};
const text=new Set([...D19_LANDING_SOURCE_PINS.map(x=>x[0]).filter(p=>p.endsWith('.json')),D19_BERTH_ROUTE_PIN.path,...D19_BERTH_MOTION_PINS.map(x=>x.path)]);
async function native(name){
 const raw=read(name.startsWith('/models/')?'public'+name:name);
 return Uint8Array.from(text.has(name)?Buffer.from(raw.toString('utf8').replaceAll('\r\n','\n')):raw).buffer;
}
const hull=loadX01StaticHull(read),original=originalX01Prelaunch(hull,read);
assert.equal(hull.checkedSources,247);
assert.equal(paths.size,259);
assert.equal(original.complete(X01_BERTH_HANDOFF_TICK).tick,X01_BERTH_HANDOFF_TICK);
const journal=mkdtempSync(join(tmpdir(),'uw4-x01-package-'));
try{
 const host=createX01SpaceMissionHost({dir:journal,read,requireDynamicBerth:true});
 try{assert.equal(host.sourceSelectionDigest(),D19_THRESHOLD_REGISTRY);assert.equal(host.physicalBerthOccupied(),false);assert.deepEqual(readdirSync(journal),[]);}
 finally{host.dispose();}
}finally{rmSync(journal,{recursive:true,force:true});}
const hostPaths=paths.size;
const [landing,threshold,hatch,base,route]=await Promise.all([readD19LandingSource(native),readVerifiedD19Threshold(native,true),readVerifiedD09Candidate(native),readVerifiedD09Ship('expedition',native),readD19BerthRoute(native)]);
const selected=attachD19BerthSupport(attachD19Threshold(base,threshold),landing,route.initialFold,route);
const dynamic=createD09DynamicResourceOwner({landing,hatch,pose:original.pose,readVisual:native,visualReady:()=>false});
let staged;
try{
 assert.equal(await dynamic.prepareSelection(selected),selected);
 staged=dynamic.visualState();assert(staged);assert.equal(staged.tick,0);assert.equal(staged.roots.length,25);assert(staged.sourceCount>0&&staged.supportCount>0);
 // The fake presentation callback is deliberately false; no live recipient,
 // leased cockpit or departure is constructed.
}finally{dynamic.retireSelection(selected);}
assert.equal(dynamic.visualState(),undefined);
// Catch future packaging omissions before a long OCI build. Actual runtime
// image invokes this file without --context and reads every path directly.
if(process.argv.includes('--context')){
 const df=readFileSync('tools/Dockerfile.v4-candidate','utf8'),ignore=readFileSync('tools/Dockerfile.v4-candidate.dockerignore','utf8');
 const copies=df.split(/\r?\n/).filter(x=>x.startsWith('COPY ')&&!x.startsWith('COPY --')).flatMap(x=>x.split(/\s+/).slice(1,-1));
 const covers=(p,rule)=>rule.endsWith('/')?p.startsWith(rule):rule.includes('*')?new RegExp('^'+rule.replace(/[.+?^${}()|[\]\\]/g,'\\$&').replaceAll('*','[^/]*')+'$').test(p):rule===p;
 for(const p of paths){
  assert(copies.some(x=>covers(p,x)),'runtime path missing exact Docker COPY: '+p);
  if(p.startsWith('assets-source/')){
   // These restricted source directories must be admitted by explicit
   // allowlist or intentionally copied-and-allowed subtree, never '*'.
   const allowed=ignore.split(/\r?\n/).filter(x=>x.startsWith('!')).map(x=>x.slice(1));
   assert(allowed.some(x=>x===p||x.endsWith('/**')&&p.startsWith(x.slice(0,-2))||x.includes('*')&&covers(p,x)),'runtime source missing Dockerfile context allowlist: '+p);
  }
 }
}
console.log(JSON.stringify({scope:'read-only actual X01/D19 runtime package; no guest, no launch',staticHullPins:hull.checkedSources,staticPrelaunchPaths:259,actualHostPaths:hostPaths,dynamicSourcePaths:paths.size,encodedVisualPins:staged.sourceCount,visualRoots:staged.roots.length,analyticSupport:staged.supportCount,handoffTick:X01_BERTH_HANDOFF_TICK,retired:true,contextChecked:process.argv.includes('--context')}));
