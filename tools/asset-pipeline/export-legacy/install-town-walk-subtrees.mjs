import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve, join, basename, sep } from 'node:path';
import { execFileSync } from 'node:child_process';

const project = resolve('.');
const scratch = process.env.DEVSPACE_MANAGED_TEMP && resolve(process.env.DEVSPACE_MANAGED_TEMP);
if (!scratch || !scratch.startsWith(resolve('D:/computer_download/devspace-managed-temp') + sep)) {
  throw Error('run through managed_temp.py on the approved D scratch volume');
}
const sourcePath = 'assets-source/world-v4/legacy/glb/uw.town.town-street.original-town-walk.01.glb';
const sourceBytes = readFileSync(sourcePath);
const sourceSha256 = createHash('sha256').update(sourceBytes).digest('hex');
const expectedSourceSha = 'b2a99c68d293ea28bf785102b3b7b0e73c888193fee8a87f5e7ab2cd877ef14d';
if (sourceSha256 !== expectedSourceSha) throw Error(`town-walk source changed: ${sourceSha256}`);
execFileSync(process.execPath, ['tools/asset-pipeline/export-legacy/town-glb-subtree-probe.mjs', '--write-split'],
  { env: { ...process.env, DEVSPACE_MANAGED_TEMP: scratch }, stdio: 'inherit' });
const reportPath = join(scratch, 'evidence', 'town-street-glb-subtree-probe.json');
const splitRoot = join(scratch, 'town-street-split-probe');
const report = JSON.parse(readFileSync(reportPath, 'utf8'));
if (report.parts.length !== 13 || report.splitMeshReferences !== 210 || report.sourceNodes !== report.splitNodes) {
  throw Error('town-walk split conservation report failed');
}
const target = resolve('assets-source/world-v4/legacy/glb/town-walk-subtrees');
const assetRoot = resolve('assets-source/world-v4/legacy');
if (!target.startsWith(assetRoot + sep)) throw Error('generated output path escaped legacy asset root');
const rows = report.parts.map(({ rootId, name, output, gzipBytes, enhBounds, sourceNodeIds,
  sourceMeshIds, sourceAccessorIds, sourceBufferViewIds, sourceMaterialIds }) => {
  const file = join(splitRoot, output), content = readFileSync(file);
  return { rootId, name, output, bytes: content.length, sha256: createHash('sha256').update(content).digest('hex'),
    gzipBytes, enhBounds, sourceNodeIds, sourceMeshIds, sourceAccessorIds, sourceBufferViewIds, sourceMaterialIds };
});
mkdirSync(target, { recursive: true });
for (const row of rows) {
  const content = readFileSync(join(splitRoot, row.output));
  const path = resolve(target, basename(row.output));
  if (existsSync(path)) {
    const old = readFileSync(path), sha = createHash('sha256').update(old).digest('hex');
    if (sha !== row.sha256 || old.length !== row.bytes) throw Error(`refusing to replace changed generated asset: ${path}`);
  } else writeFileSync(path, content, { flag: 'wx' });
}
const index = { schemaVersion: 1, source: { path: sourcePath, sha256: sourceSha256 }, split: 'authored-glb-root',
  generatedFrom: 'town-glb-subtree-probe.mjs', sourceNodes: report.sourceNodes, sourceMeshes: report.sourceMeshes,
  parts: rows.map(({ output, ...row }) => ({ ...row, uri: `glb/town-walk-subtrees/${output}` })) };
const indexPath = resolve('assets-source/world-v4/legacy/town-walk-subtrees.index.json');
if (existsSync(indexPath)) {
  const old = JSON.parse(readFileSync(indexPath, 'utf8'));
  if (JSON.stringify(old) !== JSON.stringify(index)) throw Error('refusing to replace changed town-walk subtree index');
} else writeFileSync(indexPath, JSON.stringify(index, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify({ sourceSha256, parts: rows.length, output: target, index: indexPath,
  totalBytes: rows.reduce((n, row) => n + row.bytes, 0), birthCandidateGzipBytes: rows.filter(row => ['clocktower', 'post-office', 'stage'].includes(row.name)).reduce((n, row) => n + row.gzipBytes, 0) }));
