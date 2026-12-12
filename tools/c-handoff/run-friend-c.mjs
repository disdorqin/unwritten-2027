// Delegate build, headless Playwright and Presence to the frozen runner.
// Only the Playwright spec selector is changed. No tracked harness edits.
import {readFileSync,writeFileSync,unlinkSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {spawnSync} from 'node:child_process';
const mode=process.argv[2];
if(!['forest','forest-walk','west'].includes(mode))throw Error('Choose forest, forest-walk or west');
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
  if(mode==='west'){
    let s=read('d-west-crater-walk.spec.ts');
    s=insert(s,"expect(evidence.start.revision).toBe(0);","await surfaceProbe(page,dir,'tower');");
    s=insert(s,'stage.after=await readMotion();',"if(targetEast===64)await surfaceProbe(page,dir,'lake');");
    s=insert(s,'evidence.west=await read();',"await surfaceProbe(page,dir,'rim');");
    s=insert(s,'evidence.returned=await read();',"await surfaceProbe(page,dir,'return');");
    spec=local(id+'.spec.ts',"import {surfaceProbe} from './c-friend-surface-probe';\n"+s);
  }
  const runner=read('d-a01-run-isolated.mjs'), target=dir+'d-mountain-approach.spec.ts';
  if(runner.split(target).length!==2)throw Error('Check runner revision');
  const f=local(id+'.mjs',runner.replace(target,spec));
  const r=spawnSync(process.execPath,[f,'--mountain-approach','--west-staged-roundtrip'],{stdio:'inherit'});
  process.exitCode=r.status??1;
}finally{
  for(const f of temporary)unlinkSync(f);
}
