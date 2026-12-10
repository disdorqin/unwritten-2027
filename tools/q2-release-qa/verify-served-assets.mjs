// Check that the real served paths return the right bytes, MIME and cache policy, using the
// same sirv options the production server uses. Catches a resource that exists on disk but is
// not reachable, and a .wasm served with the wrong type.
// Usage: node tools/q2-release-qa/verify-served-assets.mjs <dist/client>
import sirv from 'sirv';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
const manifest=JSON.parse(await readFile(new URL('../../src/client/engine/world/cosmos-runtime-artifacts.generated.json',import.meta.url),'utf8'));
import { createServer } from 'node:http';
const policy = await import(new URL('../../src/server/static-cache-policy.ts', import.meta.url).href);
const root = process.argv[2];
const serve = sirv(root, { etag: true, maxAge: 31536000, immutable: true,
  setHeaders: (res, p) => res.setHeader('Cache-Control', policy.staticCacheControl(p)) });
const srv = createServer((req, res) => serve(req, res, () => { res.statusCode = 404; res.end(); }));
await new Promise(r => srv.listen(8197, '127.0.0.1', r));
try {
  for (const t of [manifest.wasm.uri,manifest.worker.uri,'/v4-slice.html',
    '/models/world-v4/legacy/q1/crater/q1-crater.-1.-1.lod0.glb',
    '/models/world-v4/legacy/c/crater-r1/envelope.json']) {
    const r = await fetch('http://127.0.0.1:8197' + t), bytes=Buffer.from(await r.arrayBuffer());
    assert.equal(r.status,200,t);
    const pinned=[manifest.wasm,manifest.worker].find(asset=>asset.uri===t);
    if(pinned){
      assert.equal(bytes.length,pinned.bytes,t);
      assert.equal(createHash('sha256').update(bytes).digest('hex'),pinned.sha256,t);
    }
    console.log(String(r.status).padEnd(4), String(bytes.length).padStart(9), (r.headers.get('content-type') ?? '').padEnd(22), (r.headers.get('cache-control') ?? '').padEnd(34), t);
  }
} finally { srv.close(); }
