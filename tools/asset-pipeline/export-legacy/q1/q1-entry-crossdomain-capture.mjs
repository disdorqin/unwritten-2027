/* Q1 real entry-route + cross-domain first-article evidence from the live 3.x
   viewer. Read-only capture. No authority, mount, registry or production entry
   is changed. Caveats are recorded explicitly; null stays null. */
import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

const BASE = process.env.B_CAPTURE_URL ?? 'http://127.0.0.1:3191';
const OUT = resolve('assets-source/world-v4/legacy/q1');
const TAVERN_ANCHORS = resolve(OUT, 'tavern/tavern-anchors.json');
const SIDECAR = resolve(OUT, 'collision/uw.crater.meteor-crater.floor-worklight.01.collision.json');

const url = new URL('/tools/voxel-tavern/town-blockout.html', BASE);
url.searchParams.set('bCapture', '1');
const blobSha = rel => execFileSync('git', ['hash-object', rel], { encoding: 'utf8' }).trim();
const round = n => Number.isFinite(n) ? Number(n.toFixed(4)) : n;

// ENH points: outside south -> real south-wall gap -> interior -> 20-step stair.
// The gap centre/width/height come from Q1-02's real-collision-derived anchors,
// NOT from the AB failed tread9 point (E156.554/N220.927/H16).
const ROUTE = [
  ['outside-s2', 159, 221],
  ['outside-s1', 159, 223.5],
  ['door-approach-south', 159, 224.5],
  ['door-gap-south-wall', 159, 225],
  ['door-inner', 159, 225.6],
  ['interior-front', 159, 227],
  ['interior-centre', 159, 230],
  ['stair-base', 165.214689, 227.3125],
  ['stair-mid', 165.214689, 231],
  ['stair-top', 165.214689, 234.4375],
];

const browser = await chromium.launch({ channel: 'chrome', headless: true,
  args: ['--enable-unsafe-swiftshader', '--disable-background-timer-throttling'] });
let live;
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const pageErrors = [];
  page.on('pageerror', e => pageErrors.push(String(e)));
  await page.goto(url.href, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForFunction(() => Boolean(globalThis.__bLegacyCapture), null, { timeout: 180000 });
  await page.waitForTimeout(1000);
  live = await page.evaluate((route) => {
    const api = globalThis.__bLegacyCapture;
    const rt = api.runtime();
    return {
      route: route.map(([label, east, north]) => {
        const s = api.support(east, north, 0.27);
        return {
          label, east, north,
          terrain: s.terrain, canEnter: s.canEnter, supportAtHighLimit: s.supportAt,
          blocked: {
            scenery: s.sceneryBlocked, districts: s.districtsBlocked,
            forest: s.forestBlocked, streetscape: s.streetscapeBlocked,
          },
          terrainAt: api.terrainAt(east, north),
          obstructedAtHighLimit: api.obstructedAt(east, north),
          domain: s.domain,
        };
      }),
      runtime: {
        foot: rt.foot, room: rt.room, worldDomains: rt.worldDomains,
        diagnostics: rt.diagnostics ?? null,
      },
    };
  }, ROUTE);
  if (pageErrors.length) throw new Error('viewer page errors: ' + pageErrors.slice(0, 3).join(' | '));
} finally {
  await browser.close();
}

const tavern = JSON.parse(readFileSync(TAVERN_ANCHORS, 'utf8'));
const sidecar = JSON.parse(readFileSync(SIDECAR, 'utf8'));
const craterDiag = live.runtime.diagnostics?.crater ?? null;

