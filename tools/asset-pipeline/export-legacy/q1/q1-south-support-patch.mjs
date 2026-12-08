import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

export const sourcePath = 'tools/voxel-tavern/town-blockout/town-d2-r30-production-host.ts';
export const sourceSha256LF = '139d9ef47e0f03b100207316491a57d608d606a6d6bcd3a21fcd0817c2152125';
const root = new URL('../../../../', import.meta.url);
export function patchSouthSupport(source) {
  assert.equal(createHash('sha256').update(source).digest('hex'), sourceSha256LF, 'review C source drift before applying this fixed patch');
  const start = source.indexOf('    const ground = collision.surfaceAt(east, north);', source.indexOf('  function supportNearFeet('));
  const end = source.indexOf('    const cableDeck = cablePackage?.supportAt', start);
  assert(start > 0 && end > start, 'exact original supportNearFeet source required');
  const before = source.slice(start, end);
  const after = `    // Resolve the final cut ground once; never restore the pre-cut raster.
    const ground = surfaceAt(east, north);
    if (ground !== undefined) surfaces.push(ground);
    for (const pkg of installed.values()) {
      if (!ownsPoint(pkg.sector, east, north)) continue;
      // Decks are independent of cut coverage, including a tread over a cut.
      const deck = pkg.deckAt ? pkg.deckAt(east, north) : pkg.supportAt?.(east, north, radius);
      if (deck !== undefined) surfaces.push(deck);
    }
`;
  assert(before.includes('if (pkg.coversCut)') && before.includes('surfaces.push(cut)'));
  return { before, after, source: source.slice(0, start) + after + source.slice(end) };
}
export function buildSouthSupportPatch() {
  const source = readFileSync(new URL(sourcePath, root), 'utf8').replaceAll('\r\n', '\n');
  const { before, after } = patchSouthSupport(source);
  const line = source.slice(0, source.indexOf(before)).split('\n').length;
  const previous = source.slice(0, source.indexOf(before)).trimEnd().split('\n').at(-1);
  const next = source.slice(source.indexOf(before) + before.length).split('\n')[0];
  return `--- a/${sourcePath}\n+++ b/${sourcePath}\n@@ -${line - 1},${before.trimEnd().split('\n').length + 2} +${line - 1},${after.trimEnd().split('\n').length + 2} @@\n` +
    ' ' + previous + '\n' + before.trimEnd().split('\n').map(line => '-' + line).join('\n') + '\n' +
    after.trimEnd().split('\n').map(line => '+' + line).join('\n') + '\n' + ' ' + next + '\n';
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const path = new URL('q1-south-support.patch', import.meta.url), expected = buildSouthSupportPatch();
  if (process.argv.includes('--write')) writeFileSync(path, expected);
  else assert.equal(readFileSync(path, 'utf8').replaceAll('\r\n', '\n'), expected);
  console.log('Q1 south-support minimal C patch SHA256 ' + createHash('sha256').update(expected).digest('hex'));
}
