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
  git('branch','other',sha);git('switch','other');assert.notEqual(invoke('refs/heads/review',sha,base,true).status,0,'wrong branch even at identical SHA');git('switch','review');
  assert.notEqual(invoke('refs/heads/review',base,base).status,0,'stale ref');
  writeFileSync(join(root,'src/example.ts'),'export const example=3;');
  assert.notEqual(invoke('refs/heads/review',sha,base).status,0,'exported mismatch');
  assert.notEqual(invoke('refs/heads/review',sha,base,true).status,0,'dirty worktree');
  git('restore','src/example.ts');git('remote','set-url','origin','https://github.com/another/another.git');
  assert.notEqual(invoke('refs/heads/review',sha,base).status,0,'wrong repo');
 }finally{rmSync(root,{recursive:true,force:true});}
});

test('context gate pins direct COPY resources, stage copy exclusion and release inputs',()=>{
 const root=mkdtempSync(join(tmpdir(),'uw4-context-gate-'));
 const git=(...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
 const put=(p,s)=>{mkdirSync(resolve(root,p,'..'),{recursive:true});writeFileSync(join(root,p),s)};
 try{
  git('init','-b','review');git('config','user.name','fixture');git('config','user.email','fixture@local.invalid');
  git('remote','add','origin','https://github.com/disdorqin/unwritten-2027.git');
  put('src/example.ts','export const example=1;');
  put('tools/Dockerfile.v4-candidate','FROM node AS authority\nCOPY src/ ./src/\nCOPY public/models/ ./public/models/\nCOPY assets/uw.*.json ./assets/\nFROM authority\nCOPY --from=build /app/dist ./dist\n');
  put('tools/Dockerfile.v4-candidate.dockerignore','.git\n');
  put('tools/verify-v4-package.mjs','// package gate');
  put('tools/q2-release-qa/exact-container-gate.sh','#!/bin/bash');
  put('assets/uw.a.json','{}');put('public/models/town.glb','real-original-bytes');
  git('add','.');git('commit','-m','base');const sha=git('rev-parse','HEAD');
  const invoke=(...flags)=>spawnSync(process.execPath,[gate,root,root,'refs/heads/review',sha,sha,...flags],{encoding:'utf8'});
  const verified=invoke('--checkout','--context');assert.equal(verified.status,0,verified.stderr);
  assert.equal(JSON.parse(verified.stdout).contextChecked,3);
  put('public/models/town.glb','tampered');assert.notEqual(invoke('--context').status,0,'resource bytes must match');
  git('restore','public/models/town.glb');rmSync(join(root,'assets/uw.a.json'));assert.notEqual(invoke('--context').status,0,'resource missing');
  git('restore','assets/uw.a.json');put('tools/Dockerfile.v4-candidate.dockerignore','.git\npublic/models\n');assert.notEqual(invoke('--context').status,0,'dockerignore cannot drift');
 }finally{rmSync(root,{recursive:true,force:true});}
});

test('release archive preserves tracked LF bytes even with Windows CRLF checkout',()=>{
 const root=mkdtempSync(join(tmpdir(),'uw4-archive-lf-'));
 const git=(...args)=>execFileSync('git',args,{cwd:root,stdio:['ignore','pipe','pipe']});
 try{
  git('init');git('config','user.name','fixture');git('config','user.email','fixture@local.invalid');
  git('config','core.autocrlf','true');
  const payload=Buffer.from('exact-collision-line-one\nexact-collision-line-two\n');
  writeFileSync(join(root,'collision.json'),payload);git('add','collision.json');git('commit','-m','fixture');
  assert.deepEqual(git('show','HEAD:collision.json'),payload);
  const old=git('archive','HEAD','collision.json');
  assert.ok(old.includes(Buffer.from(payload.toString().replace(/\n/g,'\r\n'))));
  const exact=git('-c','core.autocrlf=false','-c','core.eol=lf','archive','HEAD','collision.json');
  assert.ok(exact.includes(payload));assert.ok(!exact.includes(Buffer.from('\r\n')));
 }finally{rmSync(root,{recursive:true,force:true});}
});