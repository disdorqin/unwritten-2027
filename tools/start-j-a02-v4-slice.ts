import {D19_LANDING_SOURCE_PINS} from '../src/shared/world-v4/space/d19-landing-source.js';
import {D19_BERTH_ROUTE_PIN,D19_BERTH_MOTION_PINS} from '../src/shared/world-v4/space/d09-expedition-support.js';
import {D19_THRESHOLD_VARIANT,D19_THRESHOLD_SUPPORT} from '../src/shared/world-v4/space/d19-threshold-source.js';
import {readScopedApertureSource} from '../src/server/c-scoped-aperture-readiness.js';
import {createIsolatedNativeApertureOwner} from '../src/server/c-scoped-native-aperture-owner.js';
import {d09MobileAOPin} from '../src/shared/world-v4/space/d09-mobile-visual.js';
import {originalCloudTerrace} from '../src/shared/original-cloud-terrace-pin.js';
import {originalCloudRegistration,originalSummitRegistration} from '../src/shared/original-summit-registration-pin.js';
import originalHutFurnishings from '../src/shared/original-hut-furnishings-pin.json';
import {originalWingRackPin} from '../src/shared/original-summit-wing-frame.js';
import upperDockReceipt from '../src/client/engine/world/original-upper-dock-visual-pins.json';
import { createReadStream } from 'node:fs';
import { mkdir, stat, realpath, readFile } from 'node:fs/promises';
import {createHash} from 'node:crypto';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDP01ClosedPreparation } from '../src/server/d-p01-closed-preparation.mjs';
import { createDP02ClosedPreparation } from '../src/server/d-p02-closed-preparation.mjs';
import { createDP02ExactMeshPreparation } from '../src/server/d-p02-exact-mesh-preparation.mjs';
import { exactPinnedJson,createCP01PinnedJson,createCFullPinnedJson,createOriginalPolicyPinnedJson } from '../src/server/c-p01-pinned-json.mjs';
import { createCJoinedPinnedJson } from '../src/server/c-joined-pinned-json.mjs';
import { createLegacyBudgetPreparation } from '../src/server/d-legacy-budget-preparation.mjs';
import { loadFullDoorCatalogue } from '../src/server/c-full-door-catalogue.js';
import { startPresence } from '../src/presence/start.js';
import { v4HealthMarker } from '../src/server/v4-mounted-release-mode.js';
import { isolatedCeremonyQaStart } from '../src/server/v4-isolated-ceremony-qa.js';
import { staticCacheControl } from '../src/server/static-cache-policy.js';
import {sendStaticGlbOrIdentity} from '../src/server/glb-transfer-encoding.js';
import cosmosArtifacts from '../src/client/engine/world/cosmos-runtime-artifacts.generated.json';
import townForestCells from '../src/client/engine/world/original-town-birth-forest-cells-pin.json';
import clocktowerLanterns from '../src/shared/original-clocktower-east-lanterns-pin.json';
import townStreetscape from '../src/shared/original-town-streetscape-pin.json';
import townHousing from '../src/shared/original-town-housing-pin.json';
import townObstacles from '../src/shared/original-town-obstacles-pin.json';
import originalIcePalacePuzzle from '../src/shared/original-ice-palace-puzzle-pin.json';
import originalIcePalaceCore from '../src/shared/original-ice-palace-core-pin.json';
import originalTavernStreetBanner from '../src/shared/original-tavern-street-banner-pin.json';
const originalTownArtPaths=new Set([clocktowerLanterns.uri,...townForestCells.cells.flatMap(c=>[c.far.uri,c.near.uri])]);
import {createRearArtStatic} from '../src/server/rear-art-static.js';
import {createOriginalSkyEastStatic} from '../src/server/original-sky-east-static.js';
import {originalSkyNeighborhoodStatusUri} from '../src/shared/original-sky-annex-link-pins.js';
import {loadOriginalSkyEastSupport} from '../src/client/engine/physics/original-sky-east-support.js';
import {createOriginalSkyCorePolicy} from '../src/client/engine/physics/original-sky-core.js';
import {sendPinnedAssetRange} from '../src/server/pinned-asset-range.js';
import {createWestCraterStatic,isWestCraterUri} from '../src/server/west-crater-static.js';
import { createGoalBMountedPolicy } from './voxel-tavern/town-blockout/goal-b-mounted-policy.js';
import {originalWeiyangRingPins} from '../src/shared/original-weiyang-ring-pins.js';
import {originalWeiyangRoomsPin,parseOriginalWeiyangRooms} from '../src/shared/original-weiyang-rooms-manifest.js';
import {originalCraterStationPins} from '../src/shared/original-crater-workshop-pins.js';
import {originalSecondShaftPins} from '../src/shared/original-second-shaft-pins.js';
import {originalGalleryPins,originalRiverBankPins,originalRiverCenterPins,originalFerryPin} from '../src/shared/original-deep-river-pins.js';
import {originalWarriorCityPins} from '../src/shared/original-warrior-city-pins.js';
import {originalDepthCorridorPins} from '../src/shared/original-depth-corridor-pins.js';
import {originalPalacePins} from '../src/shared/original-palace-pins.js';
import {originalTourPackagePins,originalTourRoutePin,originalTourClockSource} from '../src/shared/world-v4/original-tour-package.js';
import {certifyOriginalTourMount} from '../src/presence/policy/original-tour-mount.js';
import {tourRailBodyBlocks} from '../src/shared/world-v4/tour-rail-body.js';
import {d07JointSpecPin,d07JointPins} from '../src/shared/world-v4/space/d07-joint-geometry.js';
import {d07ApproachPins} from '../src/shared/world-v4/space/d07-approach-support.js';
import {d09ExpeditionPin,d09ShipPins,readVerifiedD09Expedition,type D09ExpeditionVerified} from '../src/shared/world-v4/space/d09-expedition-support.js';
import {d09Pins} from '../src/shared/world-v4/space/d09-hatch-geometry.js';
import {d07ServiceRoutePin,readVerifiedD07ServiceRoute} from '../src/shared/world-v4/space/d07-service-route-support.js';
import {d07NativeLowerManifestPin,d07NativeLowerPin,readVerifiedD07Candidate} from '../src/shared/world-v4/space/d07-verified-candidate.js';
import eastCliff from '../src/shared/world-v4/original-rear-east-cliff-pins.json' with {type:'json'};
import {x01LandingKitPins} from '../src/shared/world-v4/space/x01-landing-kit-pins.js';
import originalRedLandingPins from '../src/shared/world-v4/space/original-expedition-red-landing-pins.json';
import originalGa21ExpeditionPins from '../src/shared/world-v4/space/original-ga21-expedition-pins.json';
import originalGardenPins from '../src/shared/world-v4/space/original-garden-expedition-pins.json';

