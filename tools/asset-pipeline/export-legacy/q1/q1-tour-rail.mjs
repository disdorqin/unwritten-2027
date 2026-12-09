/** Q1 town tour-railway package (railway entity handoff).
 *
 * Captures the ORIGINAL tour railway (track, platforms and the two coasting
 * vehicles) through b-legacy-export into `q1/railway`, then records the exact
 * stops, boarding foot, route samples, cycle timing and content hashes. The
 * ride controller/authority is NOT granted here; Q2 mounts the asset and Q1
 * owns the later ride authority. No terrain, collider or permission changes.
 *
 * Usage: node --import tsx tools/asset-pipeline/export-legacy/q1/q1-tour-rail.mjs [--write]
 */
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createTerrainGrid } from '../../../voxel-tavern/town-blockout/terrain.ts';
import { createTownRailway } from '../../../voxel-tavern/town-blockout/town-railway.ts';

const ROOT = new URL('../../../../', import.meta.url);
const DIR = 'assets-source/world-v4/legacy/q1/railway/';
const OUT = DIR + 'q1-tour-rail.json';
const CHUNK = DIR + 'town-rail.chunk.json';
const read = (path) => readFileSync(new URL(path, ROOT));
const round = (value, digits = 4) => Math.round(value * 10 ** digits) / 10 ** digits;
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');

const grid = createTerrainGrid();
const railway = createTownRailway(grid, () => 0);
const chunk = JSON.parse(read(CHUNK).toString('utf8'));
const asset = chunk.assets.find((row) => row.assetId === 'uw.town.town-rail.town-tour-railway.01');
if (!asset) throw Error('tour-rail chunk lost its asset');
if (asset.collision.uri.startsWith('unresolved:')) throw Error('tour-rail collision is unresolved');
const glb = read(DIR + asset.visual.lods[0].uri);
const collision = read(DIR + asset.collision.uri);
const collisionJson = JSON.parse(collision.toString('utf8'));
// The runtime mirror is served from public/models; keep the bytes identical.
const publicGlb = read('public/models/world-v4/legacy/q1/railway/' + asset.visual.lods[0].uri);
const publicCollision = read('public/models/world-v4/legacy/q1/railway/' + asset.collision.uri);
if (!glb.equals(publicGlb) || !collision.equals(publicCollision)) throw Error('railway public mirror drifted');

const points = railway.route.points.map((p) => ({ east: round(p.x), north: round(-p.z), height: round(p.y) }));
const spans = points.slice(1).map((p, i) => Math.hypot(p.east - points[i].east, p.north - points[i].north));
const grades = points.slice(1).map((p, i) => Math.abs(p.height - points[i].height) / spans[i]);
const maxGrade = Math.max(...grades);
if (!(maxGrade <= .23)) throw Error('town tour rail grade regressed: ' + maxGrade);

const stops = railway.stops.map((stop) => ({
  id: stop.id, label: stop.label, east: round(stop.x), north: round(stop.n),
  ground: round(stop.ground), railY: round(stop.railY), yaw: round(stop.yaw),
  axis: stop.axis, halfLength: stop.halfLength, speed: stop.speed, distance: round(stop.distance),
  ...(stop.stairs ? { stairs: stop.stairs } : {}), ...(stop.trail ? { trail: stop.trail } : {}),
  direction: stop.direction, arrival: stop.arrival,
}));
if (stops.length < 4) throw Error('tour-rail stops lost');

const document = {
  schemaVersion: 1, candidateOnly: true, mountAllowed: false, authority: 'none',
  scope: 'Original town tour railway V plus route/stops. No ride, seat, transport permission or terrain change is granted here.',
  frame: 'world ENH; route height is the rail top sampled by the original timetable',
  asset: {
    assetId: asset.assetId, chunkId: chunk.chunkId, domainId: chunk.domainId,
    glb: { source: DIR + asset.visual.lods[0].uri, public: 'public/models/world-v4/legacy/q1/railway/' + asset.visual.lods[0].uri,
      sha256: sha(glb), bytes: glb.length },
    collision: { source: DIR + asset.collision.uri, public: 'public/models/world-v4/legacy/q1/railway/' + asset.collision.uri,
      sha256: sha(collision), bytes: collision.length, floors: collisionJson.floors?.length ?? 0, colliders: collisionJson.colliders?.length ?? 0 },
    instance: chunk.instances[0].transform,
  },
  route: { length: round(railway.route.length), points: points.length, maxGrade: round(maxGrade), step: round(railway.route.step), samples: points },
  stops, boarding: { east: round(railway.boarding.x), north: round(railway.boarding.n), ground: round(railway.boarding.ground) },
  timing: { cycleSeconds: round(railway.cycleSeconds, 3), dwellSeconds: railway.dwellSeconds },
  seat: { east: round(railway.view.position.x), north: round(-railway.view.position.z), height: round(railway.view.position.y) },
  runtimeContract: 'Q2 mounts the asset at the recorded instance transform. Q1 supplies the ride controller (board/disembark along route+stops) and the authoritative transport state; the server remains the sole motion authority. The captured vehicles are at phase 0; a moving train needs the runtime transform, not a second baked copy.',
  note: 'The asset collision is the builder explicit platform/track floors and colliders. The vehicle seats are not walkable floors.',
};
const bytes = Buffer.from(JSON.stringify(document) + '\n');
if (process.argv.includes('--write')) {
  mkdirSync(new URL('.', new URL(OUT, ROOT)), { recursive: true });
  writeFileSync(new URL(OUT, ROOT), bytes);
} else {
  const previous = read(OUT);
  if (!previous.equals(bytes)) throw Error('tour-rail package changed: ' + OUT);
}
console.log(JSON.stringify({ stops: stops.length, routePoints: points.length, length: document.route.length, glbBytes: glb.length, floors: document.asset.collision.floors, colliders: document.asset.collision.colliders, maxGrade: document.route.maxGrade, bytes: bytes.length }));
