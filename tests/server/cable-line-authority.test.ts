import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createCableLineAuthority, releaseWakeFront } from '../../src/presence/cable-line-authority';
import { createCableLineFileStore } from '../../src/presence/cable-line-file-store';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

function repairFully(authority: ReturnType<typeof createCableLineAuthority>, line: 1 | 2) {
  const frames = [];
  frames.push(authority.applyEvent(line, { kind: 'wake', impact: 'sled' }));
  for (let i = 0; i < 9; i++) authority.applyEvent(line, { kind: 'strike-rust' });
  authority.applyEvent(line, { kind: 'pull-brake' });
  authority.applyEvent(line, { kind: 'pry-cable', effort: 1 });
  for (let i = 0; i < 3; i++) authority.applyEvent(line, { kind: 'tighten-cable' });
  for (let index = 0; index < 4; index++) {
    authority.applyEvent(line, { kind: 'take-weight', index });
    frames.push(authority.applyEvent(line, { kind: 'hang-weight', index }));
  }
  return frames;
}

test('explicit certified release wakes line one once, persists across restart, and grants no repair or line two', () => {
 const dir=mkdtempSync(join(tmpdir(),'unwritten-v35-cable-release-'));
 try{
  const storage=createCableLineFileStore(dir);
  const a=createCableLineAuthority(()=>1000,storage);
  assert.throws(()=>releaseWakeFront(a,false),/certified/);
  assert.equal(a.snapshot(1).stage,'dormant');
  assert.equal(releaseWakeFront(a,true),true);
  assert.equal(a.snapshot(1).stage,'one-station');
  assert.equal(a.snapshot(1).impacts,0);
  assert.equal(a.hello(1).wokeAt,1000);
  assert.equal(a.hello(1).openedAt,null);
  assert.equal(a.snapshot(2).stage,'dormant');
  assert.deepEqual(a.flags(),{cableLine1Open:false,cableLine2Open:false});
  const b=createCableLineAuthority(()=>2000,storage);
  assert.equal(releaseWakeFront(b,true),false);
  assert.equal(b.hello(1).wokeAt,1000);
  assert.deepEqual(b.snapshot(1),a.snapshot(1));
  assert.equal(b.snapshot(2).stage,'dormant');
  assert.ok(b.applyEvent(1,{kind:'strike-rust'}));
  assert.equal(b.snapshot(1).impacts,1);
 }finally{rmSync(dir,{recursive:true,force:true});}
});

test('flags stay closed through wake and partial repairs; one-station is not open', () => {
  const authority = createCableLineAuthority();
  assert.deepEqual(authority.flags(), { cableLine1Open: false, cableLine2Open: false });
  const wake = authority.applyEvent(1, { kind: 'wake', impact: 'sled' });
  assert.equal(wake?.stage, 'one-station');
  assert.equal(wake?.flags.cableLine1Open, false);
  assert.equal(authority.hello(1).version, wake?.version);
});

test('full repair opens exactly once, per line independently', () => {
  const authority = createCableLineAuthority();
  const frames = repairFully(authority, 1);
  const openedFrames = frames.filter(frame => frame?.openedNow);
  assert.equal(openedFrames.length, 1);
  assert.equal(openedFrames[0]?.flags.cableLine1Open, true);
  assert.equal(openedFrames[0]?.flags.cableLine2Open, false);
  assert.deepEqual(authority.flags(), { cableLine1Open: true, cableLine2Open: false });
  // Terminal: further events are rejected and produce no frame.
  assert.equal(authority.applyEvent(1, { kind: 'strike-rust' }), undefined);
  repairFully(authority, 2);
  assert.deepEqual(authority.flags(), { cableLine1Open: true, cableLine2Open: true });
});

test('rejected events broadcast nothing and do not move the version', () => {
  const authority = createCableLineAuthority();
  assert.equal(authority.applyEvent(2, { kind: 'pull-brake' }), undefined);
  assert.equal(authority.snapshot(2).version, 0);
  assert.equal(authority.applyEvent(2, { kind: 'pry-cable', effort: 2 }), undefined);
  assert.equal(authority.snapshot(2).version, 0);
});

test('night window closes service even on a fully repaired line', async () => {
  const { cableServiceOpen } = await import('../../src/presence/cable-line-authority');
  const open = { cableLine1Open: true, cableLine2Open: true };
  assert.equal(cableServiceOpen(open, 1, 'day'), true);
  assert.equal(cableServiceOpen(open, 2, 'awaiting-beacon'), true);
  assert.equal(cableServiceOpen(open, 1, 'night-window'), false);
  assert.equal(cableServiceOpen(open, 2, 'night-window'), false);
  assert.equal(cableServiceOpen({ cableLine1Open: false, cableLine2Open: false }, 1, 'day'), false);
  assert.equal(cableServiceOpen(open, 1, undefined), true, 'unknown phase does not close service');
});
