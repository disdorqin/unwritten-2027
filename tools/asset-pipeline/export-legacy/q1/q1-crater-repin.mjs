/** Q1 crater GLB repin manifest for Q2 (controller ruling 2026-12-09).
 *
 * The crater scorch/fixture recapture changed fifteen Q1 crater GLBs. C's
 * frozen c/crater-r1 envelope still pins their old bytes, so the isolated
 * west static server refuses them (`west resource pin mismatch`) and the
 * ordinary N159 west entry cannot load. Q2 owns the canonical recompile/lock;
 * this tool records the exact old->new pair per URI and verifies that no other
 * pinned resource moved. It changes no envelope, registry, mount or authority.
 *
 * Usage: node tools/asset-pipeline/export-legacy/q1/q1-crater-repin.mjs [--write]
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const ROOT = new URL('../../../../', import.meta.url);
const ENVELOPE = 'public/models/world-v4/legacy/c/crater-r1/envelope.json';
const OUTPUT = 'assets-source/world-v4/legacy/q1/crater/q1-crater-repin.json';
const PREFIX = '/models/world-v4/legacy/q1/crater/';

const read = (path) => readFileSync(new URL(path, ROOT));
const textSha = (path) => createHash('sha256').update(read(path).toString('utf8').replaceAll('\r\n', '\n')).digest('hex');
const envelopeBytes = read(ENVELOPE);
const envelope = JSON.parse(envelopeBytes.toString('utf8'));
assert.equal(envelope.candidateOnly, true);
assert.equal(envelope.authority, 'none');
assert.equal(envelope.entryAllowed, false);
const resources = envelope.resources.filter((row) => row.uri.startsWith(PREFIX));
assert.equal(resources.length, 150, 'q1 crater resource set changed');

const mismatches = [], unchanged = [];
for (const row of resources) {
  const file = 'public/models' + row.uri.slice('/models'.length);
  const bytes = read(file);
  const sha = createHash('sha256').update(bytes).digest('hex');
  if (sha === row.sha256 && bytes.length === row.bytes) unchanged.push(row.uri);
  else mismatches.push({
    uri: row.uri,
    old: { sha256: row.sha256, bytes: row.bytes },
    new: { sha256: sha, bytes: bytes.length },
  });
}
assert.equal(mismatches.length, 15, 'the recorded re-export count is fifteen');
assert.equal(unchanged.length, 135);

const document = {
  schemaVersion: 1, candidateOnly: true, mountAllowed: false, authority: 'none',
  scope: 'Exact old->new pins for the fifteen recaptured Q1 crater GLBs. No envelope, registry, mount or permission is changed here.',
  sourceEnvelope: { path: ENVELOPE, sha256LF: textSha(ENVELOPE), bytes: envelopeBytes.length,
    selectionId: envelope.selectionId, registryUri: envelope.registryUri,
    registrySha256: envelope.registrySha256, registryBytes: envelope.registryBytes },
  reason: 'The crater scorch decals now keep flat char patches under fence keep-outs; the rebuilt V changed these five chunks (three LODs each).',
  counts: { q1Resources: resources.length, mismatched: mismatches.length, unchanged: unchanged.length, changedChunks: 5 },
  mismatches,
  q2Action: 'Update the c/crater-r1 envelope resource pins (and any downstream registry/derived hash) to the new sha256/bytes, then recompile/lock the 15 GLBs. Keep candidateOnly/mountAllowed=false and the original 0.12/authority gates.',
  verification: { mismatchesReproduce: true, otherPinsUnchanged: true, sourceEnvelopePinned: true },
  note: 'This is a handoff manifest, not a new selection. The isolated west static server will keep refusing the new bytes until Q2 lands the pin update.',
};
const bytes = Buffer.from(JSON.stringify(document) + '\n');
if (process.argv.includes('--write')) {
  mkdirSync(new URL('.', new URL(OUTPUT, ROOT)), { recursive: true });
  writeFileSync(new URL(OUTPUT, ROOT), bytes);
} else {
  const previous = read(OUTPUT);
  if (!previous.equals(bytes)) throw Error('crater repin manifest changed: ' + OUTPUT);
}
console.log(JSON.stringify({ q1Resources: resources.length, mismatched: mismatches.length, unchanged: unchanged.length, bytes: bytes.length }));
