// Build only the real D candidate entry and reuse the frozen AB dependency.
// No map copies, no npm install, no production server or browser profile.
import { build } from 'vite';
import { createHash } from 'node:crypto';
import { resolve, join, basename } from 'node:path';
import { mkdir, readFile, writeFile, copyFile, stat } from 'node:fs/promises';
import { verifyV4Package } from '../../tools/verify-v4-package.mjs';
import { spawn,execFileSync } from 'node:child_process';
import { once } from 'node:events';
const pollDeadlineRecovery=process.argv.includes('--poll-deadline-recovery');
const daotSet=process.argv.includes('--daot-visual');
const daotCeremony=process.argv.includes('--daot-ceremony');
if(daotCeremony&&!daotSet)throw Error('--daot-ceremony requires the isolated formal visual case');
const daotWindowAmber=process.argv.includes('--daot-window-amber-proof');
if(daotWindowAmber&&(!process.argv.includes('--daot-visual')||!process.argv.includes('--daot-window-ablation')))
  throw new Error('--daot-window-amber-proof requires --daot-visual and --daot-window-ablation');
const daotWindowShader=process.argv.includes('--daot-window-shader-ablation');
if(daotWindowShader&&(!daotSet||!process.argv.includes('--daot-window-ablation')))
  throw Error('--daot-window-shader-ablation requires --daot-visual and --daot-window-ablation');
const scratch = process.env.DEVSPACE_MANAGED_TEMP;
if (!scratch) throw Error('Set DEVSPACE_MANAGED_TEMP to a fresh per-run scratch directory; see the remote C/D handoff');
const pc = resolve('node_modules/playcanvas');
const version = JSON.parse(await readFile(join(pc, 'package.json'), 'utf8')).version;
if (version !== '2.24.3') throw Error('Unexpected PlayCanvas dependency');
const outDir = join(scratch, 'client');
const ledger = join(scratch, 'guest-ledger');
await mkdir(ledger, { recursive: true });
const packageOnly=process.argv.includes('--package-only');
const p0SplitVisual=process.argv.includes('--p0-split-visual');
const p0Lighthouse=process.argv.includes('--p0-lighthouse');
const p0Reconnect=process.argv.includes('--p0-reconnect');
if(p0SplitVisual)execFileSync(process.execPath,['tools/asset-pipeline/export-legacy/town-glb-subtree-probe.mjs','--write-split'],
  {env:{...process.env,DEVSPACE_MANAGED_TEMP:scratch},stdio:'inherit'});