/** J-A02 local entry: the ORIGINAL formal Node Presence service (same
 * version, isolated port + isolated durable guest ledger) serving the built
 * 4.0 v4-slice candidate. No public bind, no second room service, no browser
 * automation. Mirrors tools/start-d-j01-mounted-local.ts semantics. */
if (process.env.PRESENCE_PERSISTENT_GUESTS !== 'on' || process.env.PRESENCE_UNIFIED_DOMAINS !== 'on' || process.env.PRESENCE_HOST !== '127.0.0.1')
  throw Error('Explicit local unified persistent configuration required.');
const normalHealthMarker = v4HealthMarker(process.env);
// Enabled only by the separate preview service running its own durable ledger.
const isolatedPreviewGuestCookie=process.env.UW4_PREVIEW_GUEST_COOKIE==='on';
const supplied = process.env.PRESENCE_LOCAL_WEB_DIR;
if (!supplied) throw Error('PRESENCE_LOCAL_WEB_DIR must identify the built dist/client directory.');
const root = await realpath(supplied);
if (!(await stat(resolve(root, 'v4-slice.html'))).isFile()) throw Error('Build the v4-slice entry first (npx vite build).');
const suppliedAssets = process.env.PRESENCE_LOCAL_ASSET_DIR;
const assetRoot = suppliedAssets ? await realpath(suppliedAssets) : resolve(root, 'vertical-slice');
const ledger = process.env.PRESENCE_GUEST_LEDGER_DIR;
if (!ledger) throw Error('PRESENCE_GUEST_LEDGER_DIR must point at an isolated guest ledger directory.');
const ceremonyQaStart=await isolatedCeremonyQaStart(process.env);
const healthMarker=ceremonyQaStart===undefined?normalHealthMarker:normalHealthMarker+' qa-ceremony-clock='+ceremonyQaStart;
await mkdir(ledger, { recursive: true });
// Explicit isolated candidate asset intake, not a player-entry grant.
// Only this local entry exposes the D source sidecars (the exact frozen list).
const prepareEnabled = process.env.UW4_CANDIDATE_PREPARE === 'on';
const preparationOnly = process.env.UW4_PREPARATION_ONLY === 'on';
const nativeIcePuzzleCandidate=process.env.UW4_NATIVE_ICE_PUZZLE_CANDIDATE==='on';
const nativeCGroup=process.env.UW4_NATIVE_C_APERTURE_CANDIDATE??'off';
const nativeCVisitor=process.env.UW4_NATIVE_C_APERTURE_VISITOR??'';
const nativeCDrainMode=process.env.UW4_NATIVE_C_APERTURE_DRAIN??'off';
const nativeCDrain=nativeCDrainMode==='on';
if(!['off','river','city'].includes(nativeCGroup)||!['off','on'].includes(nativeCDrainMode)||nativeCGroup!=='off'&&(preparationOnly||process.env.UW4_MOUNTED_RELEASE!=='on'||!isolatedPreviewGuestCookie||process.env.PRESENCE_SECURE_GUEST_COOKIE!=='on'||!/^[a-f0-9]{32}$/.test(nativeCVisitor))||nativeCGroup==='off'&&(nativeCDrain||!!nativeCVisitor))throw Error('Native C aperture requires exact isolated mounted preview visitor');

