import { createReadStream } from 'node:fs';
import { mkdir, stat, realpath } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startPresence } from '../src/presence/start.js';
import { createGoalBMountedPolicy } from './voxel-tavern/town-blockout/goal-b-mounted-policy.js';

/** J-A02 local entry: the ORIGINAL formal Node Presence service (same
 * version, isolated port + isolated durable guest ledger) serving the built
 * 4.0 v4-slice candidate. No public bind, no second room service, no browser
 * automation. Mirrors tools/start-d-j01-mounted-local.ts semantics. */
if (process.env.PRESENCE_PERSISTENT_GUESTS !== 'on' || process.env.PRESENCE_UNIFIED_DOMAINS !== 'on' || process.env.PRESENCE_HOST !== '127.0.0.1')
  throw Error('Explicit local unified persistent configuration required.');
const supplied = process.env.PRESENCE_LOCAL_WEB_DIR;
if (!supplied) throw Error('PRESENCE_LOCAL_WEB_DIR must identify the built dist/client directory.');
const root = await realpath(supplied);
if (!(await stat(resolve(root, 'v4-slice.html'))).isFile()) throw Error('Build the v4-slice entry first (npx vite build).');
const suppliedAssets = process.env.PRESENCE_LOCAL_ASSET_DIR;
const assetRoot = suppliedAssets ? await realpath(suppliedAssets) : resolve(root, 'vertical-slice');
const ledger = process.env.PRESENCE_GUEST_LEDGER_DIR;
if (!ledger) throw Error('PRESENCE_GUEST_LEDGER_DIR must point at an isolated guest ledger directory.');
await mkdir(ledger, { recursive: true });

const media: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml', '.glb': 'model/gltf-binary', '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.txt': 'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8', '.b64': 'text/plain; charset=utf-8',
};
const server = await startPresence((req, res) => {
  if (!['GET', 'HEAD'].includes(req.method ?? '')) { res.writeHead(405).end(); return; }
  let pathname: string;
  try { pathname = decodeURIComponent(new URL(req.url ?? '/', 'http://127.0.0.1').pathname); } catch { res.writeHead(400).end(); return; }
  if (pathname === '/healthz') {
    res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' });
    res.end(req.method === 'HEAD' ? undefined : 'v4-slice ja02 ' + process.env.JA02_TAG);
    return;
  }
  const isLegacyAsset = pathname.startsWith('/vertical-slice/');
  const routeRoot = isLegacyAsset ? assetRoot : root;
  const routePath = isLegacyAsset ? pathname.slice('/vertical-slice/'.length) : pathname === '/' ? 'v4-slice.html' : pathname.slice(1);
  const path = resolve(routeRoot, routePath);
  if (!path.startsWith(routeRoot + sep)) { res.writeHead(404).end(); return; }
  void realpath(path).then(async file => {
    if (!file.startsWith(routeRoot + sep)) throw Error('outside static root');
    const info = await stat(file);
    if (!info.isFile()) throw Error('not a file');
    res.writeHead(200, { 'content-type': media[extname(file)] ?? 'application/octet-stream', 'content-length': info.size });
    if (req.method === 'HEAD') res.end();
    else createReadStream(file).on('error', () => res.destroy()).pipe(res);
  }).catch(() => { if (!res.headersSent) res.writeHead(404).end(); else res.destroy(); });
}, undefined, {
  wakeFrontOnStart: process.env.PRESENCE_WAKE_FRONT_ON_START === 'on',
  createCablePolicy: async context => {
    const mounted = await createGoalBMountedPolicy(context);
    console.log('Mounted cable geometry certification:', JSON.stringify(mounted.certification));
    return mounted;
  },
});
console.log(`J-A02 isolated formal presence: http://127.0.0.1:${(server.address() as import('node:net').AddressInfo).port}/`);
