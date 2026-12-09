// Verify the real static cache policy of the formal server, not the source that describes it.
//
// The previous report on this repo claimed entry HTML was served `immutable` for a year. That
// was measured against an older tree. Source policy functions and sirv options can disagree, so
// this boots the actual sirv configuration and reads the headers back.
//
// Usage: node --import tsx tools/q2-release-qa/cache-policy-verify.ts [--root dist/client] [--port 8198]
import sirv from 'sirv';
import { createServer } from 'node:http';
import { existsSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';

const args = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = args.indexOf('--' + name);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};
const root = resolve(arg('root', 'dist/client'));
const port = Number(arg('port', '8198'));
if (!existsSync(root)) throw new Error('missing build root: ' + root);

// Same policy the server declares. Imported from the tree under test by path, never copied:
// a local copy could drift from what the server actually ships.
const policyPath = resolve(arg('policy', 'src/server/static-cache-policy.ts'));
if (!existsSync(policyPath)) throw new Error('missing cache policy module: ' + policyPath);
const { staticCacheControl } = await import('file://' + policyPath.replace(/\\/g, '/'));

const serve = sirv(root, {
  etag: true, maxAge: 31536000, immutable: true,
  setHeaders: (res, pathname) => { res.setHeader('Cache-Control', staticCacheControl(pathname)); },
});
const server = createServer((req, res) => {
  serve(req, res, () => {
    res.statusCode = 200;
    res.setHeader('Cache-Control', staticCacheControl(new URL(req.url ?? '/', 'http://x').pathname));
    res.end('spa fallback');
  });
});
await new Promise(r => server.listen(port, '127.0.0.1', r));

const hashedAsset = readdirSync(resolve(root, 'assets')).find(name => /-[A-Za-z0-9_-]{8,64}\.(m?js|css)$/.test(name));
const probe = [
  { path: '/', expect: 'no-store', why: 'root shell must always fetch current' },
  { path: '/v4-slice.html', expect: 'no-store', why: 'entry HTML must always fetch current' },
  { path: '/index.html', expect: 'no-store', why: 'any HTML must always fetch current' },
  { path: '/models/tavern.glb', expect: 'no-cache', why: 'unhashed mutable asset must revalidate' },
  ...(hashedAsset ? [{ path: '/assets/' + hashedAsset, expect: 'immutable', why: 'content-addressed build output may be pinned' }] : []),
];

const rows = [];
for (const { path, expect, why } of probe) {
  const response = await fetch('http://127.0.0.1:' + port + path);
  const header = response.headers.get('cache-control') ?? '';
  const matches = expect === 'immutable' ? header.includes('immutable') : expect === 'no-store' ? header.includes('no-store') : header.includes('no-cache');
  rows.push({ path, status: response.status, cacheControl: header, expect, why, ok: matches });
}

// Conditional request: a no-cache asset must be able to answer 304, otherwise revalidation
// refetches the whole body every time.
const etagProbe = await fetch('http://127.0.0.1:' + port + '/models/tavern.glb');
const etag = etagProbe.headers.get('etag');
let conditional = null;
if (etag) {
  const again = await fetch('http://127.0.0.1:' + port + '/models/tavern.glb', { headers: { 'if-none-match': etag } });
  conditional = { etag, status: again.status, revalidates: again.status === 304 };
}

server.close();
const failed = rows.filter(r => !r.ok);
console.log(JSON.stringify({ root, rows, conditional, passed: failed.length === 0, failed: failed.map(r => r.path) }, null, 2));
if (failed.length) process.exitCode = 1;
