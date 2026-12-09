/* D6 offline tests against exact AB git blobs, never a running server. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
const root=process.cwd(),out=path.join(root,'assets-source/world-v4/review-d6-pre');
const read=f=>JSON.parse(fs.readFileSync(f,'utf8'));
const sha=b=>createHash('sha256').update(b).digest('hex');
const a=read(path.join(out,'activities-candidate.json')),r=read(path.join(out,'registry-candidate.json'));
assert(a.candidateOnly&&!a.mountAllowed&&a.referenceAB===r.referenceAB);
for(const [f,s] of Object.entries(a.sourceHashes))assert.equal(sha(execFileSync('git',['show',a.referenceAB+':'+f],{maxBuffer:20*1024*1024})),s.sha256);
const cache=path.join(root,'.evidence/d6-pre-ab-contract',a.referenceAB);
const T='tools/voxel-tavern/town-blockout/';
const files=['src/shared/goal-b-flight-wire.ts','src/shared/goal-b-sky-wing-wire.ts','src/shared/goal-b-elevator-wire.ts','src/shared/starport-assembly.ts','src/shared/aircraft-flight.ts','src/shared/snow-wing.ts','src/shared/idempotent-request-cache.ts','src/presence/orbital-gates.ts','src/presence/world-domain-registry.ts',...['goal-b-expedition-manifest.ts','goal-b-expedition-transfer-adapter.ts','goal-b-expedition-transfer-policy.ts','goal-b-mounted-orbital-gate.ts'].map(f=>T+f)];
for(const f of files){const p=path.join(cache,f);fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,execFileSync('git',['show',a.referenceAB+':'+f]));}
const imp=f=>import(pathToFileURL(path.join(cache,f)).href);
const flight=await imp(files[0]),wing=await imp(files[1]),lift=await imp(files[2]);
let count=0;function check(fn,yes,no){for(const x of yes){assert.equal(fn(x),true,JSON.stringify(x));count++;}for(const x of no){assert.equal(fn(x),false,JSON.stringify(x));count++;}}
check(flight.validGoalBFlightIntent,[{action:'place',part:'snow-wing'},{action:'ignite'},{action:'launch'},{action:'release'},{action:'controls',controls:{sequence:1,pitch:.1,turn:-.2,throttle:'cruise'}}],[{action:'place',part:'spaceship'},{action:'launch',landing:{east:1}},{action:'dock'},{action:'controls',controls:{sequence:-1,pitch:0,turn:0,throttle:'full'}},{action:'controls',controls:{sequence:1,pitch:2,turn:0,throttle:'full'}}]);
check(wing.validSkyWingIntent,[{action:'launch'},{action:'release'},{action:'controls',controls:{sequence:2,pitch:.15,turn:0}}],[{action:'launch',domainId:'candidate-x04'},{action:'land',targetDomain:'candidate-x04'},{action:'controls',controls:{sequence:1,pitch:0,turn:0,throttle:'full'}}]);
check(lift.validElevatorIntent,[{action:'call',target:'lower'},{action:'ride',target:'upper'},{action:'exit'}],[{action:'ride',target:'new-ship'},{action:'exit',foot:{east:0,north:0,height:0}},{action:'call',target:'fourth'}]);
const {goalBExpeditionManifests,validateGoalBExpeditionManifest}=await imp(T+'goal-b-expedition-manifest.ts');
const {defaultPresenceWorldDomains}=await imp('src/presence/world-domain-registry.ts');
const old=new Map(defaultPresenceWorldDomains.map(x=>[x.id,x]));
const policy=await imp(T+'goal-b-expedition-transfer-policy.ts');
const orbital=await imp(T+'goal-b-mounted-orbital-gate.ts');
const pose={east:0,north:0,height:0,yaw:0},req=(s,t)=>({sourceDomain:s,targetDomain:t,principalId:'fixture',playerId:'fixture',requestId:'test',sourceRevision:1,acceptedPose:pose});
const denied=policy.createGoalBExpeditionTransferWorldPolicy();
let transferChecks=0;
for(const d of a.candidateLandings){
 const m=goalBExpeditionManifests.find(x=>x.domainId===d.oldReferenceDomain);assert(m);assert.deepEqual(validateGoalBExpeditionManifest(m),[]);
 assert.deepEqual([m.return.east,m.return.north],d.oldReturnLocalEN);assert.deepEqual([m.entry.east,m.entry.north],d.oldEntryLocalEN);assert.deepEqual([m.origin.east,m.origin.north],d.oldOriginEN);
 assert(old.has(d.oldReferenceDomain)&&!old.has(d.candidateDomain));assert.equal(d.approved,false);
 assert(!denied.accepts('weiyang-hub',d.candidateDomain));
 assert.equal((await denied.resolve(req('weiyang-hub',d.candidateDomain),'fixture')).reason,'locked');
 assert.equal((await denied.resolve(req('weiyang-hub',d.oldReferenceDomain),'fixture')).reason,'locked');transferChecks+=2;
}
let touched=0;
const lockedGate=orbital.createGoalBMountedOrbitalGate({atOrbitalApproach:()=>{touched++;return true;}},{atDockingApproach:()=>{touched++;return true;},prepare:async()=>{touched++;return true;}},()=>false);
assert(lockedGate.accepts('sky','weiyang-hub'));assert(!lockedGate.accepts('town','weiyang-hub'));
assert.equal((await lockedGate.resolve(req('sky','weiyang-hub'),'fixture')).reason,'locked');assert.equal(touched,0);transferChecks++;
const {resolveOrbitalGateTravel}=await imp('src/presence/orbital-gates.ts');
const host={isOpen:()=>true,isAtOpening:()=>true,landingAt:()=>undefined,isLegalLanding:()=>false};
assert.deepEqual(resolveOrbitalGateTravel({gate:'starport',direction:'enter'},{site:'starport',pose},host),{ok:false,reason:'invalid-landing'});transferChecks++;
assert.equal(a.dynamicPlacements.length,189);
const p=new Map(r.dynamic.map(x=>[x.instanceId,x]));
for(const d of a.dynamicPlacements){assert(p.has(d.instanceId));assert.deepEqual(d.defaultTransform,p.get(d.instanceId).defaultTransform);assert(!d.enabled&&!d.openPoseApproved&&d.actionId===null&&d.event===null);}
assert(a.newActions.every(x=>!x.enabled&&x.approvedActionId===null&&x.event===null));
assert(a.stationPortals.every(x=>!x.enabled&&x.authority===null));
assert(a.newActions.find(x=>x.id==='candidate-space-battle').devicePolicy==='PC-only');
assert(a.newActions.find(x=>x.id==='candidate-space-flight').devicePolicy==='PC-only');
const report={candidateOnly:true,mountAllowed:false,referenceAB:a.referenceAB,activitySha256:sha(fs.readFileSync(path.join(out,'activities-candidate.json'))),protocolShapeChecks:count,negativeTransferChecks:transferChecks,oldManifestChecks:6,dynamicUnbound:189,scope:'actual pinned validators and resolver denial only; no positive permission, no server or game boot'};
fs.writeFileSync(path.join(out,'activity-contract-receipt.json'),JSON.stringify(report,null,2)+'\n');
console.log('PASS',JSON.stringify(report));
