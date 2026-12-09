// Read-only check of an isolated candidate package, NOT a production cutover or gameplay sign-off.
// node tools/verify-v4-package.mjs http://127.0.0.1:PORT /path/to/built/dist/client <40-char-source-SHA>
// Start the real candidate host with JA02_TAG set to that SHA and an isolated guest ledger.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
export async function verifyV4Package(base, dist, sha, source) {
  assert.match(sha, /^[a-f0-9]{40}$/, 'expected exact source SHA');
  const url = new URL(base);
  assert.ok(url.protocol === 'http:' && ['127.0.0.1','[::1]'].includes(url.hostname)
    && !url.username && !url.password && url.pathname === '/' && !url.search && !url.hash, 'isolated loopback origin required');
  const request = async (path, mime, size, cache) => {
    const fetchPath=options=>fetch(new URL(path,url),{...options,redirect:'error',signal:AbortSignal.timeout(10000)});
    const h=await fetchPath({method:'HEAD'});
    assert.equal(h.status,200,path+' HEAD');
    assert.match(h.headers.get('content-type')??'',mime,path+' HEAD');
    if(cache)assert.match(h.headers.get('cache-control')??'',cache,path+' HEAD cache policy');
    if(h.headers.has('content-length'))assert.equal(Number(h.headers.get('content-length')),size,path+' HEAD length');
    assert.equal((await h.arrayBuffer()).byteLength,0,path+' HEAD body');
    // A nonmatching validator must re-fetch; never accept a stale 304 from
    // another release. This candidate does not promise an ETag implementation.
    const r=await fetchPath({headers:{'If-None-Match':'"uw4-preflight-unmatched-release"','Cache-Control':'no-cache'}});
    assert.equal(r.status, 200, path); assert.match(r.headers.get('content-type') ?? '', mime, path);
    if(cache)assert.match(r.headers.get('cache-control')??'',cache,path+' cache policy');
    const chunks = []; let n = 0;
    for await (const c of r.body) { n += c.length; assert.ok(n <= size, path+' exceeds expected length'); chunks.push(c); }
    return Buffer.concat(chunks);
  };
  const exact = async (path, mime, expected, cache) => {
    const bytes = await request(path, mime, expected.length, cache);
    assert.equal(sha256(bytes), sha256(expected), path+' differs from candidate build/source');
  };
  const health = Buffer.from('v4-slice ja02 '+sha);
  await exact('/healthz', /^text\/plain\b/i, health,/^no-store$/);
  const html = await readFile(resolve(dist,'v4-slice.html'));
  await exact('/', /^text\/html\b/i, html,/^no-store$/);
  await exact('/v4-slice.html', /^text\/html\b/i, html,/^no-store$/);
  const modules = [...html.toString().matchAll(/<script\b[^>]*\bsrc=["']([^"']+)["']/gi)].map(m=>m[1]);
  assert.ok(modules.length && modules.every(p=>/^\/assets\/[a-z\d_.-]+\.js$/i.test(p)), 'expected built JS, not a Vite source tree');
  for (const p of new Set(modules)) await exact(p, /^(?:application|text)\/(?:javascript|ecmascript)\b/i, await readFile(resolve(dist,p.slice(1))),/^public, max-age=31536000, immutable$/);
  const registry = 'assets-source/world-v4/legacy/legacy-world.registry.json';
  await exact('/vertical-slice/legacy-world.registry.json', /^application\/json\b/i, source(registry),/^no-cache$/);
  const pins = JSON.parse(source('src/client/engine/world/original-upper-cabin-visual-pins.json')).cabins;
  assert.ok(pins.length > 0);
  for(const pin of pins){
    assert.match(pin.uri,/^\/models\/world-v4\/legacy\/original-upper-cabins-r1\/cabin-\d+\.glb$/);
    const bytes=await request(pin.uri,/^model\/gltf-binary\b/i,pin.bytes,/^no-cache$/);
    assert.equal(bytes.length,pin.bytes,pin.uri); assert.equal(sha256(bytes),pin.sha256,pin.uri);
  }
  const missing=await fetch(new URL('/__uw4_preflight_missing__/'+sha,url),{redirect:'error',signal:AbortSignal.timeout(10000)});
  assert.equal(missing.status,404,'unknown static path must not be a successful SPA shell');
  assert.equal(missing.headers.get('cache-control'),'no-store','missing static path must not be cached');
  await missing.arrayBuffer();
  return {sha,checks:5+new Set(modules).size+pins.length,scope:'isolated 4.0 entry, HEAD/GET, built modules, canonical registry, cabin bytes and cache policy; not gameplay or deployment'};
}
if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const root=fileURLToPath(new URL('../',import.meta.url));
  // In the smoke image compare with its packaged closure. Outside it, use the independent Git tree.
  const image=process.argv.length===3 && process.argv[2]==='--image';
  const [base,dist,sha]=image ? ['http://127.0.0.1:'+process.env.PRESENCE_PORT,process.env.PRESENCE_LOCAL_WEB_DIR,process.env.JA02_TAG] : process.argv.slice(2);
  const result=await verifyV4Package(base,dist,sha,p=>image ? readFileSync(resolve(root,p)) : execFileSync('git',['show',sha+':'+p],{cwd:root}));
  console.log(JSON.stringify(result));
}
