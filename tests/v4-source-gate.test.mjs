import assert from 'node:assert/strict';
import {test} from 'node:test';
import {execFileSync,spawnSync} from 'node:child_process';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
const gate=resolve('tools/verify-v4-source.mjs');
test('P0 source gate refuses a stale ref, wrong repository, dirty checkout and mismatched source',()=>{
 const root=mkdtempSync(join(tmpdir(),'uw4-source-gate-'));
 const git=(...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
 const invoke=(ref,sha,base,strict=false)=>spawnSync(process.execPath,[gate,root,root,ref,sha,base,...(strict?['--checkout']:[])],{encoding:'utf8'});
 try{
  git('init','-b','review');git('config','user.name','fixture');git('config','user.email','fixture@local.invalid');
  git('remote','add','origin','https://github.com/disdorqin/unwritten-2027.git');
  mkdirSync(join(root,'src'));writeFileSync(join(root,'src/example.ts'),'export const example=1;');
  git('add','src');git('commit','-m','base');const base=git('rev-parse','HEAD');
  writeFileSync(join(root,'src/example.ts'),'export const example=2;');git('add','src');git('commit','-m','candidate');const sha=git('rev-parse','HEAD');
  assert.equal(invoke('refs/heads/review',sha,base,true).status,0);
  assert.notEqual(invoke('refs/heads/review',base,base).status,0,'stale ref');
  writeFileSync(join(root,'src/example.ts'),'export const example=3;');
  assert.notEqual(invoke('refs/heads/review',sha,base).status,0,'exported mismatch');
  assert.notEqual(invoke('refs/heads/review',sha,base,true).status,0,'dirty worktree');
  git('restore','src/example.ts');git('remote','set-url','origin','https://github.com/another/another.git');
  assert.notEqual(invoke('refs/heads/review',sha,base).status,0,'wrong repo');
 }finally{rmSync(root,{recursive:true,force:true});}
});
