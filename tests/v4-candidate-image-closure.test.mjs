import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';

const read = name => readFileSync(new URL('../tools/'+name,import.meta.url),'utf8');

test('4.0 image carries the verifier literal source files outside its web-only stage',()=>{
  const docker=read('Dockerfile.v4-candidate');
  const stages=docker.split(/^FROM /m).slice(1);
  assert.equal(stages.length,3);
  assert.match(stages[0],/^[^\r\n]+ AS authority\b/);
  assert.match(stages[2],/^authority\r?\n/);
  const imageCopies=[...([stages[0],stages[2]].join('\n')).matchAll(/^COPY (?!-)([^\r\n]+?) \.\/(\S+)\r?$/gm)]
    .flatMap(([,from,to])=>from.split(/\s+/).map(file=>[file,to]));
  const verifier=read('verify-v4-package.mjs');
  const sourceFiles=[...verifier.matchAll(/\bsource\('([^']+)'\)/g)].map(m=>m[1]);
  assert.ok(sourceFiles.includes('assets-source/world-v4/space/d19-landing-kit/variant.json'));
  const skyDir='assets-source/world-v4/sky/d-p01-closed-runtime-v1/';
  sourceFiles.push(...['uw.sky.core-link-r3.east-overpass.json','uw.sky.main-island-r2.main-terrain-1--1.json','uw.sky.main-island-r2.main-terrain-1-0.json','uw.sky.annex.bridge64.json','uw.sky.annex.terrain-0-0.json'].map(s=>skyDir+s));
  sourceFiles.push('src/client/engine/world/original-sky-academy-intake.ts');
  for(const pack of ['academy-full-v1','annex-neighbourhood-intake-v1']) sourceFiles.push('assets-source/world-v4/sky/'+pack+'/mount-pins-r1.json');
  const engineDir='src/client/engine/physics/';
  sourceFiles.push(...['original-sky-core.ts','original-sky-east-support.ts','collision-sidecar.ts','support.ts'].map(s=>engineDir+s));
  for(const file of sourceFiles) {
    assert.ok(imageCopies.some(([from,to])=>from.endsWith('/')?to===from&&file.startsWith(from):
      from===file&&(to===file||to===file.slice(0,file.lastIndexOf('/')+1))),file+' missing in final image COPY');
  }
});

test('the browser build receives the original tower bell source',()=>{
  const web=read('Dockerfile.v4-candidate').split(/^FROM /m)[2];
  assert.match(web,/^COPY tools\/voxel-tavern\/tower-chime\.ts \.\/tools\/voxel-tavern\//m);
});

test('only the exact additional sky sidecars and space verifier manifest enter the image context',()=>{
  const rules=read('Dockerfile.v4-candidate.dockerignore').split(/\r?\n/).filter(s=>s&&!s.startsWith('#'));
  assert.deepEqual(rules.slice(rules.indexOf('assets-source/world-v4/*')),[
    'assets-source/world-v4/*',
    '!assets-source/world-v4/legacy/',
    '!assets-source/world-v4/sky/',
    'assets-source/world-v4/sky/*',
    '!assets-source/world-v4/sky/d-p01-closed-runtime-v1/',
    'assets-source/world-v4/sky/d-p01-closed-runtime-v1/*',
    '!assets-source/world-v4/sky/d-p01-closed-runtime-v1/uw.sky.core-link-r3.east-overpass.json',
    '!assets-source/world-v4/sky/d-p01-closed-runtime-v1/uw.sky.main-island-r2.main-terrain-1--1.json',
    '!assets-source/world-v4/sky/d-p01-closed-runtime-v1/uw.sky.main-island-r2.main-terrain-1-0.json',
    '!assets-source/world-v4/sky/d-p01-closed-runtime-v1/uw.sky.annex.bridge64.json',
    '!assets-source/world-v4/sky/d-p01-closed-runtime-v1/uw.sky.annex.terrain-0-0.json',
    '!assets-source/world-v4/sky/academy-full-v1/',
    'assets-source/world-v4/sky/academy-full-v1/*',
    '!assets-source/world-v4/sky/academy-full-v1/mount-pins-r1.json',
    '!assets-source/world-v4/sky/academy-full-v1/compiled-support-r1/',
    'assets-source/world-v4/sky/academy-full-v1/compiled-support-r1/*',
    '!assets-source/world-v4/sky/academy-full-v1/compiled-support-r1/uw.sky.*.json',
    '!assets-source/world-v4/sky/annex-neighbourhood-intake-v1/',
    'assets-source/world-v4/sky/annex-neighbourhood-intake-v1/*',
    '!assets-source/world-v4/sky/annex-neighbourhood-intake-v1/mount-pins-r1.json',
    '!assets-source/world-v4/sky/annex-neighbourhood-intake-v1/uw.sky.*.json',
    '!assets-source/world-v4/space/',
    'assets-source/world-v4/space/*',
    '!assets-source/world-v4/space/d19-landing-kit/',
    'assets-source/world-v4/space/d19-landing-kit/*',
    '!assets-source/world-v4/space/d19-landing-kit/variant.json',
  ]);
});


test('closed sky optional boot and Vite import use only the documented 77 support files',()=>{
  const docker=read('Dockerfile.v4-candidate').split(/^FROM /m)[1];
  const sky='assets-source/world-v4/sky/';
  const readAsset=file=>JSON.parse(readFileSync(new URL('../'+sky+file,import.meta.url),'utf8'));
  const academy=readAsset('academy-full-v1/mount-pins-r1.json');
  const annex=readAsset('annex-neighbourhood-intake-v1/mount-pins-r1.json');
  const check=(dir,pins)=>{
    assert(docker.includes(sky+dir+'/uw.sky.*.json ./'+sky+dir+'/'),dir);
    const indexed=readdirSync(new URL('../'+sky+dir+'/',import.meta.url)).filter(n=>/^uw\.sky\..+\.json$/.test(n)).sort();
    assert.deepEqual(indexed,pins.sort());
  };
  check('academy-full-v1/compiled-support-r1',academy.pins.filter(p=>!p.id.endsWith('terrain-0-0')).map(p=>p.support.file));
  check('annex-neighbourhood-intake-v1',annex.assets.map(a=>a.support.file));
  assert.equal(academy.pins.length-1+annex.assets.length,77);
});