const packageVerify=packageOnly||process.argv.includes('--verify-package');
const ceremonyCrossZero=process.argv.includes('--ceremony-cross-zero');
const formalTouchJourney=process.argv.includes('--formal-touch-journey');
const x01Scene=process.argv.includes('--x01-scene');
const candidateSha=packageVerify?execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim():undefined;
if(packageVerify&&execFileSync('git',['status','--porcelain','--untracked-files=no'],{encoding:'utf8'}).trim())throw Error('Package verification requires a clean tracked candidate');
const frontRepairArt=process.argv.includes('--front-repair-art-witness');
const frontRepairArtCookie=frontRepairArt?execFileSync(process.execPath,['--import','tsx','tests/browser/d-front-repair-art-seed.ts',ledger],{encoding:'utf8'}).trim():undefined;
const rearCliff=process.argv.includes('--rear-east-cliff');
const upperRoundTrip=process.argv.includes('--upper-ropeway-roundtrip');
const summitWingArt=process.argv.includes('--summit-wing-art');
const upperAscent=process.argv.includes('--upper-ropeway-ascent');
const upperRide=upperAscent||upperRoundTrip||process.argv.includes('--upper-ropeway-play');
const summitDockArt=upperRide||summitWingArt||process.argv.includes('--summit-dock-art');
let upperRideWake;
if(upperRide){
 const bytes=await readFile(resolve(scratch,'..','run-87c38e1f2a264c73b2004612e152d03b','guest-ledger','cable-lines-v1.json'));
 if(createHash('sha256').update(bytes).digest('hex')!=='45a8763641fea4e6af3532dcbea5a94fedaffa0ecab8d42846ea1bd5ed1da982')
  throw Error('preserved authentic upper repair not available');
 upperRideWake=Math.min(...Object.values(JSON.parse(bytes).lines).map(line=>line.wokeAt).filter(Number.isSafeInteger));
 await writeFile(join(ledger,'cable-lines-v1.json'),bytes,{flag:'wx'});
}
const cloudRidgeSky=process.argv.includes('--cloud-ridge-sky');
const starportGroundWitness=process.argv.includes('--starport-ground-witness');
const cloudPassportArt=cloudRidgeSky||starportGroundWitness||process.argv.includes('--cloud-passport-art');
const summitWingJourney=cloudPassportArt||process.argv.includes('--summit-wing-journey');
const rearRestored=summitWingJourney||rearCliff||summitDockArt||process.argv.includes('--rear-seam-restored');
const rearCookie=rearRestored?execFileSync(process.execPath,['--import','tsx',rearCliff?'tests/browser/d-rear-east-cliff-seed.ts':'tests/browser/d-rear-seam-restored-seed.ts',ledger,...(upperAscent?['--summit-cloud-ascent']:summitDockArt?['--summit-dock-art']:[])],{encoding:'utf8'}).trim():undefined;
const skyEast=process.argv.includes('--sky-east-link'),skyAnnex=process.argv.includes('--sky-annex-link');
const skyNeighborhood=process.argv.includes('--sky-neighborhood');
if(skyNeighborhood)process.env.UW4_ORIGINAL_SKY_NEIGHBOURHOOD='on';
const skyRestored=skyEast||skyAnnex||skyNeighborhood||process.argv.includes('--sky-restored');
const daotMobile=daotSet&&process.argv.includes('--daot-mobile');
const daotMine=daotSet&&process.argv.includes('--daot-mine');
const daotMineDefault=process.argv.includes('--daot-mine-default');
if(daotMineDefault&&!daotMine)throw Error('--daot-mine-default requires the official isolated Daot mine proof');
if(daotMine)process.env.UW4_DAOT_MINE_ROCK_PROOF='1';
if(daotMineDefault)process.env.UW4_DAOT_MINE_DEFAULT='1';
const craterFixedDay=process.argv.includes('--crater-fixed-day');
const craterWallOwner=process.argv.includes('--crater-wall-owner');
const craterClouds=process.argv.includes('--crater-original-clouds');
const craterMaterial=craterClouds||craterFixedDay||craterWallOwner||process.argv.includes('--crater-surface-material');
const shaftRide=process.argv.includes('--second-shaft-ride');
const minePumpSurface=process.argv.includes('--mine-tools-pump-surface');
const minePumpReturn=minePumpSurface||process.argv.includes('--mine-tools-pump-return');
const minePumpRepair=minePumpReturn||process.argv.includes('--mine-tools-pump');
const mineToolTravel=minePumpRepair||process.argv.includes('--mine-tools-second-shaft');
const mineZombieFollow=process.argv.includes('--mine-zombie-follow');
const mineWaterlineTrio=mineZombieFollow||process.argv.includes('--mine-waterline-trio');
const mineWaterlineCombat=mineWaterlineTrio||process.argv.includes('--mine-waterline-combat');
const mineStardust=mineWaterlineCombat||process.argv.includes('--mine-old-pickaxe-stardust');
const mineBendScout=process.argv.includes('--mine-bend-scout');
const mineSnowNatural=process.argv.includes('--mine-snow-natural');
const firstMinePickaxe=mineSnowNatural||mineBendScout||mineStardust||mineToolTravel||process.argv.includes('--first-mine-pickaxe');
const ferryPoll=process.argv.includes('--river-ferry-poll');
const riverFerry=ferryPoll||process.argv.includes('--river-ferry'),riverPump=process.argv.includes('--river-pump');
const shaftRestored=process.argv.includes('--second-shaft-restored')||shaftRide||craterMaterial||daotMine||riverFerry||riverPump||firstMinePickaxe;
const workshopRestored=process.argv.includes('--workshop-restored');
const workshopCookie=workshopRestored?execFileSync(process.execPath,['--import','tsx','tests/browser/d-workshop-restored-seed.ts',ledger],{encoding:'utf8'}).trim():undefined;
const shaftCookie=shaftRestored?execFileSync(process.execPath,['--import','tsx','tests/browser/d-second-shaft-restored-seed.ts',ledger,...(craterMaterial?['--crater-surface-material']:shaftRide?['--upper']:riverFerry?['--near-pier']:riverPump?['--pump-bench']:mineBendScout?['--mine-bend-scout']:firstMinePickaxe?['--first-mine-pickaxe']:[])],{encoding:'utf8'}).trim():undefined;
const railReturn=process.argv.includes('--rail-return-only');
if(railReturn&&!process.argv.includes('--original-tour'))throw Error('Rail return needs the original tour authority');
const railReturnCookie=railReturn?execFileSync(process.execPath,['--import','tsx','tests/browser/d-beta-restored-seed.ts',ledger,'--rail-return-stop'],{encoding:'utf8'}).trim():undefined;
const betaRestore=process.argv.includes('--beta-restored');
const cableRepairResume=process.argv.includes('--town-cable-repair-resume');
if(cableRepairResume&&(!['--mountain-approach','--mountain-staged','--mountain-cable'].every(a=>process.argv.includes(a))||betaRestore||process.argv.includes('--town-dock-restore')||process.argv.includes('--town-overhang-204')))
  throw Error('Cable repair resume requires a single validated station checkpoint');
