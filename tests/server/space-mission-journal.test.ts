import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createSpaceMissionJournal,type MissionJournalEntry} from '../../src/presence/mounted-space-mission-journal';

const pid='a'.repeat(32);
const entry=(seq:number,rev=4):MissionJournalEntry=>({
 version:1,principal:pid,identityHash:'b'.repeat(64),domainId:'candidate-x01',domainRevision:rev,inputSequence:seq,
 commands:[{sequence:seq,kind:'controls',payload:{tick:seq}}],
});

test('space mission journal: no bound mission -> closed; atomic CAS; stale and rollback rejected; durable',()=>{
 const dir=mkdtempSync(join(tmpdir(),'f4-mission-journal-'));
 try{
  let j=createSpaceMissionJournal(dir);
  // no departure owner bound yet: read is empty, all actions fail closed
  assert.equal(j.read(pid),undefined);
  assert.equal(j.read('not-a-principal'),undefined);

  const e0=entry(0);
  assert.equal(j.commit(undefined,e0),true,'bound owner writes first entry');
  assert.deepEqual(j.read(pid),e0);
  // a writer that lost the race: prior undefined while a row exists -> reject
  assert.equal(j.commit(undefined,entry(1,5)),false,'stale writer with no prior cannot advance');
  // a writer with an outdated content digest -> reject
  assert.equal(j.commit({...e0,inputSequence:9},entry(1,5)),false,'stale writer with old prior rejected');
  // revision rollback -> reject
  assert.equal(j.commit(e0,entry(0,3)),false,'domain revision rollback rejected');
  assert.equal(j.read(pid)?.inputSequence,0,'failed commits left state unchanged');

  // monotonic advance from the exact current row
  const next:MissionJournalEntry={...e0,inputSequence:1,domainRevision:5,hullClearDigest:'b'.repeat(64)};
  assert.equal(j.commit(j.read(pid),next),true);
  assert.equal(j.read(pid)?.inputSequence,1);
  assert.equal(j.read(pid)?.domainRevision,5);

  // reopen: same durable entry, no re-binding needed
  j=createSpaceMissionJournal(dir);
  assert.deepEqual(j.read(pid),next);
 }finally{rmSync(dir,{recursive:true,force:true});}
});

test('journal refuses malformed entries and never accepts a client boolean as hull proof',()=>{
 const dir=mkdtempSync(join(tmpdir(),'f4-mission-journal-'));
 try{
  const j=createSpaceMissionJournal(dir);
  assert.equal(j.valid({...entry(0),hullClearDigest:true}),false);
  assert.equal(j.valid({...entry(0),inputSequence:-1}),false);
  assert.equal(j.valid({...entry(0),commands:[{sequence:0,kind:'teleport'}]}),false);
  assert.equal(j.valid({...entry(0),commands:[null]}),false);
  assert.equal(j.commit(undefined,{...entry(0),principal:' BAD '}),false);
 }finally{rmSync(dir,{recursive:true,force:true});}
});

test('accepted departure identity and command prefix are immutable',()=>{
 const dir=mkdtempSync(join(tmpdir(),'f4-mission-prefix-'));
 try{
  const j=createSpaceMissionJournal(dir),e=entry(0);
  assert.equal(j.commit(undefined,e),true);
  assert.equal(j.commit(e,{...e,identityHash:'c'.repeat(64)}),false);
  assert.equal(j.commit(e,{...e,commands:[]}),false);
  assert.equal(j.commit(e,{...e,commands:[{sequence:0,kind:'release'}]}),false);
  const next:MissionJournalEntry={...e,inputSequence:1,commands:[...e.commands,{sequence:1,kind:'controls'}]};
  assert.equal(j.commit(e,next),true);
  assert.deepEqual(createSpaceMissionJournal(dir).read(pid),next);
 }finally{rmSync(dir,{recursive:true,force:true});}
});