if(nativeIcePuzzleCandidate&&(preparationOnly||process.env.UW4_MOUNTED_RELEASE!=='on'||!isolatedPreviewGuestCookie||process.env.PRESENCE_SECURE_GUEST_COOKIE!=='on'))throw Error('Native ice puzzle requires isolated mounted preview');
const nativeD07Candidate=process.env.UW4_NATIVE_D07_CANDIDATE==='on';
const nativeD07ServiceCandidate=process.env.UW4_NATIVE_D07_SERVICE_CANDIDATE==='on';
const nativeD09ExpeditionCandidate=process.env.UW4_NATIVE_D09_EXPEDITION_CANDIDATE==='on';
const nativeD09FleetCandidate=process.env.UW4_NATIVE_D09_FLEET_CANDIDATE==='on';
const nativeD19ThresholdCandidate=process.env.UW4_NATIVE_D19_THRESHOLD_CANDIDATE==='on';
const nativeD19DynamicCandidate=process.env.UW4_NATIVE_D19_DYNAMIC_CANDIDATE==='on';
if(nativeD19DynamicCandidate&&!nativeD19ThresholdCandidate)throw Error('D19 moving berth requires isolated original threshold');
if(nativeD19ThresholdCandidate&&!nativeD09FleetCandidate)throw Error('D19 threshold requires isolated D09 fleet');
if(nativeD09FleetCandidate&&!nativeD09ExpeditionCandidate)throw Error('Native D09 fleet requires isolated expedition candidate');
if(nativeD09ExpeditionCandidate&&!nativeD07ServiceCandidate)throw Error('Native D09 expedition requires isolated service candidate');
if(nativeD07ServiceCandidate&&!nativeD07Candidate)throw Error('Native D07 service requires isolated canonical candidate');
if(nativeD07Candidate&&(preparationOnly||!isolatedPreviewGuestCookie||process.env.UW4_MOUNTED_RELEASE!=='on'||process.env.PRESENCE_SECURE_GUEST_COOKIE!=='on'))throw Error('Native D07 candidate requires isolated mounted preview QA');
if (preparationOnly && !prepareEnabled) throw Error('Preparation-only requires explicit candidate intake.');
// Only the ordinary 4.0 entry opts into the tested, negotiated extension.
// Explicit off is a rollback; legacy WS/POLL never have to consume near deltas.
process.env.PRESENCE_CANDIDATE_MOTION??=preparationOnly?'off':'on';
const projectRoot = await realpath(fileURLToPath(new URL('../', import.meta.url)));
// The original two town activities are now part of the ordinary candidate.
// Closed preparation still cannot consume these original-authority assets.
const legacyFinalEnabled=!preparationOnly||process.env.UW4_CANDIDATE_LEGACY_FINAL==='on';
const officeEnabled=legacyFinalEnabled||process.env.UW4_CANDIDATE_OFFICE==='on';
const mirrorFiles=new Map<string,{bytes:Buffer;mime:string}>();
if(legacyFinalEnabled){
 if(preparationOnly)throw Error('Mirror runtime requires original authority');
 const pins=[
  ['uw.mirror-lake.mirror-lake-core.sculpture-island.01',22004,'f8c3460f56e2cfd0e090896c45e095054b41cd6f23d44eb2205348fa0dc48e37','c-mirror-lake-frame-r2',17111,'ac84bc18243522d2ee18338a4d073fd5659403ae18df6ece396ff667b20fb3ca'],
  ['uw.mirror-lake.ice-palace.forecourt.01',27232,'8791904ee328b94e4fb21d3f64626ba4b0c47a765fc656e3e0af6374dc09d08d','c-ice-palace-forecourt-r2',5531,'a207ccfd1b3b31d2bde46eb968417a571101c7bffc5608406e53d1a9c680bbb6'],
  ['uw.mirror-lake.ice-palace.ice-slide.01',9260,'640a2647dc8391c2c21d1702fe231c623ffc2197fbeda68560d4ea61c522c1de','c-ice-palace-slide-r2',4726,'b38bee5fa48d709ef28e30d303fb326c2e70c1e720cb63c0852cfa1e2e2431fc']
 ] as const;
 for(const [id,vBytes,vSha,sId,sBytes,sSha] of pins)for(const [uri,name,size,sha,mime] of [
  ['glb/'+id+'.glb',id+'.glb',vBytes,vSha,'model/gltf-binary'],
  ['runtime/'+sId+'.collision.json',sId+'.collision.json',sBytes,sSha,'application/json']
 ] as const){
  const file=await realpath(resolve(assetRoot,uri));if(!file.startsWith(assetRoot+sep))throw Error('mirror source outside asset root');
  const raw=await readFile(file),bytes=mime==='application/json'?Buffer.from(raw.toString('utf8').replace(/\r\n/g,'\n')):raw;
  if(bytes.length!==size||createHash('sha256').update(bytes).digest('hex')!==sha)throw Error('mirror source pin mismatch '+id);
  mirrorFiles.set('/models/world-v4/legacy/original-mirror-town-r2/'+name,{bytes,mime});
 }
}
if(officeEnabled&&preparationOnly)throw Error('Office runtime requires original mounted authority');
const modelsRoot = prepareEnabled||officeEnabled||!preparationOnly ? await realpath(resolve(projectRoot, 'public/models')) : undefined;
const nativeCSource=nativeCGroup==='river'||nativeCGroup==='city'?readScopedApertureSource(modelsRoot!,nativeCGroup):undefined;
const nativeCPins=nativeCSource?[...nativeCSource.packagePins,
 {uri:'/models/world-v4/underground/runtime/c-full-closed-r2.envelope.json',bytes:375079,sha256:'9a1f894376db386284c9ba7c24a411994099774fcd5151a9f32f640418bb08d8'},
 {uri:'/models/world-v4/underground/runtime/c-full-closed-r2.registry.json',bytes:2549157,sha256:'e10316ca4fea043773ab507e323c551c1fe22bfb9abcc6b78c1084837e731aa6'},
 {uri:'/models/world-v4/underground/runtime/c-full-closed-r2.visual-dependencies.json',bytes:7187,sha256:'6536e32784e7a709bcef0a043ade6064c88bdb477bf22b323831bf5b76d07a91'},
]:[];

