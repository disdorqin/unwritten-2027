// Source-owner resolution only. No capture, production mount, permission or terrain mutation.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('../../../../', import.meta.url));
const output = 'assets-source/world-v4/legacy/q1/q1-final-routes.json';
const dir = 'tools/voxel-tavern/town-blockout/';
// q1 is the integrated trunk that now carries the accepted D presence changes
// (near-motion rotation, guarded full-frame suppression) on top of Q1's fixed
// package. Repin only after reviewing that the local source equals that trunk;
// c/d stay at the frozen review baselines where every evidence needle exists.
const refs = { q1: '0c2116029', c: '549bbfb82', d: '549bbfb82', directive: '31edd7d55' };
const read = path => readFileSync(new URL('../../../../' + path, import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', windowsHide: true }).trim();
const hash = text => createHash('sha256').update(text).digest('hex');
const evidence = {
  release: ['tools/start-town-mounted-release.ts', 'const mounted=await createGoalBMountedPolicy(context);'],
  policy: [dir + 'goal-b-mounted-policy.ts', 'const base=await createMountedPresenceCablePolicy(context);'],
  flightFactory: [dir + 'mounted-presence-cable-policy.ts', '(tx,fuelSeconds)=>createGoalBMountedFlightRuntime(aircraft,createGoalBInventoryFlightHost'],
  flightMountGuard: [dir + 'mounted-presence-cable-policy.ts', 'const createFlightRuntime:MountedFlightFactory|undefined=inventory&&aircraft?.certificate.ok&&aircraft.assemblySupported?'],
  boot: ['src/presence/start.ts', 'const flightFactory=undergroundInventory&&cablePolicy?.createFlightRuntime;'],
  server: ['src/presence/server.ts', 'const mountedFlight=flightOptions&&flightLedger&&flightOptions.create({'],
  flight: [dir + 'goal-b-mounted-flight-runtime.ts', 'export function createGoalBMountedFlightRuntime('],
  transaction: [dir + 'goal-b-mounted-flight-runtime.ts', 'return host.commitFlight(id,previous,'],
  flightLanding: [dir + 'goal-b-mounted-aircraft-world.ts', 'function landing(point:AircraftPoint){'],
  sky: [dir + 'mounted-presence-sky.ts', 'const candidate=mountSkyCityHost(root,skyCityApproachSite);'],
  viewerSky: [dir + 'viewer.ts', 'mountSkyCityHost(skyCityScene,skyCityApproachSite)'],
  skyLanding: [dir + 'mounted-presence-sky.ts', 'function landingFoot(point:AircraftPoint){'],
  skyDeparture: [dir + 'mounted-presence-sky.ts', 'function wingDeparture(){'],
  skyWing: [dir + 'goal-b-sky-wing-runtime.ts', 'export function createGoalBSkyWingRuntime('],
  skyWingLanding: [dir + 'mounted-presence-cable-policy.ts', "if(!f||f.kind==='water'||Math.abs(p.height-f.height)>.03)return;"],
  runway: [dir + 'town-za22-cloud-route.ts', 'export const za22CloudRunway = { start: 310.5, end: 351.5, north: 662, width: 4.4 };'],
  assembly: [dir + 'town-d-r30-cloud-terrace.ts', 'terminal:cloudTerminal,assembly:{east:324,north:657,height:347}'],
  landingLane: [dir + 'sky-city-approach.ts', 'export const skyCityLandingLane = Object.freeze({ xMin: -16.65, xMax: -11.35, zMin: 16, zMax: 52 });'],
  southRoad: [dir + 'town-a32-south-installer.ts', 'intervalComplete:true,connected:false'],
  publicCable: [dir + 'town-a31-public-summit.ts', 'if(input.cableAuthority){'],
  frontCable: [dir + 'mounted-presence-cable-policy.ts', "if(f)lines[1]={nearDock:p=>nearCableStops(p,frontStops),domain:'town'"],
  upperCable: [dir + 'mounted-presence-cable-policy.ts', "if(upper)lines[2]={nearDock:p=>nearCableStops(p,upperStops),domain:'summit'"],
  cableExit: ['src/presence/mounted-cable-policy.ts', "reject('not-at-clear-dock')"],
  practiceSurvey: [dir + 'town-d2-r30-summit-facilities.ts', 'const target = launch ? surveySummitGlidePracticeTarget(launch, heightAt) : undefined;'],
  practiceMount: [dir + 'town-d2-r30-summit-facilities.ts', 'const visual = mountSummitGlideTargetVisual(group, target);'],
};

export function buildFinalRoutes() {
  const revisions = Object.fromEntries(Object.entries(refs).map(([key, ref]) => [key, git('rev-parse', ref)]));
  const sources = {};
  for (const [id, [path, needle]] of Object.entries(evidence)) {
    const body = read(path), lines = body.split('\n');
    const hits = lines.map((line, index) => line.includes(needle) ? index + 1 : 0).filter(Boolean);
    assert.equal(hits.length, 1, 'ambiguous source: ' + id);
    const blob = createHash('sha1').update('blob ' + Buffer.byteLength(body) + '\0').update(body).digest('hex');
    const pinned = Object.fromEntries(['q1', 'c', 'd'].map(key => [key, git('rev-parse', revisions[key] + ':' + path)]));
    assert.equal(blob, pinned.q1, 'local source drift: ' + path);
    const pinnedLines = Object.fromEntries(['q1', 'c', 'd'].map(key => {
      const revisionBody = pinned[key] === blob ? body : git('show', revisions[key] + ':' + path);
      const matching = revisionBody.split('\n').map((line, index) => line.includes(needle) ? index + 1 : 0).filter(Boolean);
      assert.equal(matching.length, 1, 'pinned caller/source missing: ' + key + ' ' + id);
      return [key, matching[0]];
    }));
    sources[id] = { path, blob, sha256LF: hash(body), line: hits[0], needle, pinnedBlobs: pinned,
      pinnedLines, sameSourceAtCD: pinned.c === blob && pinned.d === blob };
  }
  const summitPath = 'assets-source/world-v4/legacy/q1/q1-public-summit-route.json';
  const undergroundPath = 'assets-source/world-v4/legacy/q1/q1-underground-geometry.json';
  const summit = JSON.parse(read(summitPath)), underground = JSON.parse(read(undergroundPath));
  assert.equal(summit.southRoad.connected, false);
  assert.equal(underground.registration.target, null);
  const reference = (path, pointer) => ({ file: path, sha256LF: hash(read(path)), pointer });
  return {
    schemaVersion: 1, candidateOnly: true, mountAllowed: false,
    scope: 'Q1 source and route adapter closure at frozen C/D review baselines. Code-wired does not imply accepted production traversal.',
    revisions, license: { kind: 'project-original', file: 'LICENSE', sha256LF: hash(read('LICENSE')) }, sources,
    builderResolutions: [
      { builder: 'createGoalBFlightRuntime', candidateCallerScope: 'isolated-test', productionResolution: 'alternate-existing-owner',
        ownerKnown: true, existingNativeCodeWired: true, v4HostAcceptance: 'pending-D',
        productionOwner: 'createGoalBMountedFlightRuntime', productionMount: 'createMountedPresenceCablePolicy.createFlightRuntime',
        sourceEvidence: ['release', 'policy', 'flightFactory', 'flightMountGuard', 'boot', 'server', 'flight', 'transaction'],
        replacementRule: 'Use the existing mounted flight factory; never install the isolated createGoalBFlightRuntime as a second flight owner.',
        nativePort: 'presence.goalBFlight.request', acceptance: 'D owns actual Host installation and accepted inventory/domain CAS.' },
      { builder: 'buildGoalBSkyCityScene', candidateCallerScope: 'isolated-test', productionResolution: 'alternate-existing-owner',
        ownerKnown: true, existingNativeCodeWired: true, v4HostAcceptance: 'pending-D',
        productionOwner: 'mountSkyCityHost', productionMount: 'createMountedPresenceSky / viewer.skyCityScene',
        sourceEvidence: ['sky', 'viewerSky', 'skyLanding', 'skyDeparture'],
        replacementRule: 'Use the existing island host and site. Do not mount goal-b-sky-city-candidate alongside the live island.',
        nativePort: 'presence.requestWorldDomainTransfer', acceptance: 'Accepted sky membership and same-host walking support are required.' },
    ],
    routes: [
      { id: 'summit.hiking', status: 'source-certified-awaiting-host', frame: summit.hikingFrame,
        entry: summit.gate, approach: summit.gateFront, acceptedSide: summit.gateRear,
        forward: reference(summitPath, '/hiking/waypoints'), return: { kind: 'reverse-same-certified-path', source: reference(summitPath, '/hiking/waypoints') },
        closedUnless: ['original gate/handoff supports accepted foot', 'D accepts summit membership and return revision'],
        caveat: 'Q1 localTransitions used affirmative callbacks; this is not a real Node passage certificate.' },
      { id: 'summit.south-road', status: 'blocked', sourceEvidence: ['southRoad'],
        geometry: reference(summitPath, '/southRoad'), entry: null, return: null,
        closedUnless: ['C/D certify both road joints against the final mounted support and body sweep'],
        reason: 'The original interval is complete but connected=false. Boundary earthwork profiles are not accepted exits.' },
      { id: 'cable.front', status: 'conditional-native-owner', frame: 'world ENH; Presence converts accepted domain-local foot', domain: 'town', line: 1,
        sourceEvidence: ['frontCable', 'cableExit'], nativePort: 'cableController.requestRideAction',
        entry: { provider: 'lines[1].board(acceptedFoot,cabin)' }, return: { provider: 'lines[1].exit(cabin)', support: 'lines[1].supported(landing)' },
        closedUnless: ['installed line certified', 'durable epoch matches', 'actual open dock and supported foot', 'server accepts current ride/domain revision'] },
      { id: 'cable.summit', status: 'conditional-native-owner', frame: 'summit-local ENH transformed by world offset (300,676,0)', domain: 'summit', line: 2,
        sourceEvidence: ['publicCable', 'upperCable', 'cableExit'],
        entry: { provider: 'upper.service.board(local(acceptedFoot),cabin)' },
        return: { provider: 'world(upper.service.exit(cabin))', support: 'rearSupport(landing)' },
        sourceProbe: reference(summitPath, '/cable'),
        authorityMountedCertification: reference('assets-source/world-v4/legacy/q1/q1-upper-cable-source.json', '/cable'),
        closedUnless: ['input.cableAuthority installed', 'rear.cableState().boardable and upper.service.physical', 'durable epoch and accepted ride revision', 'clear supported dock'],
        caveat: 'Q1 authority-free public route probe reports installed=false; it does not disprove the separately authority-mounted cable owner.' },
      { id: 'summit.practice-glide', status: 'blocked', sourceEvidence: ['practiceSurvey', 'practiceMount'],
        frame: 'summit-local ENH', entry: reference(undergroundPath, '/registration/windGround'), return: null,
        landing: null, registration: reference(undergroundPath, '/registration'),
        controlledSourceReplay: reference('assets-source/world-v4/legacy/q1/q1-practice-glide.json', '/controlled'),
        closedUnless: ['native survey returns a real supported touchdown and D accepts its flight/return owner'],
        reason: 'Neutral target remains null. Controlled source replay is a separate candidate and requires final mounted terrain/body clearance and D registration. Sky-wing return cannot substitute for this target.' },
      { id: 'goalB.flight', status: 'conditional-native-owner', frame: 'world ENH', domain: 'mountain',
        sourceEvidence: ['flightFactory', 'boot', 'server', 'flightLanding', 'skyLanding', 'runway', 'assembly', 'landingLane'], nativePort: 'presence.goalBFlight.request',
        entry: { provider: 'surveyMountedStarport(front).runway.start', east: 310.5, north: 662, height: 347 },
        assembly: { east: 324, north: 657, height: 347 },
        landing: { provider: 'createMountedPresenceSky.landingFoot', frame: 'island-local XYZ', x: [-16.65, -11.35], z: [16, 52], height: 'actual host roof support ±0.025m' },
        return: { provider: 'createGoalBMountedAircraftWorld.landing', domain: 'mountain', condition: 'original cloud terrace supported foot and unblocked body; recovery uses original runway.start' },
        closedUnless: ['inventory exists and real runway certificate is valid', 'accepted three fitted parts, ignition and positive fuel', 'fresh authenticated mountain context and domain revision', 'real roof touchdown with no recovery plus canEnterSky before sole world-transfer CAS'] },
      { id: 'goalB.sky-wing-return', status: 'conditional-native-owner', frame: 'world ENH', domain: 'sky',
        sourceEvidence: ['skyDeparture', 'skyWing', 'skyWingLanding'], nativePort: 'presence.goalBSkyWing.request',
        entry: { provider: 'createMountedPresenceSky.wingDeparture()', rule: 'last supported foot at actual south perimeter opening; no hardcoded off-island departure' },
        landing: { provider: 'mountedPresenceCablePolicy.createSkyWingRuntime.landing', domains: ['town', 'mountain', 'west', 'summit'], rule: 'non-water surface within 0.03m and final supportsStep(domain,foot,foot,0)' },
        return: { kind: 'server-derived-landed-checkpoint', provider: 'createGoalBSkyWingRuntime.transfer' },
        closedUnless: ['accepted snow-wing claim and fresh sky domain revision', 'same-host supported departure within 0.35m', 'real contained airspace and collision sweep', 'landed checkpoint recomputes supported target before sole membership CAS'] },
    ],
    remainingAcceptance: [
      { owner: 'C', task: 'Certify final south-road joint support/body sweep and the real summit practice touchdown without expanding exported assets.', routes: ['summit.south-road', 'summit.practice-glide'] },
      { owner: 'D', task: 'Consume these known native owners in the v4 Host; verify actual accepted gate/return, cable service and flight/sky-wing membership transactions in the real game.', routes: ['summit.hiking', 'cable.front', 'cable.summit', 'goalB.flight', 'goalB.sky-wing-return'] },
      { owner: 'D', task: 'Keep south-road and practice-glide entry closed until C support and the final accepted landing/return owner both certify them.', routes: ['summit.south-road', 'summit.practice-glide'] },
    ],
    remoteDifferences: [
      { source: 'server', meaning: 'D server adds space-mission exclusion and protected underground dispatch; mounted flight factory remains present. D must retain these newer authority guards when wiring v4.' },
      { source: 'cableExit', meaning: 'D mounted-cable-policy changes protected underground runtime composition; original cable exit validation remains present. Never replace D public policy with the Q1 baseline copy.' },
    ],
    validation: { sourceOnly: true, productionTraversalProven: false,
      commands: ['node tools/asset-pipeline/export-legacy/q1/q1-final-routes.mjs', 'node --test tests/world-v4/q1/q1-final-routes.test.mjs'],
      ownerChecks: ['D: tests/goal-b-mounted-aircraft-world.test.ts', 'D: tests/server/gd-mounted-flight-ws.test.ts', 'C/D: actual south-road joints and summit practice touchdown'] },
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const expected = JSON.stringify(buildFinalRoutes(), null, 2) + '\n';
  if (process.argv.includes('--write')) writeFileSync(new URL('../../../../' + output, import.meta.url), expected);
  else assert.equal(read(output), expected, 'regenerate with --write after reviewing source changes');
  console.log('Q1 final routes: 2 production-owner resolutions, 7 route contracts; no production permission granted.');
}