const cableRepairCookie=cableRepairResume?execFileSync(process.execPath,['--import','tsx','tests/browser/d-beta-restored-seed.ts',ledger,'--cabinet-repair-resume'],{encoding:'utf8'}).trim():undefined;
const townOverhang=process.argv.includes('--town-overhang-204'),dockRestore=process.argv.includes('--town-dock-restore');
if((townOverhang||dockRestore)&&(!process.argv.includes('--mountain-approach')||!process.argv.includes('--mountain-staged')||betaRestore||townOverhang&&dockRestore))
  throw Error('isolated mountain diagnostics require one saved point and --mountain-approach --mountain-staged');
const mountainCookie=townOverhang||dockRestore?execFileSync(process.execPath,['--import','tsx','tests/browser/d-beta-restored-seed.ts',ledger,dockRestore?'--town-dock-restore':'--town-overhang-204'],{encoding:'utf8'}).trim():undefined;
const betaCookie=betaRestore?execFileSync(process.execPath,['--import','tsx','tests/browser/d-beta-restored-seed.ts',ledger],{encoding:'utf8'}).trim():undefined;
const floorDown=process.argv.includes('--west-crater-floor-down');
const floorRoute=(floorDown||process.argv.includes('--west-crater-floor'))?execFileSync(process.execPath,['--import','tsx','--input-type=module','-e',"import {buildBR30NativeRoute} from './tools/verify-b-r30-native-route.ts';const {points,floor}=buildBR30NativeRoute();console.log(JSON.stringify({points,floor}));"],{encoding:'utf8'}).trim():undefined;
const skyCookie=skyRestored?execFileSync(process.execPath,['--import','tsx','tests/browser/d-sky-restored-seed.ts',ledger,...(skyNeighborhood?['--annex-neighborhood']:skyAnnex?['--annex-link']:skyEast?['--east-link']:[])],{encoding:'utf8'}).trim():undefined;
await build({configFile: false, publicDir: false,
  resolve: {alias: {playcanvas: join(pc, 'build/playcanvas/src/index.js')}},
  build: {target: 'es2022', outDir, rollupOptions: {input: x01Scene
    ? [resolve('v4-slice.html'),resolve('tests/browser/x01-mission-scene-harness.html')]
    : resolve('v4-slice.html')}},
  worker: {format: 'es'}});