const rearArt=!preparationOnly&&modelsRoot?createRearArtStatic(modelsRoot):undefined;
const skyEast=!preparationOnly?await createOriginalSkyEastStatic(projectRoot,true):undefined;
const skyNeighborhoodEnabled=!preparationOnly&&process.env.UW4_ORIGINAL_SKY_NEIGHBOURHOOD==='on';
const skyNeighborhood=skyNeighborhoodEnabled?await (async()=>{
 const [{createOriginalSkyAcademyStatic},{originalSkyAnnexNeighbourhoodSelection}]=await Promise.all([
  import('../src/server/original-sky-academy-static.js'),
  import('../src/client/engine/world/original-sky-academy-intake.js'),
 ]);
 return {assets:createOriginalSkyAcademyStatic(projectRoot,true),registry:originalSkyAnnexNeighbourhoodSelection().registry};
})():undefined;
const westCrater=!preparationOnly&&modelsRoot?await createWestCraterStatic(modelsRoot):undefined;
const officeFiles=new Map<string,{bytes:Buffer;mime:string}>();
if(officeEnabled&&modelsRoot){
 const prefix='/models/world-v4/legacy/original-town-office-r1/';
 for(const [name,size,sha,mime] of [
  ['envelope.json',4572,'8ae1410df10aaf702170f2c5cd85df544aab44532213995ab4075e3adbf7fbc9','application/json'],
  ['registry.json',1660,'5e264e626b281ec530077a76991d9a97440146fc3b410d7f5d6963398cc73735','application/json'],
  ['office.collision.json',9512,'c2973e0416e04171ed952de8f4ebde6fcaaaf3d01a1ddd5135c4865756fe306f','application/json'],
  ['office.glb',124900,'7ce64ff026564ec672595bf1b4f9e87114d1489ea7ecab99b8046e7f3ec7c37d','model/gltf-binary'],
 ] as const){
  const uri=prefix+name,file=await realpath(resolve(modelsRoot,uri.slice('/models/'.length)));
  if(!file.startsWith(modelsRoot+sep))throw Error('office source outside model root');
  const raw=await readFile(file),bytes=mime==='application/json'?exactPinnedJson(raw,sha,size):raw;
  if(bytes.length!==size||createHash('sha256').update(bytes).digest('hex')!==sha)throw Error('office source pin mismatch '+name);
  officeFiles.set(uri,{bytes,mime});
 }
}
const dP01 = prepareEnabled ? createDP01ClosedPreparation(projectRoot) : undefined;
const dP02 = prepareEnabled ? createDP02ClosedPreparation(projectRoot) : undefined;
const exactStationEnabled=process.env.UW4_CANDIDATE_STATION_EXACT==='on';
if(exactStationEnabled&&(!prepareEnabled||!preparationOnly))throw Error('Exact station selection requires isolated preparation-only mode');
const dP02Exact=exactStationEnabled?createDP02ExactMeshPreparation(projectRoot,ledger):undefined;
const cP01Json = prepareEnabled&&modelsRoot ? createCP01PinnedJson(modelsRoot,true) : undefined;
const originalPolicyJson = prepareEnabled ? createOriginalPolicyPinnedJson(assetRoot) : undefined;
// The ordinary root registry is immutable for this reviewed resource selection.
// Restore checkout line endings only when the exact Git source pin matches.
const legacyRegistryUri='/vertical-slice/legacy-world.registry.json';
const legacyRegistry=exactPinnedJson(await readFile(resolve(assetRoot,'legacy-world.registry.json')),'67e6a9c94f40d7297f6a93bf1f3a670ec99b444aa0ea77c54cba8e614fe4bd55',120625);
const lowerPolicyUri='/models/world-v4/legacy/original-return-r1/room-policy.json';
const lowerPolicy=!preparationOnly?exactPinnedJson(await readFile(resolve(assetRoot,'runtime/c-original-return-room-policy-r1.json')),'6b609fc68c0ebffd8e23349134c9f1094d6024d5370ccf69b2ad2a6bf8c16ce8',15245):undefined;
const originalSkySupport=!preparationOnly?exactPinnedJson(await readFile(resolve(assetRoot,'runtime/c-original-sky-core-policy-r1.json')),'b284f9bb63b03c0d9c37984ea71075b1b09bfdb2cab89d7da92ae369414ab9d5',39958):undefined;
const originalSkyUri='/models/world-v4/sky/original-core-r1/';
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
  '.bin': 'application/octet-stream', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.txt': 'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8', '.b64': 'text/plain; charset=utf-8',
};
const roomManifest=!preparationOnly&&modelsRoot?parseOriginalWeiyangRooms(exactPinnedJson(await readFile(resolve(modelsRoot,originalWeiyangRoomsPin.uri.slice('/models/'.length))),originalWeiyangRoomsPin.sha256,originalWeiyangRoomsPin.bytes)):undefined;
const nativeD07Resources=nativeD07Candidate?await readVerifiedD07Candidate(async name=>Uint8Array.from(await readFile(resolve(projectRoot,name.startsWith('/models/')?'public'+name:name))).buffer):undefined;
const nativeD07ServiceResources=nativeD07ServiceCandidate?await readVerifiedD07ServiceRoute(async name=>Uint8Array.from(await readFile(resolve(projectRoot,name.startsWith('/models/')?'public'+name:name))).buffer):undefined;
let activeFleetSource:D09ExpeditionVerified|undefined;
const nativeD09ExpeditionResources=nativeD09ExpeditionCandidate&&!nativeD09FleetCandidate?await readVerifiedD09Expedition(async name=>Uint8Array.from(await readFile(resolve(projectRoot,name.startsWith('/models/')?'public'+name:name))).buffer):undefined;
const expeditionVisualPins=nativeD09ExpeditionResources?.resources.flatMap(p=>p.uri?[{uri:p.uri,bytes:p.bytes,sha256:p.sha256}]:[])??[];
const serviceVisualPins=nativeD07ServiceResources?.resources.flatMap(p=>p.uri?[{uri:p.uri,bytes:p.bytes,sha256:p.sha256}]:[])??[];
const nativeD07VisualPins=nativeD07Resources?[d07NativeLowerPin,...Object.values(d07JointPins),
 ...nativeD07Resources.service.flatMap(a=>[...a.visual.map(v=>({uri:v.uri,bytes:v.byteLength,sha256:v.sha256})),...a.textures])]:[];
