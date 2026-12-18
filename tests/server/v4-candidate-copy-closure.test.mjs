import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { build } from 'esbuild';

test('isolated v4 image copies the repository imports of Presence and the verifier', async () => {
  // This is a pre-build source guard, not an OCI or dynamic asset test. The
  // web build has a separate stage and must not make runtime files appear here.
  const recipe = readFileSync('tools/Dockerfile.v4-candidate', 'utf8').replaceAll('\r', '');
  const authority = recipe.split('FROM authority AS web')[0];
  const final = recipe.split('\nFROM authority\n').at(-1);
  assert.ok(authority && final && authority !== final);
  const sources = [authority, final].flatMap(stage =>
    stage.split('\n').filter(line => line.startsWith('COPY ') && !line.startsWith('COPY --from'))
      .flatMap(line => line.trim().split(/\s+/).slice(1, -1)));
  const { metafile } = await build({
    entryPoints: ['tools/start-j-a02-v4-slice.ts', 'tools/verify-v4-package.mjs'],
    outdir: '.', write: false, bundle: true, metafile: true, logLevel: 'silent',
    platform: 'node', packages: 'external', format: 'esm',
  });
  const used = [...new Set(Object.keys(metafile.inputs).map(path => path.split(' with { ')[0]))];
  assert.ok(used.includes('tools/voxel-tavern/build-grand-clocktower.mjs'));
  assert.deepEqual(used.filter(path => !existsSync(path) ||
    !sources.some(source => source.endsWith('/') ? path.startsWith(source) : path === source)), []);
});
