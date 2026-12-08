import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import ts from 'typescript';

// Compare fixed handoff objects, never the moving branch tip. No asset export
// or historical registry rewrite occurs here.
const q1 = 'c71d1549a';
const consumer = '30e312f2d0b49a6a96cca14ced9ba67545bcc7fb';
const sourcePath = 'tools/voxel-tavern/town-blockout/north-ridge-middle-station.ts';
const assetId = 'uw.mountain.north-ridge.middle-station.01';
const sidecarPath = `assets-source/world-v4/legacy/collision/${assetId}.collision.json`;
const visualPath = `assets-source/world-v4/legacy/glb/${assetId}.glb`;
const read = (revision, path) => execFileSync('git', ['show', `${revision}:${path}`], { maxBuffer: 8 * 1024 * 1024 });
const normalized = bytes => bytes.toString('utf8').replace(/\r\n/g, '\n');
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const before = normalized(read(q1, sourcePath)), after = normalized(read(consumer, sourcePath));
assert.equal(sha(after), '8a8a5643c174b012d2a9fe2b8afb1ab59354ddff6fbcd9936270485cef0e7afd');
const parse = source => ts.createSourceFile(sourcePath, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
let declarations = 0, exports = 0;
const result = ts.transform(parse(after), [context => root => {
  function visit(node) {
    if (ts.isVariableStatement(node) && node.declarationList.declarations.length === 1 &&
        node.declarationList.declarations[0].name.getText() === 'collisionSidecar') {
      declarations++;
      return undefined;
    }
    if (ts.isShorthandPropertyAssignment(node) && node.name.text === 'collisionSidecar') {
      exports++;
      return undefined;
    }
    return ts.visitEachChild(node, visit, context);
  }
  return ts.visitNode(root, visit);
}]);
try {
  const printer = ts.createPrinter({ removeComments: true, newLine: ts.NewLineKind.LineFeed });
  const tokens = source => {
    const scanner = ts.createScanner(ts.ScriptTarget.Latest, true, ts.LanguageVariant.Standard, source);
    const result = [];
    for (let token = scanner.scan(); token !== ts.SyntaxKind.EndOfFileToken; token = scanner.scan()) {
      result.push([token, scanner.getTokenText()]);
    }
    return result;
  };
  assert.equal(declarations, 1); assert.equal(exports, 1);
  assert.deepEqual(tokens(printer.printFile(result.transformed[0])), tokens(printer.printFile(parse(before))),
    'C source must differ only by the collisionSidecar declaration and returned field');
} finally { result.dispose(); }
const sidecarBytes = normalized(read(consumer, sidecarPath));
assert.equal(sha(sidecarBytes), '49383b0d3e93512089f5356dd4d9d9d58f60388c59d5e917734718a8d2c73200');
const sidecar = JSON.parse(sidecarBytes);
assert.deepEqual(sidecar.frame, { space: 'world', axes: 'ENH' });
assert.equal(sidecar.floors.length, 1); assert.equal(sidecar.colliders.length, 52);
const visualBytes = read(consumer, visualPath);
assert.deepEqual(visualBytes, read(q1, visualPath), 'reuse existing visual bytes');
assert.equal(sha(visualBytes), 'cb5038b245d0931e16c18a3da4c1191a2fc75df6701088349296896182d7578f');
const review = JSON.parse(read(consumer, 'assets-source/world-v4/legacy/runtime/c-legacy-budget-r1.review.json'));
assert.equal(review.historicalDigestCorrection.sourceBuilderSha256, sha(after));
assert.equal(review.historicalDigestCorrection.sidecarSha256, sha(sidecarBytes));
assert.equal(review.historicalDigestCorrection.assetId, assetId);
const closure = {
  schemaVersion: 1,
  assetId, q1Baseline: q1, consumerRevision: consumer, sourcePath,
  sourceChange: 'collisionSidecar export only; native geometry/surfaceAt/blocked unchanged',
  q1SourceSha256: sha(before), consumerSourceSha256: sha(after),
  sidecarPath, sidecarSource: 'existing C exact source export; absent from Q1 baseline',
  sidecarSha256: sha(sidecarBytes), visualPath, visualSha256: sha(visualBytes),
  frame: sidecar.frame, floors: 1, blockers: 52, licenseId: 'MIT',
  historicalDigestCorrection: review.historicalDigestCorrection,
  authority: 'source/byte closure only; C owns physics, D owns Host selection',
};
const outputPath = 'assets-source/world-v4/legacy/q1/q1-north-ridge-source-closure.json';
const output = JSON.stringify(closure, null, 2) + '\n';
if (process.argv.includes('--write')) writeFileSync(outputPath, output);
else assert.equal(normalized(readFileSync(outputPath)), output);
console.log(JSON.stringify({ outputPath, sourceChange: closure.sourceChange, sourceSha256: sha(after), sidecarSha256: sha(sidecarBytes), floors: 1, blockers: 52 }));
