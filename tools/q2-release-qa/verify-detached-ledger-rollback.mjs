// Run in a DevSpace managed scratch job; no production data or ledger paths.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {cpSync, mkdirSync, mkdtempSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {parseArgs} from 'node:util';

const {values}=parseArgs({options:{candidate:{type:'string'},target:{type:'string'}}});
const {candidate,target}=values;
assert(process.env.DEVSPACE_MANAGED_TEMP,'run under managed_temp');
for (const sha of [candidate,target]) {
  assert.match(sha??'',/^[a-f0-9]{40}$/,'use full immutable commit SHAs');
  assert.equal(execFileSync('git',['rev-parse',sha+'^{commit}'],{encoding:'utf8'}).trim(),sha);
}
assert.notEqual(candidate,target);
const base=mkdtempSync(join(process.env.DEVSPACE_MANAGED_TEMP,'detached-ledger-'));
const dir=name=>join(base,name);
const tar=process.platform==='win32'?join(process.env.SystemRoot??'C:/Windows','System32','tar.exe'):'tar';
const verifier='tools/q2-release-qa/verify-stopped-ledger-copy.mjs';
function extract(sha,name,files) {
  const root=dir(name);mkdirSync(root);
  const bytes=execFileSync('git',['archive',sha,...files],{maxBuffer:32*1024*1024});
  execFileSync(tar,['-xf','-','-C',root],{input:bytes});
  return root;
}
const oldRoot=extract(target,'old-source',['src/presence','src/shared']);
const newRoot=extract(candidate,'candidate-source',['src/presence','src/shared',verifier]);
const load=(root,file)=>import(pathToFileURL(join(root,file)).href);
const entry='src/presence/anonymous-guest-ledger.ts';
const {createAnonymousGuestLedger:old}=await load(oldRoot,entry);
const {createAnonymousGuestLedger:next}=await load(newRoot,entry);
const {verifyStoppedCopy}=await load(newRoot,verifier);
const options={secureCookie:false};
const oldLive=dir('old-live'),oldBackup=dir('old-backup'),newLive=dir('candidate-live');
const newArchive=dir('candidate-archive'),oldRestore=dir('old-restore');
mkdirSync(oldLive);
let cookie='',owner={};
function session(open,root,fn) {
  const ledger=open(root,options);
  try { return fn(ledger); } finally { ledger.close(); }
}
const {principal,checkpoint}=session(old,oldLive,ledger=>{
  ledger.respond({method:'POST',url:'/presence/guest',headers:{'x-unwritten-guest':'1'}},{
    setHeader(key,value){ if(key==='Set-Cookie') cookie=value.split(';')[0]; },
    writeHead(){return this;},end(){},
  });
  const guest=ledger.bind({headers:{cookie}},owner);
  assert(guest);
  const checkpoint={domain:'town',revision:guest.checkpoint.revision,
    foot:{east:473.5,north:224,height:19.18,yaw:.2}};
  assert(ledger.commit(guest.principal,owner,guest.checkpoint,checkpoint));
  return {principal:guest.principal,checkpoint};
});
const request={headers:{cookie}};
const ticket={id:'c'.repeat(32),stop:'coaster-station',revision:checkpoint.revision,boardedAt:1796800000000};
cpSync(oldLive,oldBackup,{recursive:true});
const stable=await verifyStoppedCopy(oldLive,oldBackup);
cpSync(oldBackup,newLive,{recursive:true});
session(next,newLive,ledger=>{
  owner={};
  const guest=ledger.bind(request,owner);
  assert.equal(guest.principal,principal);
  assert.deepEqual(guest.checkpoint,checkpoint);
  assert(ledger.commitTourRail(principal,owner,checkpoint,{...checkpoint,tourRail:ticket},()=>true));
});
cpSync(newLive,newArchive,{recursive:true});
const archived=await verifyStoppedCopy(newLive,newArchive);
assert.notEqual(archived.sha256,stable.sha256);
await assert.rejects(verifyStoppedCopy(newLive,oldBackup),/differ/);
cpSync(oldBackup,oldRestore,{recursive:true});
assert.equal((await verifyStoppedCopy(oldBackup,oldRestore)).sha256,stable.sha256);
const oldWalk={...checkpoint,foot:{...checkpoint.foot,north:224.15}};
session(old,oldRestore,ledger=>{
  owner={};
  const guest=ledger.bind(request,owner);
  assert.equal(guest.principal,principal);
  assert.deepEqual(guest.checkpoint,checkpoint);
  assert(ledger.commit(principal,owner,checkpoint,oldWalk));
});
session(old,oldRestore,ledger=>assert.deepEqual(ledger.bind(request,{}).checkpoint,oldWalk));
session(next,newArchive,ledger=>{
  const guest=ledger.bind(request,{});
  assert.equal(guest.principal,principal);
  assert.deepEqual(guest.checkpoint,{...checkpoint,tourRail:ticket});
});
assert.equal((await verifyStoppedCopy(newLive,newArchive)).sha256,archived.sha256);
assert.equal((await verifyStoppedCopy(oldLive,oldBackup)).sha256,stable.sha256);
const report={candidate,target,scope:'isolated synthetic guest; ledger-only, not network, Docker or production',
  oldFiles:stable.files,newFiles:archived.files,oldAndNewCheckpointsDiffer:true,
  rollbackOldIdentity:true,newWritesPreservedAfterOldWalk:true};
const evidence=join(process.env.DEVSPACE_MANAGED_TEMP,'evidence');
mkdirSync(evidence,{recursive:true});
writeFileSync(join(evidence,'daot-detached-ledger-rollback.json'),JSON.stringify(report,null,2));
console.log(JSON.stringify(report));