console.log('D_A01_REAL_CANDIDATE_BUILD_OK');
if (process.argv.includes('--build-only')) process.exit(0);
const mountedPrepare=process.argv.includes('--mounted-prepare-both');
const both=mountedPrepare||process.argv.includes('--prepare-both');
const exactStation=process.argv.includes('--prepare-station-exact');
const station=exactStation||process.argv.includes('--prepare-station');
const textures=process.argv.includes('--prepare-textures');
const meshopt=process.argv.includes('--prepare-meshopt');
const hlod=textures||meshopt||process.argv.includes('--prepare-hlod');
const fullHlod=process.argv.includes('--prepare-full-hlod-scale')?'scale':process.argv.includes('--prepare-full-hlod-legacy')?'legacy':undefined;
const full=!!fullHlod||process.argv.includes('--prepare-full-underground');
const coreVisual=process.argv.includes('--prepare-sky-core-visual');
const joinedHost=process.argv.includes('--prepare-joined-host');
const mirrorRuntime=process.argv.includes('--mirror-runtime');
const officeRuntime=process.argv.includes('--office-runtime');
const prepare=joinedHost||coreVisual||both||station||hlod||full||process.argv.includes('--prepare');
const fallingSnow=process.argv.includes('--falling-snow');
const lightReview=fallingSnow||process.argv.includes('--lighting-review')||process.argv.includes('--lighting-day');
const waterReview=process.argv.includes('--water-bridge-review')||process.argv.includes('--water-bridge-day');
const reviewPhase=summitWingJourney||craterFixedDay||rearCliff||process.argv.includes('--lighting-day')||process.argv.includes('--water-bridge-day')?.20:.77;
const witnessDawn=Date.now()+75000;
const upperDawn=upperRide?witnessDawn-(Math.ceil((witnessDawn-upperRideWake)/600000)+1)*600000:undefined;
const reviewSchedule=upperRide||lightReview||waterReview||riverFerry||riverPump||rearCliff||craterFixedDay||summitWingJourney?JSON.stringify({dawnEpoch:upperDawn??(Date.now()-Math.round((riverFerry?1.10:riverPump?.10:reviewPhase)*600000)),beaconOffsetsAfterDusk:Array.from({length:12},(_,i)=>50000+i*11000),cueFreshnessMs:60000}):undefined;
const env = {...process.env,...(reviewSchedule?{TOWN_NIGHT_SCHEDULE:reviewSchedule}:{}), UW4_ORIGINAL_TOUR:process.argv.includes('--original-tour')?'on':'off', UW4_CANDIDATE_OFFICE:officeRuntime?'on':'off', UW4_CANDIDATE_LEGACY_FINAL:mirrorRuntime?'on':'off', PRESENCE_CANDIDATE_MOTION:process.env.PRESENCE_CANDIDATE_MOTION??(prepare&&!mountedPrepare?'off':'on'), UW4_CANDIDATE_PREPARE:prepare?'on':'off', UW4_CANDIDATE_STATION_EXACT:exactStation?'on':'off', UW4_CANDIDATE_FULL:full?'on':'off', UW4_CANDIDATE_JOINED:joinedHost?'on':'off', UW4_PREPARATION_ONLY:prepare&&!mountedPrepare?'on':'off', UW4_EXPECT_MOUNTED_AUTHORITY:mountedPrepare?'1':'0', ...(mountedPrepare||process.argv.includes('--mounted-smoke')?{PRESENCE_BOOT_TRACE:'1'}:{}), PRESENCE_HOST:'127.0.0.1', PRESENCE_PORT:'0',
  PRESENCE_UNIFIED_DOMAINS:'on', PRESENCE_PERSISTENT_GUESTS:'on',
  PRESENCE_LOCAL_WEB_DIR:outDir, PRESENCE_LOCAL_ASSET_DIR:resolve('assets-source/world-v4/legacy'),
  PRESENCE_GUEST_LEDGER_DIR:ledger, TOWN_NIGHT_BEACON_RECEIPT:join(ledger,'beacon.json'),
  TOWN_WEATHER_WARNING_RECEIPT:join(ledger,'weather.json'), JA02_TAG:candidateSha??'d-a01'};
