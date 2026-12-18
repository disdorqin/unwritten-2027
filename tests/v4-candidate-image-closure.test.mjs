import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const read = name => readFileSync(new URL('../tools/'+name,import.meta.url),'utf8');

test('4.0 image carries the verifier literal source files outside its web-only stage',()=>{
  const docker=read('Dockerfile.v4-candidate');
  const stages=docker.split(/^FROM /m).slice(1);
  assert.equal(stages.length,3);
  assert.match(stages[0],/^[^\r\n]+ AS authority\b/);
  assert.match(stages[2],/^authority\r?\n/);
  const imageCopies=[...([stages[0],stages[2]].join('\n')).matchAll(/^COPY (?!-)(\S+) \.\/(\S+)$/gm)];
  const verifier=read('verify-v4-package.mjs');
  const sourceFiles=[...verifier.matchAll(/\bsource\('([^']+)'\)/g)].map(m=>m[1]);
  assert.ok(sourceFiles.includes('assets-source/world-v4/space/d19-landing-kit/variant.json'));
  for(const file of sourceFiles) {
    assert.ok(imageCopies.some(([,from,to])=>from.endsWith('/')?to===from&&file.startsWith(from):
      from===file&&(to===file||to===file.slice(0,file.lastIndexOf('/')+1))),file+' missing in final image COPY');
  }
});

test('the space verifier manifest is the only d19 file admitted to the image build context',()=>{
  const rules=read('Dockerfile.v4-candidate.dockerignore').split(/\r?\n/).filter(s=>s&&!s.startsWith('#'));
  assert.deepEqual(rules.slice(rules.indexOf('assets-source/world-v4/*')),[
    'assets-source/world-v4/*',
    '!assets-source/world-v4/legacy/',
    '!assets-source/world-v4/space/',
    'assets-source/world-v4/space/*',
    '!assets-source/world-v4/space/d19-landing-kit/',
    'assets-source/world-v4/space/d19-landing-kit/*',
    '!assets-source/world-v4/space/d19-landing-kit/variant.json',
  ]);
});