const mountPins=[...nativeCPins,...nativeD07VisualPins,...serviceVisualPins,...expeditionVisualPins,...(nativeD09ExpeditionCandidate?[d09MobileAOPin]:[]),townHousing,townObstacles,townStreetscape,originalIcePalaceCore.visual,originalIcePalaceCore.support,...(nativeIcePuzzleCandidate?[originalIcePalaceCore.dynamicSupport,originalIcePalacePuzzle.visual]:[]),originalTavernStreetBanner.visual,...Object.values(originalGardenPins).flatMap(s=>Object.values(s.pins)),cosmosArtifacts.worker,cosmosArtifacts.wasm,...upperDockReceipt.docks,originalWingRackPin,originalSummitRegistration,originalHutFurnishings,originalCloudTerrace,originalCloudRegistration,...originalWeiyangRingPins,...(roomManifest?[originalWeiyangRoomsPin,...roomManifest.assets]:[]),...originalTourPackagePins,...Object.values(originalCraterStationPins),...Object.values(originalSecondShaftPins),...Object.values(originalGalleryPins),originalRiverBankPins.near.visual,originalRiverBankPins.near.pump,originalRiverBankPins.near.support,originalRiverBankPins.far.visual,originalRiverBankPins.far.support,...Object.values(originalRiverCenterPins),originalFerryPin,...originalWarriorCityPins.visual,originalWarriorCityPins.support,...originalDepthCorridorPins,...originalPalacePins.visual,originalPalacePins.support,...x01LandingKitPins,...Object.values(originalRedLandingPins),...Object.values(originalGa21ExpeditionPins).flatMap(s=>Object.values(s.pins)),...eastCliff.pins];
const tourRoute=!preparationOnly?exactPinnedJson(await readFile(resolve(assetRoot,originalTourRoutePin.source)),originalTourRoutePin.sha256,originalTourRoutePin.bytes):undefined;
// Explicit formal-candidate opt-in. Beta/legacy deployments remain unchanged.
const tourEnabled=!preparationOnly&&process.env.UW4_ORIGINAL_TOUR==='on';
const skyCore=originalSkySupport?createOriginalSkyCorePolicy(JSON.parse(originalSkySupport.toString('utf8'))):undefined;
const skyEastSupport=skyEast&&skyCore?await loadOriginalSkyEastSupport(skyEast.supportBytes,
 p=>p.east<=70&&skyCore.blocked(p.east,-p.north,p.height-750,.27),true,
 skyNeighborhood?{registry:skyNeighborhood.registry,read:skyNeighborhood.assets.supportBytes}:undefined):undefined;
