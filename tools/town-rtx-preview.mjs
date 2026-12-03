#!/usr/bin/env node
// Disposable loopback preview for a pinned UNWRITTEN build. This does not
// inspect or modify an existing Windows checkout, browser profile or save.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createWriteStream } from 'node:fs';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';

const [revision, mode='play'] = process.argv.slice(2);
const sourceGit=process.env.TOWN_RTX_SOURCE_GIT;
assert.match(revision??'', /^[0-9a-f]{40}$/, 'Pass the full GitHub commit SHA explicitly');
assert.ok(['play','lights'].includes(mode),'Mode must be play or lights');
const directory=await mkdtemp(join(tmpdir(),'unwritten-rtx-'));
const source=join(directory,'source'), ledger=join(directory,'guests'), archive=join(directory,'source.tgz');
const appDir=join(source,'tools','voxel-tavern');
const localEnv={...process.env};
for(const key of Object.keys(localEnv)) {
  if (/^(PRESENCE_|TOWN_|VITE_)/.test(key) && key!=='TOWN_RTX_QUALITY') delete localEnv[key];
}
for (const key of ['OWNER_KEY','TEST_FIREWORKS']) delete localEnv[key];
const cookEnv={...localEnv, npm_config_cache:join(directory,'npm-cache'), VITE_TOWN_RELEASE:revision};
const localServerEnv={...localEnv,TOWN_RELEASE:revision,PRESENCE_HOST:'127.0.0.1',PRESENCE_PORT:'0',
  PRESENCE_PERSISTENT_GUESTS:'on',PRESENCE_UNIFIED_DOMAINS:'on',PRESENCE_WAKE_FRONT_ON_START:'on',
  PRESENCE_LOCAL_WEB_DIR:join(appDir,'dist'),PRESENCE_GUEST_LEDGER_DIR:ledger,
  TOWN_NIGHT_BEACON_RECEIPT:join(ledger,'beacon.json'),TOWN_WEATHER_WARNING_RECEIPT:join(ledger,'weather.json'),
  TEST_FIREWORKS:'off'};
const running=new Set();
function launch(command,args,cwd,env,options={}) {
  const child=spawn(command,args,{cwd,env,stdio:'inherit',windowsHide:true,...options});
  running.add(child);
  child.once('close',()=>running.delete(child));
  return child;
}
async function successful(child,label){
  const [code,signal]=await once(child,'exit');
  if(code!==0) throw Error(label+' failed: '+String(signal??code));
}
const abort=new AbortController();
for(const signal of ['SIGINT','SIGTERM']) process.on(signal,()=>{
  abort.abort();
  for (const p of running) if(p.exitCode===null) p.kill();
});
try{
  await Promise.all([mkdir(source),mkdir(ledger)]);
  if(sourceGit){
    const {makePinnedRtxSource}=await import('./town-rtx-pinned-source.mjs');
    console.log('Reconstructing an exact pinned source tree in temp:',revision);
    const verified=await makePinnedRtxSource({revision,repo:sourceGit,directory,env:localEnv,signal:abort.signal});
    await successful(launch('tar',['-xf',verified,'-C',source],directory,localEnv),'extract verified tree');
  }else{
    console.log('Fetching pinned candidate into a disposable temp directory:',revision);
    const resp=await fetch('https://codeload.github.com/disdorqin/unwritten-2027/tar.gz/'+revision,
      {signal:AbortSignal.any([abort.signal,AbortSignal.timeout(180_000)])});
    assert.ok(resp.ok&&resp.body,'GitHub archive request failed: '+resp.status);
    await pipeline(resp.body,createWriteStream(archive,{flags:'wx'}),{signal:abort.signal});
    await successful(launch('tar',['-xzf',archive,'--strip-components','1','-C',source],directory,localEnv),'extract');
  }
  // Only constant npm commands are passed through the Windows cmd shim.
  for(const cwd of [source,appDir]){
    abort.signal.throwIfAborted();
    await successful(launch('npm',['ci','--ignore-scripts','--no-audit','--no-fund'],cwd,cookEnv,
      {shell:process.platform==='win32'}),'npm ci');
  }
  await successful(launch(process.execPath,[join(appDir,'node_modules','vite','bin','vite.js'),'build','--mode','town-preview'],appDir,cookEnv),'build');
  abort.signal.throwIfAborted();
  const server=launch(process.execPath,['--import','tsx','tools/start-d-j01-mounted-local.ts'],source,localServerEnv,
    {stdio:['ignore','pipe','inherit']});
  let log='';
  const entry=await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(Error('Local mounted server timed out')),210_000);
    const finish=(fn,value)=>{clearTimeout(timer);fn(value);};
    server.on('error',e=>finish(reject,e));
    server.on('exit',code=>finish(reject,Error('Local mounted server exited: '+code)));
    server.stdout.on('data',chunk=>{
      process.stdout.write(chunk);log=(log+String(chunk)).slice(-6000);
      const match=log.match(/Local mounted town entry: (http:\/\/127\.0\.0\.1:\d+\/)/);
      if(match)finish(resolve,match[1]);
    });
  });
  const ver=await fetch(new URL('/healthz',entry),{signal:AbortSignal.timeout(10_000)});
  assert.equal((await ver.text()).trim(),'town-preview '+revision);
  console.log('READY '+entry+' SHA '+revision);
  if(mode==='lights'){
    const probe=join(dirname(fileURLToPath(import.meta.url)),'town-rtx-light-ab.cjs');
    await successful(launch(process.execPath,[probe,entry,revision,'--local-mounted'],source,localEnv),'RTX diagnostic');
  }else{
    console.log('Open the URL above in ordinary Windows Chrome or Edge; Ctrl+C stops and cleans up.');
    await once(server,'exit');
  }
}finally{
  const waits=Array.from(running,p=>{
    if(p.exitCode!==null||p.signalCode!==null)return Promise.resolve();
    const closed=once(p,'close').catch(()=>{});
    p.kill();return closed;
  });
  await Promise.race([Promise.allSettled(waits),new Promise(r=>setTimeout(r,3000))]);
  await rm(directory,{recursive:true,force:true,maxRetries:6,retryDelay:150});
}
