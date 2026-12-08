import { createReadStream } from 'node:fs';
import { mkdir, stat, realpath } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDP01ClosedPreparation } from '../src/server/d-p01-closed-preparation.mjs';
import { createDP02ClosedPreparation } from '../src/server/d-p02-closed-preparation.mjs';
import { createDP02ExactMeshPreparation } from '../src/server/d-p02-exact-mesh-preparation.mjs';
import { createCP01PinnedJson,createCFullPinnedJson,createOriginalPolicyPinnedJson } from '../src/server/c-p01-pinned-json.mjs';
import { createCJoinedPinnedJson } from '../src/server/c-joined-pinned-json.mjs';
import { createLegacyBudgetPreparation } from '../src/server/d-legacy-budget-preparation.mjs';
import { loadFullDoorCatalogue } from '../src/server/c-full-door-catalogue.js';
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
// Explicit isolated candidate asset intake, not a player-entry grant.
// Only this local entry exposes the D source sidecars (the exact frozen list).
const prepareEnabled = process.env.UW4_CANDIDATE_PREPARE === 'on';
const preparationOnly = process.env.UW4_PREPARATION_ONLY === 'on';
if (preparationOnly && !prepareEnabled) throw Error('Preparation-only requires explicit candidate intake.');
const projectRoot = await realpath(fileURLToPath(new URL('../', import.meta.url)));
const officeEnabled=process.env.UW4_CANDIDATE_OFFICE==='on';
if(officeEnabled&&preparationOnly)throw Error('Office runtime requires original mounted authority');
const modelsRoot = prepareEnabled||officeEnabled ? await realpath(resolve(projectRoot, 'public/models')) : undefined;
const dP01 = prepareEnabled ? createDP01ClosedPreparation(projectRoot) : undefined;
const dP02 = prepareEnabled ? createDP02ClosedPreparation(projectRoot) : undefined;
const exactStationEnabled=process.env.UW4_CANDIDATE_STATION_EXACT==='on';
if(exactStationEnabled&&(!prepareEnabled||!preparationOnly))throw Error('Exact station selection requires isolated preparation-only mode');
const dP02Exact=exactStationEnabled?createDP02ExactMeshPreparation(projectRoot,ledger):undefined;
const cP01Json = prepareEnabled&&modelsRoot ? createCP01PinnedJson(modelsRoot,true) : undefined;
const originalPolicyJson = prepareEnabled ? createOriginalPolicyPinnedJson(assetRoot) : undefined;
const cJoinedEnabled = process.env.UW4_CANDIDATE_JOINED==='on';
if(cJoinedEnabled&&(!modelsRoot||!preparationOnly))throw Error('Joined aperture resources require explicit isolated preparation-only mode');
const joinedTown=cJoinedEnabled?createLegacyBudgetPreparation(projectRoot,ledger):undefined;
const cFullJson = modelsRoot&&(process.env.UW4_CANDIDATE_FULL==='on'||cJoinedEnabled) ? (cJoinedEnabled?createCJoinedPinnedJson(modelsRoot):createCFullPinnedJson(modelsRoot)) : undefined;
// Verify the fixed dynamic leaf identities and their continuous occupancy
// envelopes before exposing the full closed selection. Still no action grant.
if(cFullJson)console.log('C full closed door catalogue: '+loadFullDoorCatalogue(cFullJson).size+' pinned swept occupancy envelopes (authority none)');

const media: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml', '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json', '.wasm': 'application/wasm', '.mp3': 'audio/mpeg',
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
  if (pathname === '/__uw4/prepare/d-p01-sky' && dP01) {
    res.writeHead(200, {'content-type':'application/json', 'cache-control':'no-store', 'content-length':dP01.bytes.length});
    res.end(req.method === 'HEAD' ? undefined : dP01.bytes);
    return;
  }
  if (pathname === '/__uw4/prepare/d-p02-station' && dP02) {
    res.writeHead(200, {'content-type':'application/json','cache-control':'no-store','content-length':dP02.bytes.length});
    res.end(req.method === 'HEAD' ? undefined : dP02.bytes);return;
  }
  const canonical = (pathname==='/__uw4/prepare/d-p02-station-exact'?dP02Exact?.bytes:dP02Exact?.sourceBytes.get(pathname))??(pathname==='/__uw4/prepare/legacy-town-budget'?joinedTown?.bytes:joinedTown?.sourceBytes.get(pathname))??originalPolicyJson?.get(pathname)??cFullJson?.get(pathname)??cP01Json?.get(pathname);
  if (canonical) {
    res.writeHead(200, {'content-type':'application/json', 'cache-control':'no-store', 'content-length':canonical.length});
    res.end(req.method === 'HEAD' ? undefined : canonical);
    return;
  }
  const isLegacyAsset = pathname.startsWith('/vertical-slice/');
  const isModel = pathname.startsWith('/models/');
  const isDP01Source = pathname.startsWith('/d-p01-source/');
  const isDP02Source = pathname.startsWith('/d-p02-source/');
  const source = dP01?.sourceFiles.get(pathname) ?? dP02?.sourceFiles.get(pathname);
  if ((isModel && (!modelsRoot||!prepareEnabled&&(!officeEnabled||!/^\/models\/world-v4\/legacy\/original-town-office-r1\/(?:envelope\.json|registry\.json|office\.collision\.json|office\.glb)$/.test(pathname)))) || ((isDP01Source || isDP02Source) && !source)) { res.writeHead(404).end(); return; }
  const routeRoot = isDP01Source || isDP02Source ? projectRoot : isModel ? modelsRoot! : isLegacyAsset ? assetRoot : root;
  const routePath = isModel ? pathname.slice('/models/'.length) : isLegacyAsset ? pathname.slice('/vertical-slice/'.length) : pathname === '/' ? 'v4-slice.html' : pathname.slice(1);
  const path = source ?? resolve(routeRoot, routePath);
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
  // No grants or mounted policy in the explicit closed-resource diagnostic.
  // Normal local candidate always reuses the original mounted policy.
  ...(preparationOnly ? {} : {createCablePolicy: async (context: Parameters<typeof createGoalBMountedPolicy>[0]) => {
    const mounted = await createGoalBMountedPolicy(context);
    console.log('Mounted cable geometry certification:', JSON.stringify(mounted.certification));
    return mounted;
  }}),
});
console.log(`J-A02 isolated formal presence: http://127.0.0.1:${(server.address() as import('node:net').AddressInfo).port}/`);