if(tourEnabled){
 if(!modelsRoot||!tourRoute)throw Error('Original rail package unavailable');
 for(const pin of originalTourPackagePins){
  const file=await realpath(resolve(modelsRoot,pin.uri.slice('/models/'.length)));
  if(!file.startsWith(modelsRoot+sep))throw Error('Original rail resource path escape');
  const raw=await readFile(file),bytes=pin.uri.endsWith('.json')?exactPinnedJson(raw,pin.sha256,pin.bytes):raw;
  if(bytes.length!==pin.bytes||createHash('sha256').update(bytes).digest('hex')!==pin.sha256)throw Error('Original rail resource pin mismatch '+pin.uri);
 }
}
const server = await startPresence((req, res) => {
  // Error/denied routes and health/HTML must never be cached as a shell
  // or as a missing asset across a candidate upgrade. Success overrides below.
  res.setHeader('cache-control','no-store');
  if (!['GET', 'HEAD'].includes(req.method ?? '')) { res.writeHead(405).end(); return; }
  let pathname: string;
  try { pathname = decodeURIComponent(new URL(req.url ?? '/', 'http://127.0.0.1').pathname); } catch { res.writeHead(400).end(); return; }
  if (pathname === '/healthz') {
    res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store',
      ...(isolatedPreviewGuestCookie?{'x-uw4-guest-cookie-mode':'isolated-preview'}:{}) });
    res.end(req.method === 'HEAD' ? undefined : healthMarker);
    return;
  }
  if(pathname.startsWith('/__uw4/native-d07-source/')){
    if(!nativeD07Candidate){res.writeHead(404).end();return;}
    const sourcePath=pathname.slice('/__uw4/native-d07-source/'.length);
    const servicePins=nativeD07ServiceResources?[d07ServiceRoutePin,...nativeD07ServiceResources.collisionPins.flatMap(p=>p.path?[{path:p.path,bytes:p.bytes,sha256:p.sha256}]:[])]:[];
    const selectedD09=activeFleetSource??nativeD09ExpeditionResources;
    const expeditionPins=selectedD09?[nativeD09FleetCandidate?d09ShipPins[selectedD09.ship]:d09ExpeditionPin,d09Pins.variant,d09Pins.registry,d09Pins.receipt,...[d09Pins.leaf,d09Pins.mount].map(p=>({path:p.sidecar,bytes:p.sidecarBytes,sha256:p.sidecarSha256})),...selectedD09.meshPins.flatMap(p=>p.path?[{path:p.path,bytes:p.bytes,sha256:p.sha256}]:[])]:[];
    const thresholdPins=nativeD19ThresholdCandidate&&selectedD09?.ship==='expedition'&&selectedD09.threshold?[D19_THRESHOLD_VARIANT,D19_THRESHOLD_SUPPORT]:[];
    const landingPins=nativeD19DynamicCandidate&&selectedD09?.ship==='expedition'&&selectedD09.berth?[D19_BERTH_ROUTE_PIN,...D19_BERTH_MOTION_PINS,...D19_LANDING_SOURCE_PINS.filter(([p])=>p.endsWith('.json')).map(([path,bytes,sha256])=>({path,bytes,sha256}))]:[];
    const pins=[...servicePins,...expeditionPins,...thresholdPins,...landingPins,d07JointSpecPin,d07NativeLowerManifestPin,...Object.values(d07ApproachPins),...Object.values(d07JointPins).map(p=>({path:p.sidecar,bytes:p.sidecarBytes,sha256:p.sidecarSha256}))];
    const pin=pins.find(p=>p.path===sourcePath);if(!pin){res.writeHead(404).end();return;}
    void readFile(resolve(projectRoot,pin.path)).then(raw=>{
      const bytes=landingPins.some(p=>p.path===pin.path)?Buffer.from(raw.toString('utf8').replaceAll('\r\n','\n')):raw;
      if(bytes.length!==pin.bytes||createHash('sha256').update(bytes).digest('hex')!==pin.sha256)throw Error('Native D07 source pin mismatch');
      res.writeHead(200,{'content-type':'application/json','cache-control':'no-store','content-length':bytes.length});
      res.end(req.method==='HEAD'?undefined:bytes);
    }).catch(()=>res.writeHead(503).end());return;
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
  if(pathname==='/vertical-slice/original-ice-puzzle-mode.json'){const bytes=JSON.stringify({enabled:nativeIcePuzzleCandidate,...(nativeCSource?{scopedNativeAperture:nativeCSource.group}:{})});res.writeHead(200,{'content-type':'application/json','cache-control':'no-store','content-length':Buffer.byteLength(bytes)}).end(req.method==='HEAD'?undefined:bytes);return;}
  if(pathname==='/vertical-slice/original-tour-mode.json'){const bytes=JSON.stringify({enabled:tourEnabled});res.writeHead(200,{'content-type':'application/json','cache-control':'no-store','content-length':Buffer.byteLength(bytes)}).end(req.method==='HEAD'?undefined:bytes);return;}
  if(pathname===legacyRegistryUri){res.writeHead(200,{'content-type':'application/json','cache-control':'no-cache','content-length':legacyRegistry.length}).end(req.method==='HEAD'?undefined:legacyRegistry);return;}
  const canonical = (pathname===lowerPolicyUri?lowerPolicy:undefined)??(pathname==='/__uw4/prepare/d-p02-station-exact'?dP02Exact?.bytes:dP02Exact?.sourceBytes.get(pathname))??(pathname==='/__uw4/prepare/legacy-town-budget'?joinedTown?.bytes:joinedTown?.sourceBytes.get(pathname))??originalPolicyJson?.get(pathname)??cFullJson?.get(pathname)??cP01Json?.get(pathname);
  if (canonical) {
    res.writeHead(200, {'content-type':'application/json', 'cache-control':'no-store', 'content-length':canonical.length});
    res.end(req.method === 'HEAD' ? undefined : canonical);
    return;
  }
  if(pathname.startsWith('/models/world-v4/legacy/q1/rear-art/')){
    try{
      const art=rearArt?.read(pathname);
      if(!art){res.writeHead(404).end();return;}
      const headers={'content-type':art.mime,'cache-control':'no-cache','etag':art.etag};
      if(req.headers['if-none-match']===art.etag){res.writeHead(304,headers).end();return;}
      res.writeHead(200,{...headers,'content-length':art.bytes.length});
      res.end(req.method==='HEAD'?undefined:art.bytes);return;
    }catch(error){console.error('Rear art source refused',String(error));res.writeHead(500).end();return;}
  }
  if(!preparationOnly&&pathname===originalSkyNeighborhoodStatusUri){
    const data=JSON.stringify({enabled:!!skyNeighborhood&&!!skyEastSupport});
    res.writeHead(200,{'content-type':'application/json','cache-control':'no-store'});
    res.end(req.method==='HEAD'?undefined:data);return;
  }
  if(skyEast?.(req,res,pathname)||skyNeighborhood?.assets(req,res,pathname))return;
  if(!preparationOnly&&pathname.startsWith(originalSkyUri)){
    if(pathname===originalSkyUri+'support.json'&&originalSkySupport){res.writeHead(200,{'content-type':'application/json','content-length':originalSkySupport.length,'cache-control':'no-cache'}).end(req.method==='HEAD'?undefined:originalSkySupport);return;}
    if(pathname!==originalSkyUri+'original-core.glb'||!modelsRoot){res.writeHead(404).end();return;}
    void readFile(resolve(modelsRoot,'world-v4/sky/original-core-r1/original-core.glb')).then(bytes=>{
      if(bytes.length!==8319756||createHash('sha256').update(bytes).digest('hex')!=='437d2ba81b8d35bdca719eeaed7abf9986b79f3167daab98e4f19f870e380d9b')throw Error('original sky V pin');
      res.writeHead(200,{'content-type':'model/gltf-binary','content-length':bytes.length,'cache-control':'no-cache'}).end(req.method==='HEAD'?undefined:bytes);
    }).catch(error=>{console.error('Original sky V refused',String(error));res.writeHead(500).end();});return;
  }
  if(westCrater&&isWestCraterUri(pathname)){
    void westCrater.read(pathname).then(asset=>{
      if(!asset){res.writeHead(404).end();return;}
      const headers={'content-type':asset.mime,'cache-control':'no-cache','etag':asset.etag};
      if(req.headers['if-none-match']===asset.etag){res.writeHead(304,headers).end();return;}
      res.writeHead(200,{...headers,'content-length':asset.bytes.length});
      res.end(req.method==='HEAD'?undefined:asset.bytes);
    }).catch(error=>{console.error('West resource refused',String(error));res.writeHead(500).end();});return;
  }
  const townOriginal=mirrorFiles.get(pathname)??officeFiles.get(pathname);
  if(townOriginal){res.writeHead(200,{'content-type':townOriginal.mime,'content-length':townOriginal.bytes.length,'cache-control':'no-store'});res.end(req.method==='HEAD'?undefined:townOriginal.bytes);return;}
  // Serve only the declared exact Cosmos assets; mine assets use the shared west pin reader above.
  // A static pin grants neither movement nor entry.
  if(tourRoute&&pathname===originalTourRoutePin.uri){res.writeHead(200,{'content-type':'application/json','content-length':tourRoute.length,'cache-control':'no-cache'}).end(req.method==='HEAD'?undefined:tourRoute);return;}
  const exactPackagePin=!preparationOnly&&(mountPins.find(asset=>asset.uri===pathname)??activeFleetSource?.resources.find(asset=>asset.uri===pathname));
  if(exactPackagePin&&modelsRoot){
    // The runtime image keeps reviewed models separate from bundled web JS.
    void realpath(resolve(modelsRoot,pathname.slice('/models/'.length))).then(async file=>{
      if(!file.startsWith(modelsRoot+sep))throw Error('outside package');
      const raw=await readFile(file);
      // Text worker may have checkout CRLF; only the exact frozen byte pin is accepted.
      const bytes=pathname===cosmosArtifacts.worker.uri||pathname.endsWith('.json')?exactPinnedJson(raw,exactPackagePin.sha256,exactPackagePin.bytes):raw;
      if(bytes.length!==exactPackagePin.bytes||createHash('sha256').update(bytes).digest('hex')!==exactPackagePin.sha256)throw Error('exact package pin mismatch');
      const headers={'content-type':media[extname(file)]!, 'cache-control':staticCacheControl(pathname)};
      if(pathname==='/models/world-v4/weiyang/original-rooms-v1/life-band.glb')sendPinnedAssetRange(req,res,bytes,exactPackagePin.sha256,headers);
      else res.writeHead(200,{...headers,'content-length':bytes.length}).end(req.method==='HEAD'?undefined:bytes);
    }).catch(()=>res.writeHead(404).end());
    return;
  }
  const isLegacyAsset = pathname.startsWith('/vertical-slice/');
  const isModel = pathname.startsWith('/models/');
  const isDP01Source = pathname.startsWith('/d-p01-source/');
  const isDP02Source = pathname.startsWith('/d-p02-source/');
  const dp02Canonical=dP02?.sourceBytes.get(pathname);
  if(dp02Canonical){res.writeHead(200,{'content-type':'application/json','content-length':dp02Canonical.length,'cache-control':'no-store'}).end(req.method==='HEAD'?undefined:dp02Canonical);return;}
  const source = dP01?.sourceFiles.get(pathname) ?? dP02?.sourceFiles.get(pathname);
  // Only reviewed mountain assets are available on the isolated ordinary entry.
  // This static allowlist is separate from animation, collision and original Node authority.
  const mountainAsset=!preparationOnly&&(/^\/models\/world-v4\/legacy\/original-upper-workshop-r1\/(?:static\.glb|repair-parts\.glb|source-collision\.json)$/.test(pathname)||/^\/models\/world-v4\/legacy\/original-front-base-dock-r1\/deck\.(?:glb|collision\.json)$/.test(pathname)||originalTownArtPaths.has(pathname)||pathname==='/models/world-v4/legacy/original-front-cable-far.glb'||pathname==='/models/world-v4/legacy/original-front-cabin-r1/cabin.glb'||pathname==='/models/world-v4/legacy/original-front-fixed-frame-r1/frame.glb'||pathname==='/models/world-v4/legacy/original-rear-gate-frame-r1/gate.glb'||pathname==='/models/world-v4/legacy/original-upper-cabins-r1/cabin-0.glb'||pathname==='/models/world-v4/legacy/original-upper-cabins-r1/cabin-1.glb'||/^\/models\/world-v4\/legacy\/(?:original-front-ridge-(?:r1|connector-r2)|original-railway-hall-r1|original-rear-(?:ground-r1|entry-northwall-r1|northwall-r2))\/[a-z0-9.-]+\.(?:json|bin|glb|png)$/.test(pathname));
  if ((isModel && (!modelsRoot||!prepareEnabled&&!mountainAsset)) || ((isDP01Source || isDP02Source) && !source)) { res.writeHead(404).end(); return; }
  const routeRoot = isDP01Source || isDP02Source ? projectRoot : isModel ? modelsRoot! : isLegacyAsset ? assetRoot : root;
  const routePath = isModel ? pathname.slice('/models/'.length) : isLegacyAsset ? pathname.slice('/vertical-slice/'.length) : pathname === '/' ? 'v4-slice.html' : pathname.slice(1);
  const path = source ?? resolve(routeRoot, routePath);
  if (!path.startsWith(routeRoot + sep)) { res.writeHead(404).end(); return; }
  void realpath(path).then(async file => {
    if (!file.startsWith(routeRoot + sep)) throw Error('outside static root');
    const info = await stat(file);
    if (!info.isFile()) throw Error('not a file');
    // Shared cache policy: HTML never pins an old shell; only content-hashed
    // build output is immutable. V/S mutable paths revalidate.
    await sendStaticGlbOrIdentity(req,res,pathname,info.size,media[extname(file)]??'application/octet-stream',staticCacheControl(pathname),()=>createReadStream(file));
  }).catch(() => { if (!res.headersSent) res.writeHead(404).end(); else res.destroy(); });
}, ceremonyQaStart, {
  secureGuestCookie: process.env.PRESENCE_SECURE_GUEST_COOKIE === 'on',
  isolatedPreviewGuestCookie,
  // The original front line ships dormant; the operator release wakes it to
  // one-station so the real repair quest can run. Explicit `off` is a rollback.
  wakeFrontOnStart: process.env.PRESENCE_WAKE_FRONT_ON_START !== 'off',
  // No grants or mounted policy in the explicit closed-resource diagnostic.
  // Normal local candidate always reuses the original mounted policy.
  nativeIcePuzzleCandidate,
  ...(nativeCSource?{mountedScopedNativeAperture:{modelsRoot:modelsRoot!,source:nativeCSource,owner:createIsolatedNativeApertureOwner(nativeCSource),generation:1,drain:nativeCDrain,originalVisitorAllowed:id=>id===nativeCVisitor}}:{}),
  ...(preparationOnly ? {} : {createCablePolicy: async (context: Parameters<typeof createGoalBMountedPolicy>[0]) => {
    const mounted = await createGoalBMountedPolicy({...context,candidateRearConnector:true,candidateOriginalTour:tourEnabled,skyEastLink:skyEastSupport?.canStep,useEarnedOrbitalGate:true,nativeD07Candidate,nativeD07ServiceCandidate,nativeD09ExpeditionCandidate,nativeD09FleetCandidate,nativeD19ThresholdCandidate,nativeD19DynamicCandidate,nativeD09FleetSource:source=>{activeFleetSource=source;}});
    if(process.env.UW4_MOUNTED_RELEASE==='on'&&(!mounted.certification.front||!mounted.certification.rear||!mounted.certification.seam)){
      mounted.dispose?.();throw Error('Mounted 4.0 requires certified cable services and common seam');
    }
    console.log('Mounted cable geometry certification:', JSON.stringify(mounted.certification));
    if(tourEnabled){
      try{
        const motion:import('../src/presence/mounted-cable-policy.js').MountedGuestMotion|undefined=mounted.mountedGuestMotion;if(!motion||!tourRoute)throw Error('Original tour native motion unavailable');
        const clockSource=originalTourClockSource(tourRoute);
        const originalTourRail=certifyOriginalTourMount(clockSource,(east,north,height)=>{
          const p={east,north,height,yaw:0};return motion.supportsStep('town',p,p,0);
        });
        console.log('Mounted original rail: all eleven stops and exits certified');
        let sampled=-1,vehicles=clockSource.clockAt(Date.now()).vehicles;
        const clear=(from:{east:number;north:number;height:number},to:typeof from)=>{
          const tick=Math.floor(Date.now()/50)*50;
          if(tick!==sampled){vehicles=clockSource.clockAt(tick).vehicles;sampled=tick;}
          const distance=Math.hypot(to.east-from.east,to.north-from.north,to.height-from.height);
          if(!Number.isFinite(distance)||distance>12)return false;
          const n=Math.max(1,Math.ceil(distance/.2));
          for(let k=0;k<=n;k++){const t=k/n;if(tourRailBodyBlocks(vehicles,from.east+(to.east-from.east)*t,from.north+(to.north-from.north)*t,from.height+(to.height-from.height)*t,1.8,.27))return false;}
          return true;
        };
        const mountedGuestMotion={...motion,
          supportsStep:(domain:string,from:Parameters<typeof motion.supportsStep>[1],to:Parameters<typeof motion.supportsStep>[2],elapsed?:number)=>
            motion.supportsStep(domain,from,to,elapsed)&&(domain!=='town'||clear(from,to)),
          ...(motion.supportsAirStep?{supportsAirStep:(domain:string,from:Parameters<NonNullable<typeof motion.supportsAirStep>>[1],to:Parameters<NonNullable<typeof motion.supportsAirStep>>[2],ground:Parameters<NonNullable<typeof motion.supportsAirStep>>[3])=>
            motion.supportsAirStep!(domain,from,to,ground)&&(domain!=='town'||clear(from,to))}:{})};
        return {...mounted,originalTourRail,mountedGuestMotion};
      }catch(e){mounted.dispose?.();throw e;}
    }
    return mounted;
  }}),
});
console.log(`J-A02 isolated formal presence: http://127.0.0.1:${(server.address() as import('node:net').AddressInfo).port}/`);
