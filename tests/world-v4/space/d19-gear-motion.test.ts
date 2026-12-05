import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import {createHash} from 'node:crypto';
import {createGearMotion,gearPose,gearOperationPose} from '../../../tools/asset-pipeline/import-source/sky-space-core/gear-motion.ts';
const B='assets-source/world-v4/review-d6-pre/',read=(p:string)=>JSON.parse(fs.readFileSync(p,'utf8'));
const sha=(p:string)=>createHash('sha256').update(fs.readFileSync(p)).digest('hex');
test('reviewed gear actual component boxes and fixed tick motion, no premature contact',()=>{
 const source=read(B+'d19-gear-motion-survey.json'),scenes=read(B+'d19-gear-scene-motion-receipt.json'),variant=read('assets-source/world-v4/space/d19-landing-kit/variant.json');
 let frames=0,boxes=0,denied=0;
 for(const r of source.rows){
  const a=variant.assetDefinitions.find((x:any)=>x.assetId===r.assetId);
  assert.equal(sha('public'+a.uri),r.sha256);
  const c=createGearMotion(r);
  const cases=scenes.rows.filter((x:any)=>x.role===r.role);assert.equal(cases.length,6);assert(cases.every((x:any)=>x.gearSha256===r.sha256&&x.otherIntersections===0));
  for(const direction of ['deploy','retract'] as const)for(let k=0;k<=80;k++){
   const pose=gearOperationPose(c,{tick:100+k,startTick:100,durationTicks:80,direction,stationaryAtCertifiedStance:true,hatchClosed:true,rampRetracted:true,occupantsClear:true});
   assert.equal(pose.complete,k===80);assert(!pose.mountAllowed);assert.equal(pose.components.length,16);frames++;
   for(const x of pose.components){
    const l=c.legs[Math.floor(x.componentId/4)],j=x.componentId%4,d=l.deployed[j],s=l.swept[j];boxes++;
    assert(x.box.min.every((a,i)=>a>=s.min[i]-1e-9));assert(x.box.max.every((a,i)=>a<=s.max[i]+1e-9));
    assert(x.transform.scale.every(x=>x>0));assert.equal(x.contactCandidate,pose.fraction===1&&j===0);
    for(const p of [d.min,d.max]){const q=p.map((v,i)=>v*x.transform.scale[i]+x.transform.position[i]);const expected=p===d.min?x.box.min:x.box.max;assert(q.every((v,i)=>Math.abs(v-expected[i])<1e-8));}
   }
  }
  for(const f of [-.01,1.01,NaN]){assert.throws(()=>gearPose(c,f));denied++;}
  const good={tick:120,startTick:100,durationTicks:80,direction:'deploy' as const,stationaryAtCertifiedStance:true,hatchClosed:true,rampRetracted:true,occupantsClear:true};
  for(const k of ['stationaryAtCertifiedStance','hatchClosed','rampRetracted','occupantsClear'] as const){assert.throws(()=>gearOperationPose(c,{...good,[k]:false}));denied++;}
  assert.throws(()=>gearOperationPose(c,{...good,tick:99}));denied++;
  const bad=structuredClone(r);bad.legs[0].swept[0].max[2]-=.1;assert.throws(()=>createGearMotion(bad));denied++;
 }
 assert.equal(source.rows.length,4);assert.equal(scenes.rows.length,24);
 console.log('D19_GEAR_TICKS '+JSON.stringify({frames,boxes,denied,roles:4,sceneCases:24,realSourceBound:true,candidateOnly:true,mountAllowed:false,authorityFixtureOnly:true}));
});