const server = spawn(process.execPath, ['--import','tsx',...(ceremonyCrossZero?['--import','./tests/browser/isolated-ceremony-server-clock.mjs']:[]),'tools/start-j-a02-v4-slice.ts'], {env,stdio:['ignore','pipe','pipe',...(ceremonyCrossZero?['ipc']:[])]});
let logs = '', origin;
server.stdout.on('data', data => {const s=String(data); logs+=s; process.stdout.write(s);
  const m=logs.match(/J-A02 isolated formal presence: (http:\/\/127\.0\.0\.1:\d+)\//); if(m) origin=m[1]});
server.stderr.on('data',d=>process.stderr.write(d));
try {
  for(let i=0;i<900&&!origin;i++){if(server.exitCode!==null)throw Error('candidate server exited');await new Promise(r=>setTimeout(r,100));}
  if(!origin)throw Error('candidate server did not listen');
  if(packageVerify){
    const receipt=await verifyV4Package(origin,outDir,candidateSha,p=>execFileSync('git',['show',candidateSha+':'+p],{maxBuffer:32*1024*1024}),env.UW4_MOUNTED_RELEASE==='on');
    await mkdir(join(scratch,'evidence'),{recursive:true});
    await writeFile(join(scratch,'evidence','exact-v4-package.json'),JSON.stringify(receipt,null,2));
    console.log(JSON.stringify(receipt));
  }
  if(!packageOnly){
  if(ceremonyCrossZero){
    const reply=once(server,'message',{signal:AbortSignal.timeout(5000)});
    server.send('arm-ceremony-after-resource-check');
    const [armed]=await reply;
    if(armed!=='ceremony-clock-armed')throw Error('Isolated ceremony clock could not arm before opening either game client');
  }
  const test = spawn(process.execPath,['node_modules/@playwright/test/cli.js','test',...(pollDeadlineRecovery?['tests/browser/d-poll-deadline-recovery.spec.ts']:frontRepairArt?['tests/browser/d-front-repair-art.spec.ts']:formalTouchJourney?['tests/browser/v4-mobile-layout.spec.ts']:ceremonyCrossZero?['tests/browser/d-ceremony-cross-zero-dual.spec.ts']:process.argv.includes('--daot-visual')?['tests/browser/daot-visual-parity.spec.ts',...(daotMobile?['tests/browser/v4-mobile-layout.spec.ts']:[]),...(daotMine?['tests/browser/d-second-shaft-restored.spec.ts']:[]),...(process.argv.includes('--daot-natural')?['tests/browser/ja02-v4-formal-dual-client.spec.ts']:[])]:process.argv.includes('--friend-sky-resources')?['tests/browser/d-friend-sky-resources.spec.ts']:process.argv.includes('--p0-integration')?['tests/browser/c-p0-tavern-npc.spec.ts','tests/browser/d-west-crater-walk.spec.ts','tests/browser/ja02-v4-formal-dual-client.spec.ts']:p0SplitVisual?['tests/browser/a-p0-townwalk-split-parity.spec.ts']:p0Lighthouse?['tests/browser/a-p0-lighthouse-shard.spec.ts']:p0Reconnect?['tests/browser/a-p0-streaming-reconnect.spec.ts']:process.argv.includes('--p0-cold-bandwidth')?['tests/browser/f7-p0-cold-public-bandwidth.spec.ts']:waterReview?['tests/browser/v-water-bridge-review.spec.ts']:fallingSnow?['tests/browser/d-original-falling-snow.spec.ts']:lightReview?['tests/browser/f7-town-lighting-review.spec.ts']:rearRestored?[upperRide?'tests/browser/d-upper-cable-ordinary.spec.ts':summitDockArt?'tests/browser/d-summit-dock-art.spec.ts':rearCliff?'tests/browser/d-rear-east-cliff.spec.ts':'tests/browser/d-rear-seam-restored.spec.ts']:workshopRestored?['tests/browser/d-workshop-restored.spec.ts']:craterMaterial?['tests/browser/d-crater-surface-material.spec.ts']:shaftRide?['tests/browser/d-second-shaft-ride.spec.ts']:riverFerry?['tests/browser/d-river-ferry-ordinary.spec.ts']:riverPump?['tests/browser/d-river-pump-ordinary.spec.ts']:firstMinePickaxe?['tests/browser/d-mine-camp-pickaxe.spec.ts']:shaftRestored?['tests/browser/d-second-shaft-restored.spec.ts']:process.argv.includes('--hud-strict')?['tests/browser/f7-hud-desktop-input.spec.ts']:process.argv.includes('--hud-review')?['tests/browser/v4-mobile-layout.spec.ts','tests/browser/v4-keyboard-release.spec.ts','tests/browser/d-a02-mounted-host-smoke.spec.ts']:(betaRestore||process.argv.includes('--beta-recovery'))?['tests/browser/d-beta-startup-recovery.spec.ts']:(railReturn||process.argv.includes('--original-tour-play')||process.argv.includes('--rail-approach-only'))?['tests/browser/d-original-tour-play.spec.ts']:process.argv.includes('--mountain-approach')?['tests/browser/d-mountain-approach.spec.ts']:skyRestored?['tests/browser/d-sky-restored.spec.ts']:(process.argv.includes('--west-crater-walk')||process.argv.includes('--west-crater-rim')||process.argv.includes('--west-crater-floor')||floorDown)?['tests/browser/d-west-crater-walk.spec.ts']:process.argv.includes('--covered-prewarm')?['tests/browser/d-covered-prewarm-host.spec.ts']:mirrorRuntime?['tests/browser/d-mirror-runtime.spec.ts']:officeRuntime?['tests/browser/d-office-runtime.spec.ts']:joinedHost?['tests/browser/d-joined-underground-host.spec.ts']:coreVisual?['tests/browser/d-p01-original-core-visual.spec.ts']:both?['tests/browser/d-p01-closed-host.spec.ts','tests/browser/c-p01-single-host-intake.spec.ts']:station?['tests/browser/d-p02-closed-host.spec.ts']:fullHlod?['tests/browser/c-full-hlod-single-host.spec.ts']:full?['tests/browser/c-full-closed-single-host.spec.ts']:textures?['tests/browser/c-p01-texture-single-host.spec.ts']:meshopt?['tests/browser/c-p01-meshopt-single-host.spec.ts']:hlod?['tests/browser/c-p01-hlod-single-host.spec.ts']:prepare?['tests/browser/d-p01-closed-host.spec.ts']:process.argv.includes('--device-recovery')?['tests/browser/d-device-recovery.spec.ts']:(process.argv.includes('--zodiac-ox-play')||process.argv.includes('--zodiac-ox-recover'))?['tests/browser/d-zodiac-ox-play.spec.ts']:process.argv.includes('--zodiac-source-survey')?['tests/browser/d-zodiac-source-survey.spec.ts']:process.argv.includes('--x01-scene')?['tests/browser/x01-mission-scene.spec.ts']:process.argv.includes('--mounted-smoke')?['tests/browser/d-a02-mounted-host-smoke.spec.ts']:['tests/browser/ja02-v4-formal-dual-client.spec.ts']),...(formalTouchJourney?['--grep','ordinary touch entrance']:daotMobile?['--grep','Daot formal host baseline|ordinary touch entrance releases|original second shaft lower dock|J-A02 two real visitors']:[]),'--output',join(scratch,'playwright-output')],
    {env:{...env,JA02_BASE_URL:origin,UW4_UPPER_ROPEWAY_ROUNDTRIP:upperRoundTrip?'1':'0',UW4_UPPER_ROPEWAY_ASCENT:upperAscent?'1':'0',UW4_SUMMIT_WING_ART:summitWingArt?'1':'0',UW4_SUMMIT_WING_JOURNEY:summitWingJourney?'1':'0',UW4_CLOUD_PASSPORT_ART:cloudPassportArt?'1':'0',UW4_CLOUD_RIDGE_SKY:cloudRidgeSky?'1':'0',UW4_STARPORT_GROUND_WITNESS:starportGroundWitness?'1':'0',UW4_CRATER_WALL_OWNER:craterWallOwner?'1':'0',UW4_CRATER_ORIGINAL_CLOUDS:craterClouds?'1':'0',UW4_EXPECT_CRATER_SKY:process.argv.includes('--crater-expected-sky')?'1':'0',...(frontRepairArtCookie?{UW4_FRONT_REPAIR_ART_COOKIE:frontRepairArtCookie}:{}),DAOT_FORMAL_TOUCH_JOURNEY:formalTouchJourney?'1':'0',UW4_FIRST_MINE_PICKAXE_TRAVEL:mineToolTravel?'1':'0',UW4_FIRST_MINE_PUMP_REPAIR:minePumpRepair?'1':'0',UW4_FIRST_MINE_PUMP_RETURN:minePumpReturn?'1':'0',UW4_FIRST_MINE_PUMP_SURFACE:minePumpSurface?'1':'0',UW4_FIRST_MINE_STARDUST:mineStardust?'1':'0',UW4_FIRST_MINE_WATERLINE_COMBAT:mineWaterlineCombat?'1':'0',UW4_FIRST_MINE_WATERLINE_TRIO:mineWaterlineTrio?'1':'0',UW4_FIRST_MINE_ZOMBIE_FOLLOW:mineZombieFollow?'1':'0',UW4_MINE_BEND_SCOUT:mineBendScout?'1':'0',UW4_MINE_SNOW_NATURAL:mineSnowNatural?'1':'0',DAOT_CEREMONY_RENDER:daotCeremony?'1':'0',DAOT_CLOCKTOWER_SIDES:process.argv.includes('--daot-clocktower-sides')?'1':'0',DAOT_WINDOW_AMBER_PROOF:daotWindowAmber?'1':'0',DAOT_WINDOW_SHADER_ABLATION:daotWindowShader?'1':'0',...(process.argv.includes('--daot-birth-forest')?{DAOT_BIRTH_FOREST:'1'}:{}),...(process.argv.includes('--daot-far-towers')?{DAOT_FAR_TOWERS:'1'}:{}),...(process.argv.includes('--daot-window-ablation')?{DAOT_WINDOW_ABLATION:'1'}:{}),...(process.argv.includes('--daot-natural')?{DAOT_TAVERN_ROUTE_PROOF:'1'}:{}),JA02_EVIDENCE_DIR:process.env.A_P0_EVIDENCE_DIR??join(scratch,'evidence'),A_P0_EVIDENCE_DIR:process.env.A_P0_EVIDENCE_DIR??join(scratch,'evidence'),A_P0_SPLIT_DIR:p0SplitVisual?join(scratch,'town-street-split-probe'):undefined,A_P0_NORMAL:process.argv.includes('--p0-normal')?'1':'0',A_P0_BOUNDARY:process.argv.includes('--p0-boundary')?'1':'0',A_P0_HOLD_TAVERN:process.argv.includes('--p0-hold-tavern')?'1':'0',UW4_RAIL_APPROACH_ONLY:process.argv.includes('--rail-approach-only')?'1':'0',...(railReturnCookie?{UW4_RAIL_RETURN_COOKIE:railReturnCookie}:{}),UW4_ZODIAC_RECOVER:process.argv.includes('--zodiac-ox-recover')?'1':'0',UW4_LIGHTING_BACKEND:process.argv.includes('--lighting-webgpu')?'webgpu':'webgl2',UW4_FRIEND_MINE:process.argv.includes('--friend-mine')?'1':env.UW4_FRIEND_MINE,UW4_FRIEND_MINE_DEEP:process.argv.includes('--friend-mine-deep')?'1':env.UW4_FRIEND_MINE_DEEP,UW4_WEST_RIM:process.argv.includes('--west-crater-rim')?'1':'0',UW4_MOUNTAIN_STAGED:process.argv.includes('--mountain-staged')?'1':'0',UW4_MOUNTAIN_CABLE:process.argv.includes('--mountain-cable')?'1':'0',UW4_WEST_RECONNECT:process.argv.includes('--west-reconnect')?'1':'0',UW4_WEST_STAGED_PROBE:process.argv.includes('--west-staged-roundtrip')?'roundtrip':process.argv.includes('--west-staged-probe')?'1':'0',UW4_WEST_JUMP_SEAM:process.argv.includes('--west-crater-jump-seam')?'1':'0',UW4_WEST_FLOOR:floorRoute?'1':'0',UW4_WEST_FLOOR_DOWN:floorDown?'1':'0',...(rearCookie?{UW4_REAR_TEST_COOKIE:rearCookie}:{}),...(skyCookie?{UW4_SKY_TEST_COOKIE:skyCookie,UW4_SKY_EAST_FIXTURE:skyEast?'1':'0',UW4_SKY_ANNEX_FIXTURE:skyAnnex?'1':'0',UW4_SKY_NEIGHBOURHOOD_FIXTURE:skyNeighborhood?'1':'0'}:{}),...(shaftCookie?{UW4_SECOND_SHAFT_TEST_COOKIE:shaftCookie,UW4_FERRY_TEST_POLL:ferryPoll?'1':'0'}:{}),...(workshopCookie?{UW4_WORKSHOP_TEST_COOKIE:workshopCookie}:{}),...(betaCookie?{UW4_BETA_TEST_COOKIE:betaCookie}:{}),...(cableRepairCookie?{UW4_MOUNTAIN_REPAIR_RESUME_COOKIE:cableRepairCookie}:{}),...(mountainCookie?(dockRestore?{UW4_MOUNTAIN_DOCK_TEST_COOKIE:mountainCookie}:{UW4_MOUNTAIN_OVERHANG_TEST_COOKIE:mountainCookie}):{}),...(floorRoute?{UW4_WEST_FLOOR_ROUTE:floorRoute}:{}),...(fullHlod?{UW4_FULL_HLOD_KIND:fullHlod}:{})},stdio:'inherit'});
  const [code]=await once(test,'exit');
  if(skyNeighborhood){
    // Browser artifacts must outlive the disposable managed run. Preserve the
    // JSON plus every required Sky screenshot into the project evidence tree;
    // a green browser exit without all four residential tiles is not evidence.
    const codeSha=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
    const runName=basename(resolve(scratch)).replace(/[^a-zA-Z0-9._-]/g,'_');
    const sourceDir=resolve(process.env.A_P0_EVIDENCE_DIR??join(scratch,'evidence'));
    const targetDir=resolve('.evidence','daot',codeSha,'sky',runName);
    const screenshots=[
      'sky-residential-tile-0-0.png','sky-residential-tile-0-1.png',
      'sky-residential-tile-1-0.png','sky-residential-tile-1-1.png',
      'sky-academy-original-approach.png','sky-conservatory-interior.png',
      'sky-island-ecology-terrain-0-0.png','sky-island-ecology-terrain-0-1.png',
      'sky-island-ecology-terrain-1-0.png','sky-island-ecology-terrain-1-1.png',
      'sky-island-craft-terrain-0-0.png','sky-island-craft-terrain-0-1.png',
      'sky-island-craft-terrain-1-0.png','sky-island-craft-terrain-1-1.png',
    ];
    const names=['d-sky-restored.json',...screenshots],files=[],missing=[];
    await mkdir(targetDir,{recursive:true});
    for(const name of names){
      try{
        const source=join(sourceDir,name),target=join(targetDir,name),info=await stat(source);
        if(!info.isFile()||info.size===0)throw Error('empty or non-file artifact');
        if(resolve(source)!==resolve(target))await copyFile(source,target);
        const bytes=await readFile(target);
        if(name.endsWith('.png')&&!bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))
          throw Error('invalid PNG signature: '+name);
        files.push({path:name,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')});
      }catch(error){missing.push({path:name,error:String(error)});}
    }
    if(files.some(file=>file.path==='d-sky-restored.json')){
      try{
        const result=JSON.parse(await readFile(join(targetDir,'d-sky-restored.json'),'utf8'));
        if(result.residentialVisits?.length!==4||result.islandVisits?.length!==8)
          missing.push({path:'d-sky-restored.json',error:'expected 4 residential and 8 island visits'});
      }catch(error){missing.push({path:'d-sky-restored.json',error:'invalid JSON: '+String(error)});}
    }
    await writeFile(join(targetDir,'evidence-index.json'),JSON.stringify({schemaVersion:1,gameSha:codeSha,
      run:runName,sourceDir,playwrightExitCode:code===null?null:Number(code),files,missing},null,2)+'\n');
    console.log('D_SKY_EVIDENCE '+JSON.stringify({gameSha:codeSha,run:runName,directory:targetDir,
      files:files.length,missing:missing.map(x=>x.path)}));
    if(code===0&&missing.length)throw Error('Sky browser passed but required persistent evidence is missing: '+missing.map(x=>x.path).join(', '));
  }
  if(code!==0)process.exitCode=Number(code)||1;
  }
} finally {
  if(server.exitCode===null){const closed=once(server,'exit');server.kill();await closed;}
}