const entryRoute = {
  schemaVersion: 1,
  generatedBy: 'tools/asset-pipeline/export-legacy/q1/q1-entry-crossdomain-capture.mjs',
  line: 'Q1',
  task: 'Q1-02 real-entry revalidation',
  capturedAt: new Date().toISOString(),
  sourceUrl: url.href,
  entryIdentity: {
    assetId: tavern.asset.assetId,
    glbUri: tavern.asset.glbUri,
    glbSha256_16: tavern.asset.glbSha256_16,
    collisionSha256_16: tavern.asset.collisionSha256_16,
    anchorSourceBlobSha: blobSha('assets-source/world-v4/legacy/q1/tavern/tavern-anchors.json'),
    door: tavern.anchors.door,
    stairs: tavern.anchors.stairs,
    upperFloor: tavern.anchors.upperFloor,
    derivedFrom: 'real collision sidecar (world-space), not guessed',
  },
  rejectionOfTread9: {
    abFailedProbe: { east: 156.554, north: 220.927, height: 16 },
    reason: 'tread9 is not the south-wall gap; real gap centre is E159/N225/H16.9, width 2.485876, height 2.7',
  },
  samples: live.route.map(s => ({
    ...s,
    terrain: Array.isArray(s.terrain) ? s.terrain.map(round) : s.terrain,
    supportAtHighLimit: round(s.supportAtHighLimit),
  })),
  caveats: [
    'viewer supportAt(e,n,limit=500) returns the HIGHEST support at that column; inside the tavern that is the 20.5..21.4 upper slab, not the 16.9 ground floor.',
    'obstructedAt uses the same high-limit support, so `true` at interior/stair-top reflects upper-layer obstruction and does NOT prove the ground-floor entry is blocked.',
    'terrainAt reports outdoor surface only (16 / walkable) and does not by itself prove an interior walker can cross the door.',
    'AB must revalidate with the real body/sweep at feet=16.9 through the south-wall gap; this file is evidence for routing, not a host-ready acceptance.',
  ],
  honesty: 'Read-only sampled evidence. No mount, permission, save, production entry or authority changed. Not a G1/G2 pass claim.',
};
mkdirSync(resolve(OUT, 'tavern'), { recursive: true });
writeFileSync(resolve(OUT, 'tavern/q1-tavern-entry-route.json'), JSON.stringify(entryRoute, null, 2));

const crossDomain = {
  schemaVersion: 1,
  generatedBy: 'tools/asset-pipeline/export-legacy/q1/q1-entry-crossdomain-capture.mjs',
  line: 'Q1',
  task: 'Q1-03/04 old-domain first article',
  capturedAt: new Date().toISOString(),
  sourceUrl: url.href,
  firstArticle: {
    assetId: sidecar.assetId,
    domainId: 'crater',
    collisionCandidate: 'assets-source/world-v4/legacy/q1/collision/' + sidecar.assetId + '.collision.json',
    projectionKey: sidecar.projectionContract.requireKey,
    colliderCount: sidecar.colliders.length,
    sourceBlobSha: sidecar.capturedFrom.sourceBlobSha,
  },
  realRuntimeAnchors: {
    craterLip: craterDiag?.lip ?? null,
    fenceEast: craterDiag?.fenceEast ?? null,
    fenceOffset: craterDiag?.fenceOffset ?? null,
    westShaft: craterDiag?.shaft?.shaft ?? null,
    winch: craterDiag?.shaft?.winch ?? null,
    approaches: craterDiag?.shaft?.approaches ?? [],
    returnShaft: craterDiag?.returnShaft ?? null,
  },
  returnBoundary: {
    returnShaft: craterDiag?.returnShaft ?? null,
    status: craterDiag?.returnShaft ? 'present' : 'not-ready',
    note: 'Return shaft is null in the live runtime; it is NOT invented or promoted.',
  },
  worldDomains: live.runtime.worldDomains,
  roomAtCapture: live.runtime.room,
  footAtCapture: live.runtime.foot,
  honesty: 'Anchors are read from live runtime diagnostics and the already captured real sidecar. No new sidecar, mount, portal binding, permission or authority is created. AB owns final host wiring.',
};
writeFileSync(resolve(OUT, 'q1-cross-domain-first.json'), JSON.stringify(crossDomain, null, 2));

console.log('Q1_ENTRY_CROSSDOMAIN ' + JSON.stringify({
  routeSamples: entryRoute.samples.length,
  worldDomains: crossDomain.worldDomains.length,
  approaches: crossDomain.realRuntimeAnchors.approaches.length,
  returnShaft: crossDomain.returnBoundary.status,
}));
