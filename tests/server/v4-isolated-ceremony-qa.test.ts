import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mkdir,mkdtemp,rm,symlink} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {isolatedCeremonyQaStart} from '../../src/server/v4-isolated-ceremony-qa';
import {townCeremonyMidnight} from '../../src/presence/ceremony-arrival';
test('formal ceremony date is unchanged; explicit local rehearsal requires every isolation guard',async()=>{
 const now=Date.UTC(2026,11,24,9,20,0),at=now+60_000;
 const temp=await mkdtemp(join(tmpdir(),'uw4-ceremony-qa-guard-'));
 try{
  const rehearsal=join(temp,'uw4-ceremony-qa-proof'),ledger=join(rehearsal,'isolated-ledger');
  await mkdir(ledger,{recursive:true});
  const env={
   UW4_LOCAL_CEREMONY_QA:'on',UW4_LOCAL_CEREMONY_QA_START_AT:String(at),
   PRESENCE_HOST:'127.0.0.1',PRESENCE_PERSISTENT_GUESTS:'on',PRESENCE_UNIFIED_DOMAINS:'on',
   PRESENCE_SECURE_GUEST_COOKIE:'on',UW4_PREVIEW_GUEST_COOKIE:'on',UW4_MOUNTED_RELEASE:'on',
   PRESENCE_GUEST_LEDGER_DIR:ledger,
  };
  assert.equal(townCeremonyMidnight,Date.UTC(2026,11,31,16));
  assert.equal(await isolatedCeremonyQaStart({},now,temp),undefined);
  assert.equal(await isolatedCeremonyQaStart({UW4_LOCAL_CEREMONY_QA:'off'},now,temp),undefined);
  assert.equal(await isolatedCeremonyQaStart(env,now,temp),at);
  for(const key of ['PRESENCE_PERSISTENT_GUESTS','PRESENCE_UNIFIED_DOMAINS','PRESENCE_SECURE_GUEST_COOKIE','UW4_PREVIEW_GUEST_COOKIE','UW4_MOUNTED_RELEASE']as const)
   await assert.rejects(isolatedCeremonyQaStart({...env,[key]:'off'},now,temp),/isolated mounted secure localhost/);
  await assert.rejects(isolatedCeremonyQaStart({...env,PRESENCE_HOST:'0.0.0.0'},now,temp),/isolated mounted secure localhost/);
  await assert.rejects(isolatedCeremonyQaStart({...env,UW4_PREPARATION_ONLY:'on'},now,temp),/isolated mounted secure localhost/);
  await assert.rejects(isolatedCeremonyQaStart({...env,UW4_LOCAL_CEREMONY_QA:undefined},now,temp),/explicit local rehearsal/);
  await assert.rejects(isolatedCeremonyQaStart({...env,UW4_LOCAL_CEREMONY_QA_START_AT:'0'},now,temp),/timestamp/);
  await assert.rejects(isolatedCeremonyQaStart({...env,UW4_LOCAL_CEREMONY_QA_START_AT:String(townCeremonyMidnight)},now,temp),/rehearsal horizon/);
  const bad=join(temp,'original-save');await mkdir(bad);
  await assert.rejects(isolatedCeremonyQaStart({...env,PRESENCE_GUEST_LEDGER_DIR:bad},now,temp),/dedicated real TEMP/);
  const alias=join(temp,'uw4-ceremony-qa-alias');await mkdir(alias);
  await symlink(bad,join(alias,'isolated-ledger'),process.platform==='win32'?'junction':'dir');
  await assert.rejects(isolatedCeremonyQaStart({...env,PRESENCE_GUEST_LEDGER_DIR:join(alias,'isolated-ledger')},now,temp),/dedicated real TEMP/);
 }finally{await rm(temp,{recursive:true,force:true});}
});
