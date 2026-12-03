// Opt-in source path for the pinned RTX hotfix when codeload cannot be reached.
// We use the existing checkout's object store as a read-only alternate.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdir, realpath, writeFile} from 'node:fs/promises';
import {join, resolve} from 'node:path';

const SHA = /^[0-9a-f]{40}$/;
const hotfix = {
  base: '1d8fdd80e99c20a4ec544eb7edfa3976617e99a1',
  baseTree: '1021d0e995a173300e213309047d7ccaafaec804',
  revision: 'fba9c45b5baba646c06b272b7e9f446e15eaae90',
  tree: 'd1135b3857f88d49e0fa5c717a0f5eec3133fe70',
  blobs: [
    ['tests/town-stalled-jump-clock.test.ts','054e0c49515fbc42f30147dad8b5b55031d16735',1271],
    ['tools/voxel-tavern/town-blockout/town-physics-clock.ts','0ee9bdbc12d86da231757ceafee694dbebd5116b',1283],
    ['tools/voxel-tavern/town-blockout/viewer.ts','8dcdd505739222b9e5a821e8434b3261a5121917',329449],
  ],
};

function isolatedGitEnv(env) {
  // Do not inherit a caller's index, object directory, config overrides or
  // optional locks. A partial clone must not trigger fetches to fill the base.
  const clean=Object.fromEntries(Object.entries(env).filter(([key])=>!/^GIT_/i.test(key)));
  return {...clean,GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:process.platform==='win32'?'NUL':'/dev/null',
    GIT_OPTIONAL_LOCKS:'0',GIT_NO_LAZY_FETCH:'1',GIT_TERMINAL_PROMPT:'0',
    GIT_NO_REPLACE_OBJECTS:'1'};
}

async function fetchBlob(path,bytes,signal) {
  // The module's public entry point selects only the fixed manifest above.
  const url=new URL('https://raw.githubusercontent.com/disdorqin/unwritten-2027/'+hotfix.revision+'/'+path);
  const r=await fetch(url,{redirect:'error',signal:AbortSignal.any([signal,AbortSignal.timeout(30000)])});
  assert.ok(r.ok&&r.body,'Pinned blob fetch failed: '+path+' ('+r.status+')');
  const reader=r.body.getReader();
  const parts=[];
  let total=0;
  try{
    while(true){
      const next=await reader.read();
      if(next.done)break;
      total+=next.value.byteLength;
      assert.ok(total<=bytes,'Pinned blob too large: '+path);
      parts.push(next.value);
    }
  }finally{await reader.cancel().catch(()=>{});}
  assert.equal(total,bytes,'Pinned blob length mismatch: '+path);
  return Buffer.concat(parts,total);
}

// Pure local proof step; callers may inject blob bytes for offline tests.
// gitDir, archive and outputs must be in the caller-owned disposable directory.
export async function reconstructPinnedTree({repo,directory,pins,readBlob,env=process.env,signal=new AbortController().signal}) {
  for(const key of ['base','baseTree','tree'])assert.match(pins[key]??'',SHA,'Unsafe '+key);
  const gitEnv=isolatedGitEnv(env);
  function git(args,input) {
    signal.throwIfAborted();
    return execFileSync('git',args,{env:gitEnv,input,encoding:'utf8',windowsHide:true,timeout:180000}).trim();
  }
  const original=await realpath(resolve(repo));
  const objectDir=await realpath(git(['-C',original,'rev-parse','--path-format=absolute','--git-path','objects']));
  const alternate=process.platform==='win32'?objectDir.replaceAll('\\','/'):objectDir;
  assert.ok(!/[\r\n\0]/.test(alternate),'Invalid alternate object-store path');
  const isolated=join(directory,'pinned-git');
  await mkdir(isolated);
  git(['init','--bare','--object-format=sha1','--template=',isolated]);
  await mkdir(join(isolated,'objects','info'),{recursive:true});
  await writeFile(join(isolated,'objects','info','alternates'),alternate+'\n',{flag:'wx'});
  const run=(args,input)=>git(['--git-dir',isolated,...args],input);
  assert.equal(run(['rev-parse','--verify',pins.base+'^{tree}']),pins.baseTree,'Pinned base tree mismatch');
  run(['read-tree',pins.base]);
  const seen=new Set();
  for(const [path,expected,bytes] of pins.blobs){
    assert.ok(/^(?:[a-z0-9][a-z0-9.-]*\/)*[a-z0-9][a-z0-9.-]*$/i.test(path),'Unsafe pinned path');
    assert.ok(!seen.has(path),'Duplicate pinned path');seen.add(path);
    assert.match(expected,SHA,'Unsafe blob pin');
    const source=await readBlob(path,bytes,signal);
    assert.equal(source.byteLength,bytes,'Pinned blob length mismatch: '+path);
    const blob=run(['hash-object','-w','--stdin'],source);
    assert.equal(blob,expected,'Pinned blob hash mismatch: '+path);
    run(['update-index','--add','--cacheinfo','100644',blob,path]);
  }
  const tree=run(['write-tree']);
  assert.equal(tree,pins.tree,'Reconstructed tree does not match the pinned candidate');
  const archive=join(directory,'verified-source.tar');
  run(['archive','--format=tar','--output='+archive,tree]);
  return archive;
}

export async function makePinnedRtxSource({revision,repo,directory,env,signal}) {
  assert.equal(revision,hotfix.revision,'Local Git reconstruction is only available for the pinned fba9c45 hotfix');
  return reconstructPinnedTree({repo,directory,pins:hotfix,readBlob:fetchBlob,env,signal});
}
