import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const root = new URL('../../../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root));
const doc = JSON.parse(read('assets-source/world-v4/legacy/q1/crater/q1-crater-repin.json'));
const envelope = JSON.parse(read('public/models/world-v4/legacy/c/crater-r1/envelope.json'));

test('the crater repin manifest records exactly the fifteen moved Q1 GLBs', () => {
  assert.equal(doc.candidateOnly, true);
  assert.equal(doc.mountAllowed, false);
  assert.equal(doc.authority, 'none');
  assert.equal(doc.counts.q1Resources, 150);
  assert.equal(doc.counts.mismatched, 15);
  assert.equal(doc.counts.unchanged, 135);
  assert.equal(doc.counts.changedChunks, 5);
  assert.equal(doc.mismatches.length, 15);
  const byUri = new Map(envelope.resources.map((row) => [row.uri, row]));
  for (const row of doc.mismatches) {
    assert.ok(row.uri.startsWith('/models/world-v4/legacy/q1/crater/'), row.uri);
    const pinned = byUri.get(row.uri);
    assert.ok(pinned, 'envelope pin missing for ' + row.uri);
    // Q2 has landed the repin, so the envelope must now hold the NEW pins; the manifest keeps the
    // old ones only as the record of what moved.
    assert.equal(row.new.sha256, pinned.sha256, 'envelope not repinned for ' + row.uri);
    assert.equal(row.new.bytes, pinned.bytes);
    const file = read('public/models' + row.uri.slice('/models'.length));
    assert.equal(row.new.bytes, file.length, row.uri);
    assert.equal(row.new.sha256, createHash('sha256').update(file).digest('hex'), row.uri);
    assert.notEqual(row.old.sha256, row.new.sha256);
  }
  // Every pinned Q1 resource, moved or not, must match its bytes.
  for (const row of envelope.resources.filter((entry) => entry.uri.startsWith('/models/world-v4/legacy/q1/crater/'))) {
    const file = read('public/models' + row.uri.slice('/models'.length));
    assert.equal(row.bytes, file.length, row.uri);
    assert.equal(row.sha256, createHash('sha256').update(file).digest('hex'), row.uri);
  }
});

test('the manifest keeps the frozen envelope scope and names the Q2 action', () => {
  assert.equal(doc.sourceEnvelope.path, 'public/models/world-v4/legacy/c/crater-r1/envelope.json');
  assert.equal(doc.sourceEnvelope.selectionId, envelope.selectionId);
  // The manifest records the envelope hash from before the repin; the live envelope has moved on.
  assert.notEqual(doc.sourceEnvelope.registrySha256, envelope.registrySha256,
    "manifest must still hold the pre-repin hash as its record");
  assert.equal(envelope.entryAllowed, false);
  assert.equal(envelope.authority, 'none');
  assert.match(doc.q2Action, /Update the c\/crater-r1 envelope resource pins/);
  assert.match(doc.note, /refusing the new bytes/);
});
