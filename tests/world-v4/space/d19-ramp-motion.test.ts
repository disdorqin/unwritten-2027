import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import {createHash} from 'node:crypto';
import {createRampMotion,rampPose,rampOperationPose} from '../../../tools/asset-pipeline/import-source/sky-space-core/ramp-motion.ts';
const B='assets-source/world-v4/review-d6-pre/',read=(p:string)=>JSON.parse(fs.readFileSync(p,'utf8')),sha=(p:string)=>createHash('sha256').update(fs.readFileSync(p)).digest('hex');
test('24 source-reviewed ramp sweeps: same V/S transforms and fixed apron pivot',()=>{
 const survey=read(B+'d19-ramp-motion-survey.json'),v=read('assets-source/world-v4/space/d19-landing-kit/variant.json'),a=v.assetDefinitions.find((x:any)=>x.assetId.endsWith('.ramp'));
 assert.equal(sha('public'+a.uri),a.sha256);assert.equal(survey.passed,24);
 let frames=0,denied=0,maxPivot=0;
 for(const r of survey.rows){
  const file=r.yawRadians?B+'d19-kit-x02-rotated-receipt.json':B+'d19-kit-'+r.site+'.json';
  const p=read(file).rows.find((x:any)=>x.role===r.role);
  assert(p.rampCertified);assert.equal(p.rampSha256,a.sha256);assert.deepEqual(r.deployedTransform,p.rampTransformENH);
  const c=createRampMotion(r),sign=r.yawRadians?-1:1;
  for(const direction of ['deploy','retract'] as const)for(let k=0;k<=100;k++){
   const q=rampOperationPose(c,{tick:123+k,startTick:123,durationTicks:100,direction,stationaryAtCertifiedStance:true,gearDeployed:true,hatchClosed:true,occupantsClear:true}),t=q.transform;
   frames++;assert(q.requiresAuthority&&!q.mountAllowed);assert.equal(q.complete,k===100);
   assert(t.scale.every(x=>x>0));assert.equal(q.walkableCandidate,q.fraction===1);
   const pivot=[t.position[0],t.position[1]+sign*t.scale[1],t.position[2]+t.scale[2]];
   maxPivot=Math.max(maxPivot,Math.hypot(...pivot.map((x,i)=>x-r.pivotENH[i])));
   if(q.fraction===1)assert.deepEqual(t,r.deployedTransform);
   if(q.fraction===0)assert.deepEqual(t,r.contractedTransform);
  }
  for(const f of [-.1,1.1,NaN]){assert.throws(()=>rampPose(c,f));denied++;}
  const good={tick:140,startTick:123,durationTicks:100,direction:'deploy' as const,stationaryAtCertifiedStance:true,gearDeployed:true,hatchClosed:true,occupantsClear:true};
  for(const k of ['stationaryAtCertifiedStance','gearDeployed','hatchClosed','occupantsClear'] as const){assert.throws(()=>rampOperationPose(c,{...good,[k]:false}));denied++;}
  assert.throws(()=>createRampMotion({...r,unexpectedContacts:{bad:1}}));denied++;
 }
 assert(maxPivot<1e-8);assert.equal(frames,4848);
 console.log('D19_RAMP_TICKS '+JSON.stringify({frames,denied,maxPivotErrorM:maxPivot,sceneCases:24,trianglePairChecks:survey.trianglePairChecks,sourceBound:true,candidateOnly:true,mountAllowed:false,authorityFixtureOnly:true}));
});
