// Delegate build, headless Playwright and Presence to the frozen runner.
// Only the Playwright spec selector is changed. No tracked harness edits.
import {readFileSync,writeFileSync,unlinkSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {join} from 'node:path';
const mode=process.argv[2];
if(!['forest','forest-walk','west','west-ice'].includes(mode))throw Error('Choose forest, forest-walk, west or west-ice');
const dir='tests/browser/', id='c-local-'+randomUUID();
const read=f=>readFileSync(dir+f,'utf8');
const temporary=[];
function local(name,code){
  writeFileSync(dir+name,code,{flag:'wx'});
  temporary.push(dir+name);
  return dir+name;
}
function insert(src,anchor,after){
  if(src.split(anchor).length!==2)throw Error('Check harness revision: '+anchor);
  return src.replace(anchor,anchor+after);
}
try {
  let spec=dir+'c-friend-'+mode+'.spec.ts';
  if(mode==='west'||mode==='west-ice'){
    let s=read('d-west-crater-walk.spec.ts');
    s=insert(s,"expect(evidence.start.revision).toBe(0);","await surfaceProbe(page,dir,'tower');");
    s=insert(s,'stage.after=await readMotion();',"if(targetEast===64)await surfaceProbe(page,dir,'lake');");
    if(mode==='west-ice'){
      // Release W on the actual transfer. At 7.5 m/s a 500 ms poll can
      // overshoot the 1.8 m seam before the original readiness assertion.
      const poll='intervals:[100,250,500]';
      if(s.split(poll).length!==2)throw Error('Check west transfer polling');
      s=s.replace(poll,'intervals:[20,30,40]');
      // Same local day window as the formal lighting review.
      process.env.TOWN_NIGHT_SCHEDULE=JSON.stringify({dawnEpoch:Date.now()-120000,
        beaconOffsetsAfterDusk:Array.from({length:12},(_,i)=>50000+i*11000),cueFreshnessMs:60000});
      s=insert(s,'stage.after=await readMotion();',`
        if(targetEast===48){
          for(const n of [162,145,135,145,162,180]){
            await walkTo(48,n,.22);
            const foot=await readMotion();
            (evidence.ice??=[]).push(foot);
            expect(foot.pose.grounded).toBe(true);
            expect(foot.pose.height).toBeCloseTo(10,2);
          }
          await save();
        }`);
    }
    s=insert(s,'evidence.west=await read();',"await surfaceProbe(page,dir,'rim');");
    s=insert(s,'evidence.returned=await read();',"await surfaceProbe(page,dir,'return');");
    spec=local(id+'.spec.ts',"import {surfaceProbe} from './c-friend-surface-probe';\n"+s);
  }
  const runner=read('d-a01-run-isolated.mjs'), target=dir+'d-mountain-approach.spec.ts';
  if(runner.split(target).length!==2)throw Error('Check runner revision');
  const f=local(id+'.mjs',runner.replace(target,spec));
  const r=spawnSync(process.execPath,[f,'--mountain-approach','--west-staged-roundtrip'],{stdio:'inherit'});
  process.exitCode=r.status??1;
  if(r.status===0 && mode==='west-ice'){
    const evidence=process.env.A_P0_EVIDENCE_DIR??join(process.env.DEVSPACE_MANAGED_TEMP,'evidence');
    const readSample=id=>JSON.parse(readFileSync(join(evidence,id+'.json'),'utf8')).sample;
    const start=readSample('lake'),west=readSample('rim'),back=readSample('return');
    assert(readSample('tower').draws.clocktower>0);
    assert(start.draws['mirror-lake-sculpture-island']>0);
    assert.deepEqual(start.lake.map(s=>s?.split(':').at(-1)),
      ['mirror-lake-core','original-town-west-approach','mirror-lake-core']);
    assert.deepEqual([start,west,back].map(s=>[s.domain,s.revision,s.guard]),
      [['town',0,false],['west',1,true],['town',2,false]]);
    assert.equal(west.draws['za29-crater-staging'],1);
    assert.equal(west.forest,0);
    assert(start.forest>0 && back.forest>0);
    assert.deepEqual(start.owners,['original-front-forest:pine:499.79:419.18']);
    assert.deepEqual(west.owners,[]);
    assert.deepEqual(back.owners,start.owners);
  }
}finally{
  for(const f of temporary)unlinkSync(f);
}
