import test from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';
import { bindTerrain,proposeLanding,fixedSitePolicy,C_PROFILE } from '../../../tools/asset-pipeline/import-source/sky-space-core/terrain-bridge.ts';
import type { ChosenTerrain } from '../../../tools/asset-pipeline/import-source/sky-space-core/terrain-bridge.ts';
import { Vec,Quaternion as Q,vec3 } from '../../../tools/asset-pipeline/import-source/sky-space-core/vendor/inertialref/spatial/index.ts';
import { SITES,PLANETS } from '../../../tools/asset-pipeline/import-source/sky-space-core/system.ts';
import type { BodyId } from '../../../tools/asset-pipeline/import-source/sky-space-core/system.ts';
const auditCurrent=process.env.UW_D18_PROVIDER_AUDIT==='1',cRoot=resolve(auditCurrent?'.':process.env.UW_C_WORKTREE??'../window-c');
const prefix='tools/asset-pipeline/import-source/space-terrain-lab';
const pinned='c4e5c1a45'; // C17 exact face normal and multi-edge stitch revision
test('D18 actual C candidate: physical triangle support, no rescaling or old-domain replacement',async()=>{
  // Read-only cross-window consumption. Require identical source subtree to
  // reviewed commit; allow C to advance unrelated underground packages.
  if(auditCurrent){assert.equal(execFileSync('git',['-C',cRoot,'status','--porcelain','--',prefix],{encoding:'utf8'}),'','audit requires committed provider bytes');console.log('D18_PROVIDER_AUDIT_ONLY '+JSON.stringify({reviewed:pinned,actualTree:execFileSync('git',['-C',cRoot,'rev-parse','HEAD:'+prefix],{encoding:'utf8'}).trim(),productionAdmission:false}));}
  else assert.equal(execFileSync('git',['-C',cRoot,'diff',pinned,'--',prefix],{encoding:'utf8'}),'','C source changed since review');
  const c=await import(pathToFileURL(resolve(cRoot,prefix,'candidate.ts')).href) as {
    createTerrainLab:(scope:string,planet:string)=>Promise<ChosenTerrain>;
    protectedLegacyHeight:(id:string)=>{heightAt(e:number,n:number):number|undefined;dispose():void}
  };
  let old=0;
  for(const s of SITES){
    const f=fixedSitePolicy(s.id);assert.equal(f.sphereReplacementAllowed,false);
    if(s.kind==='legacy'){
      const g=c.protectedLegacyHeight(s.id);
      try{for(const p of [s.entry,s.return]){
        assert.ok(Math.abs(g.heightAt(p[0],p[1])!-p[2])<.002,s.id);
        old++;
      }}finally{g.dispose();}
    }
  }
  assert.equal(old,12);
  const report=[];
  for(const body of Object.keys(C_PROFILE) as BodyId[]){
    const api=await c.createTerrainLab('lab-new-d18-'+body,C_PROFILE[body]);
    const bridge=bindTerrain(body,api,500000);
    try{
      assert.equal(bridge.sample(vec3(0,0,1),11,false),undefined);
      assert.equal(bridge.sample(vec3(0,0,1),10,true),undefined);
      assert.throws(()=>bridge.sample(vec3(NaN,0,0),11,true));
      let usable=0,maxSlope=0,maxHeightError=0;
      for(const e of [-600,-300,0,300,600])for(const n of [-600,-300,0,300,600]){
        const direction=Vec.normalize(vec3(e/500000,n/500000,1));
        const s=bridge.sample(direction,12,true)!;
        assert.ok(s);
        const p=api.patch(s.region,65);
        const err=Math.abs(Vec.length(s.bodyFixed)-p.radius-s.radialHeight);
        maxHeightError=Math.max(maxHeightError,err);maxSlope=Math.max(maxSlope,s.slopeRadians);
        assert.ok(err<1e-7);
        assert.ok(Vec.distance(Q.rotate(s.orientation,Vec.UNIT_Y),direction)<1e-8);
        if(e===0&&n===0)assert.ok(Vec.distance(Q.rotate(s.orientation,Vec.UNIT_X),Vec.UNIT_X)<1e-8);
        assert.ok(Vec.dot(s.normal,direction)>0);
        assert.throws(()=>proposeLanding(s,{patchKey:s.patchKey,body,clear:false,generation:1},1));
        assert.throws(()=>proposeLanding(s,{patchKey:s.patchKey,body,clear:true,generation:0},1));
        if(s.slopeRadians<=Math.PI/12){
          const target=proposeLanding(s,{patchKey:s.patchKey,body,clear:true,generation:1},1);
          assert.equal(target.mountAllowed,false);usable++;
        }
      }
      assert.ok(usable>0);
      const bad=bindTerrain(body,api,PLANETS.find(p=>p.id===body)!.radius);
      assert.throws(()=>bad.sample(vec3(0,0,1),12,true),/physical radius mismatch/);
      report.push({body,samples:25,geometricallyShallow:usable,maxSlopeRadians:maxSlope,maxHeightErrorM:maxHeightError,physicalRadius:500000});
    }finally{bridge.dispose();}
    assert.throws(()=>bridge.sample(vec3(0,0,1),12,true),/disposed/);
  }
  console.log('D18_RECEIPT '+JSON.stringify({source:pinned,oldAnchors:old,report,scope:'C real spherical patches; clearance test inputs only; compact-flight mismatch denied, no approved site transition'}));
});
