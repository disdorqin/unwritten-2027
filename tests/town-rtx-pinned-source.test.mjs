import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {access, mkdir, mkdtemp, readdir, readFile, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {makePinnedRtxSource, reconstructPinnedTree} from '../tools/town-rtx-pinned-source.mjs';

async function fixture(t) {
  const root=await mkdtemp(join(tmpdir(),'rtx fixture path with spaces '));
  t.after(()=>rm(root,{recursive:true,force:true,maxRetries:6,retryDelay:150}));
  const repo=join(root,'original repo'),directory=join(root,'run');
  await Promise.all([mkdir(repo),mkdir(directory)]);
  const git=(...args)=>execFileSync('git',['-C',repo,...args],{encoding:'utf8',windowsHide:true}).trim();
  git('init','--object-format=sha1','--template=');
  git('config','user.email','qa@example.invalid');
  git('config','user.name','RTX test fixture');
  await writeFile(join(repo,'one.txt'),'base\n');
  await writeFile(join(repo,'keep.txt'),'unchanged\n');
  git('add','.');git('commit','-m','base');
  const base=git('rev-parse','HEAD'),baseTree=git('rev-parse','HEAD^{tree}');
  await writeFile(join(repo,'one.txt'),'changed\n');
  await mkdir(join(repo,'nested'));
  await writeFile(join(repo,'nested','two.txt'),'new\n');
  git('add','.');git('commit','-m','target');
  const tree=git('rev-parse','HEAD^{tree}');
  const pins={base,baseTree,tree,blobs:[
    ['one.txt',git('rev-parse','HEAD:one.txt'),8],
    ['nested/two.txt',git('rev-parse','HEAD:nested/two.txt'),4],
  ]};
  const files=new Map([['one.txt',Buffer.from('changed\n')],['nested/two.txt',Buffer.from('new\n')]]);
  return {root,repo,directory,git,pins,readBlob:async path=>files.get(path)};
}

test('verified isolated tree archives correctly, leaving source index/objects/HEAD unchanged',async t=>{
  const f=await fixture(t);
  const dirs=async()=>readdir(join(f.repo,'.git','objects'),{recursive:true});
  const before=await dirs(),head=f.git('rev-parse','HEAD');
  const index=await readFile(join(f.repo,'.git','index'));
  const archive=await reconstructPinnedTree({...f,env:{...process.env,GIT_INDEX_FILE:join(f.root,'must-not-create'),GIT_OBJECT_DIRECTORY:join(f.root,'bad-object-store')}});
  const read=path=>execFileSync('tar',['-xOf',archive,path],{encoding:'utf8',windowsHide:true});
  assert.equal(read('one.txt'),'changed\n');assert.equal(read('nested/two.txt'),'new\n');assert.equal(read('keep.txt'),'unchanged\n');
  assert.equal(f.git('rev-parse','HEAD'),head);
  assert.deepEqual(await readFile(join(f.repo,'.git','index')),index);
  assert.deepEqual(new Set(await dirs()),new Set(before));
  await assert.rejects(access(join(f.root,'must-not-create')),{code:'ENOENT'});
});

test('same-byte-length tampered content aborts before creating any archive',async t=>{
  const f=await fixture(t);
  await assert.rejects(reconstructPinnedTree({...f,readBlob:async()=>Buffer.from('changed!')}),/blob hash mismatch/);
  await assert.rejects(access(join(f.directory,'verified-source.tar')),{code:'ENOENT'});
});

test('a valid but incomplete overlay cannot archive the wrong full tree',async t=>{
  const f=await fixture(t);
  await assert.rejects(reconstructPinnedTree({...f,pins:{...f.pins,blobs:f.pins.blobs.slice(0,1)}}),/does not match the pinned candidate/);
  await assert.rejects(access(join(f.directory,'verified-source.tar')),{code:'ENOENT'});
});

test('base tree pin is checked before reading any remote blobs',async t=>{
  const f=await fixture(t);
  let read=false;
  await assert.rejects(reconstructPinnedTree({...f,pins:{...f.pins,baseTree:f.pins.tree},readBlob:async()=>{read=true;return Buffer.alloc(0);}}),/base tree mismatch/);
  assert.equal(read,false);
});

test('public launcher rejects other revisions before touching Git, disk, or fetch',async()=>{
  await assert.rejects(makePinnedRtxSource({revision:'0'.repeat(40),repo:'not a real repo'}),/only available/);
});
