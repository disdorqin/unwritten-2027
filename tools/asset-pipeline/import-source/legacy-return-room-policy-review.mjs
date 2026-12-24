/** Offline source-only extraction. No live host or transport authority. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {compileFunction} from 'node:vm';
import {resolve} from 'node:path';
import ts from 'typescript';
import {Group} from 'three';
import {firstMineConnectionDatum} from '../../../src/shared/underground-second-mine-presence-domain.ts';
const path='tools/voxel-tavern/town-blockout/town-c-r30-return-relocation-candidate.ts';
const q1='c71d1549a3034087df9352ad4adb532ecdde3fa6';
const receipt=JSON.parse(execFileSync('git',['show',q1+':assets-source/world-v4/legacy/q1/q1-return-shaft-route.json'],{encoding:'utf8'}));
// The shipping host now carries guarded first-shaft mounting, an exact ray
// cache, and protected return transport. Its identities are checked separately:
// historic receipt hashes and the geometry extracted below must never change.
const reviewedHost={
 'tools/voxel-tavern/town-blockout/underground-domain-host.ts':'44cddf60ec543ae55075c7028baa9fcca0a078ba',
 // Re-reviewed against the immutable Q1 source above: the e747 integration
 // adds cached winch rays, scoped water pickaxe miss, the existing normal
 // walking cadence bound after the original automatic posture sweep, and
 // the original pump lid target. None modifies the receiving room geometry,
 // return landing datum or transfer policy. Retain the exact new host pin;
 // the historical reviewed hash was 3a1fa9886491561a202d9a7109e73b5937c057de.
 'tools/voxel-tavern/town-blockout/mounted-presence-underground.ts':'73d99702fb3373579adcc15f8fe36e4a49e9d147',
 'src/presence/underground-return-transport.ts':'6a124aa62804ba90ee4dddd2f449cdaa44779296',
};
const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim();
for(const [file,sha] of Object.entries(receipt.sources)){
 assert.equal(git('rev-parse',q1+':'+file),sha,'immutable Q1 source '+file);
 assert.equal(git('hash-object',file),reviewedHost[file]??sha,'candidate source drift '+file);
}
assert.equal(git('hash-object','tools/voxel-tavern/town-blockout/mounted-winch-probe-cache.ts'),'3b2491bac0f584ad2671a607a709450d0feb854b','candidate winch cache drift');
const file=resolve(path),source=readFileSync(file,'utf8'),needle='lamps,passageAt,survey:';
assert.equal(source.split(needle).length,2);
const code=ts.transpileModule(source.replace(needle,'lamps,passageAt,review:{parts,xs,zs},survey:'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const e={};compileFunction(code,['exports','require'])(e,createRequire(file));
const room=e.mountR30ReturnRelocationCandidate(new Group(),{joinedTrial:true});
try {
 const plan=e.r30ReturnRelocationCandidate;
 for(const key of ['east','north','height'])assert.ok(Math.abs(room.survey.call[key]-receipt.anchors['underground/mine'][key])<1e-8);
 const policy={schemaVersion:1,candidateOnly:true,mountAllowed:false,entryAllowed:false,authority:'none',q1,source:receipt.sources,datum:firstMineConnectionDatum,plan:{rooms:plan.rooms,offset:plan.offset,path:plan.path,approach:plan.approach,ceiling:plan.ceiling},xs:room.review.xs,zs:room.review.zs,parts:room.review.parts.filter(p=>p.y+p.h/2-(-90-(p.z-12)*.05)>.025).map(({x,y,z,w,h,d})=>({x,y,z,w,h,d})),anchors:receipt.anchors};
 console.log(JSON.stringify(policy));
}finally{room.dispose()}
