// Check that the real served paths return the right bytes, MIME and cache policy, using the
// same sirv options the production server uses. Catches a resource that exists on disk but is
// not reachable, and a .wasm served with the wrong type.
// Usage: node tools/q2-release-qa/verify-served-assets.mjs <dist/client>
import sirv from 'sirv';
import { createServer } from 'node:http';
const policy = await import(new URL('../../src/server/static-cache-policy.ts', import.meta.url).href);
const root = process.argv[2];
const serve = sirv(root, { etag: true, maxAge: 31536000, immutable: true,
  setHeaders: (res, p) => res.setHeader('Cache-Control', policy.staticCacheControl(p)) });
const srv = createServer((req, res) => serve(req, res, () => { res.statusCode = 404; res.end(); }));
await new Promise(r => srv.listen(8197, '127.0.0.1', r));
for (const t of ['/models/world-v4/terrain/cosmos-5527114c5ab508e6.wasm',
  '/models/world-v4/terrain/cosmos-worker-a871d9babac11ee1.js', '/v4-slice.html',
  '/models/world-v4/legacy/q1/crater/q1-crater.-1.-1.lod0.glb',
  '/models/world-v4/legacy/c/crater-r1/envelope.json']) {
  const r = await fetch('http://127.0.0.1:8197' + t);
  const len = (await r.arrayBuffer()).byteLength;
  console.log(String(r.status).padEnd(4), String(len).padStart(9), (r.headers.get('content-type') ?? '').padEnd(22), (r.headers.get('cache-control') ?? '').padEnd(34), t);
}
srv.close();
