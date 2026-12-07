// Offline migration recipes and real native-host probes. Run with node --import tsx.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Group } from 'three';
import { glbDocument } from './q1-resource-closure.mjs';
import { ridgeCloudHandoff } from '../../../voxel-tavern/town-blockout/town-d-r30-cloud-terrace.ts';
import { mountStarportAssemblySite } from '../../../voxel-tavern/town-blockout/starport-assembly-site.ts';
import { mountR30VaultInterior } from '../../../voxel-tavern/town-blockout/town-c-r30-vault-interior.ts';

const root = fileURLToPath(new URL('../../../../',import.meta.url));
const base = 'assets-source/world-v4/legacy';
const sourceDir = 'tools/voxel-tavern/town-blockout/';
const read = path => readFileSync(resolve(root,path));
const sha = b => createHash('sha256').update(b).digest('hex');
const lift = 'runtime/Scene_underground-domain-host_underground-mine-domain_underground_mine_r30-regis.glb';
const tavern = 'runtime/Scene_tavern-local.glb';

function recipe(host, visual, support, state, lod, pending) {
  return {host, visual, support, state, lod, pending};
}
const recipes = {
  createGoalACaveDetailHost: recipe('underground-domain-host.ts', 'Registered cave layer + Kenney templates', 'none; dressing only',
    'setTemplates/register/unregister; release per layer', 'load by certified layer registration', 'Placed layer templates and their poses in a ready cave host'),
  createA31PublicSummitRoute: recipe('viewer.ts', 'public summit + skyline', 'continuous production route, seam and hiking certificates',
    'prepare/update/active; keep old skyline until certified', 'near/skyline selected by public route owner', 'Live seam, continuous return and authority acceptance'),
  buildTavernLandmark: recipe('viewer.ts','exact near and far groups inside localized capture','declared tavern sidecar; production floor-level sweep belongs to AB',
    'near interior / far shell + updateTavernInteriorVisibility','two named visual variants in one LOD0 resource',null),
  mountProductionRidge: recipe('viewer.ts','existing front-ridge and cable-facility visual captures','field.heightAt / blocked / certifyPublicSeam',
    'front cable install, service exit and seam must be certified; rear connector preview is separately gated','terrain provider owns height at every visual level',
    'Rear-slope/summit connection, original fences and certified cable operation on host'),
  createGoalBFlightRuntime: recipe('tests/goal-b-flight-runtime.test.ts','no independent static mesh','accepted departure and landing owners',
    'authorizeLaunch / commitDisembark; locked, flight, landing-pending, city, recovery','no GLB LOD', 'Production caller and approved server transaction'),
  buildGoalBSkyCityScene: recipe('tests/goal-b-sky-city-scene.test.ts','composed scene candidate, separate sky-city review capture','site and accepted landing owner',
    'candidateOnly; host view and station tier','full tier controls stations','Production caller; review panorama does not identify this builder as its source'),
  mountPeanutDish: recipe('landmark-tavern.ts','existing dish subtree under real tavern near interior','no standalone floor',
    'parent near visibility; pickup metadata only','inherits tavern near variant',null),
  mountSummitGlideTargetVisual: recipe('town-d2-r30-summit-facilities.ts','surveyed landing rings and stakes','terrain survey + accepted touchdown owner',
    'instantiate only when surveySummitGlidePracticeTarget returns a target','target display only','Real successful launch-ground and target survey'),
  mountR30LiftPresentation: recipe('underground-domain-scene.ts','captured registered shaft with moving cage subtree','shaft and landing registration, not presentation geometry',
    'hidden until accepted ride; cage, ropes and doors use ride progress','keep moving cage separate from shaft','Consume actual accepted ride state and registration in AB'),
  mountR30LiftWreck: recipe('underground-domain-scene.ts','permanent submerged fallen cage','builder.blocks; real pool dimensions and depth',
    'requires actual mine opening, canonical pool and probe; no animation','one static visual group','Capture placed wreck under its real pool parent'),
  mountR30VaultInterior: recipe('town-c2-r30-palace-shell.ts','original vault open/closed variants','floorAt / blocks / clearanceAt',
    'readVaultOpen strict true; back wall remains sealed','share chamber geometry across visibility states','Accepted vault-open state and original palace transform'),
  mountStarportCooperationStaging: recipe('starport-assembly-site.ts','assembled staging, crowd marks and event props','native staging.blocked',
    'crowd and route anchor data only; procession has separate state','static prop batches; event actors stay independent','Browser sign texture and accepted event state'),
  mountStarportAssemblySite: recipe('town-d-r30-cloud-terrace.ts','assembly rack at ridgeCloudHandoff.assembly','site.blocked including preparation props',
    'installed + ignited accepted state drives show; aim checks approach','keep fitted equipment and indicator state separate','Server-authorized part fitting and ignition'),
  mountR30MainlineCargoArt: recipe('underground-mainline-scene.ts','bounded visual on live cart group','none; parent cart authority',
    'sync(accepted cargo); oreId + pieces; zero or invalid cargo hidden','up to 36 instances, independent of quantity authority','Accepted cart snapshot and its mounted transform'),
  mountR30CreatureFragments: recipe('town-c-r30-encounter-art.ts','short-lived defeat fragment instances','none; transient visual without collision or drops',
    'burst only on confirmed defeat; uses host clock, retain/clear/dispose','bounded 28 x 8 particles','Confirmed creature transition and host transform'),
};

function sourceRef(path, needle) {
  const source = read(path).toString('utf8').replaceAll('\r\n','\n');
  const line = source.split('\n').findIndex(text=>text.includes(needle)) + 1;
  assert(line,'no source evidence for '+needle+' in '+path);
  return {path, sha256LF:sha(source), line, needle};
}

// Follow direct scene children so duplicated flattened snapshot subtrees cannot be selected.
function capture(path, namedPaths) {
  const bytes=read(base+'/'+path);
  const doc=glbDocument(bytes);
  const roots=doc.scenes[doc.scene ?? 0].nodes;
  const selections=namedPaths.map(names=>{
    let children=roots;
    const chain=[];
    for(const name of names) {
      const found=children.filter(id=>doc.nodes[id].name===name);
      assert.equal(found.length,1,'ambiguous or missing '+name+' in '+path);
      const index=found[0], node=doc.nodes[index];
      chain.push({index,name,...(node.matrix?{matrix:node.matrix}:{
        translation:node.translation??[0,0,0],rotation:node.rotation??[0,0,0,1],scale:node.scale??[1,1,1]})});
      children=node.children??[];
    }
    return chain;
  });
  return {path:base+'/'+path,sha256:sha(bytes),bytes:bytes.length,lod:0,selections};
}

function probeStatefulBuilders() {
  const host = new Group();
  const site = mountStarportAssemblySite(host,ridgeCloudHandoff.assembly);
  let starport;
  try {
    const {assembly,assemblyVisitor} = ridgeCloudHandoff;
    starport = {space:'legacy world ENH',anchor:assembly,visitor:assemblyVisitor,
      targets:site.targets,canApproachIgnition:site.site.approachable(assemblyVisitor,site.targets.ignition),
      blockedAtRack:site.blocked(assembly,.27,1.8),crowd:site.staging.crowd,route:site.staging.route};
  } finally { site.dispose(); }
  let open=false;
  const vault=mountR30VaultInterior(host,()=>open);
  try {
    const {east,north}=vault.site.foot;
    function sample(){
      vault.sync();
      return {visible:vault.group.visible, floorAtSocket:vault.floorAt(east,north)??null,
        blocksAtSocket:vault.blocks(east,north,.27,1.8)};
    }
    const closed=sample();open=true;
    return {starport, vault:{space:'palace-local ENH',socket:vault.site,closed,open:sample()}};
  } finally {vault.dispose();}
}

export function buildBuilderAdapters() {
  const ledger=JSON.parse(read(base+'/q1/q1-a02-frozen-ledger.json'));
  const tavernRoot=['b-legacy-capture','tavern'];
  const near=[...tavernRoot,'未写酒馆 · 近处内饰'];
  const liftRoot=['b-legacy-capture','r30-registered-lift-presentation'];
  const captures={
    tavern:capture(tavern,[near,[...tavernRoot,'未写酒馆 · 远处外壳']]),
    dish:capture(tavern,[[...near,'tavern-peanut-dish']]),
    registeredLift:capture(lift,[liftRoot,[...liftRoot,'r30-moving-wood-iron-cage']]),
    frontRidge:capture('runtime/Scene_town-d-r30-front-ridge.glb',[['b-legacy-capture','town-d-r30-front-ridge']]),
    cableFacility:capture('runtime/Scene_d-r30-front-cable-facilities.glb',[['b-legacy-capture','d-r30-front-cable-facilities']]),
  };
  const captureKeys={buildTavernLandmark:['tavern'], mountPeanutDish:['dish'],
    mountR30LiftPresentation:['registeredLift'], mountProductionRidge:['frontRidge','cableFacility']};
  const resolvedSymbols={'production ridge builder':'mountProductionRidge','*Runtime/*Client/*Wing':'createGoalBFlightRuntime'};
  const builders=ledger.blockedBuilders.map(item=>{
    const symbol=resolvedSymbols[item.export]??item.export;
    const {host,visual,support,state,lod,pending}=recipes[symbol];
    const testOnly=host.startsWith('tests/');
    return {symbol, legacyExport:item.export, lane:item.q1Lane, classification:item.class,
      source:sourceRef(sourceDir+item.module,'function '+symbol+'('),
      caller:sourceRef(testOnly?host:sourceDir+host,symbol+'('),callerScope:testOnly?'isolated-test':'original-host',
      visual,support,state,lod, captures:captureKeys[symbol]??[], pending, mountAllowed:false};
  });
  assert.equal(new Set(builders.map(b=>b.symbol)).size,Object.keys(recipes).length);
  return {schemaVersion:1,candidateOnly:true,mountAllowed:false,
    currentDeliveryLedger:'assets-source/world-v4/legacy/q1/q1-current-ledger.json',
    pendingScope:'The recipe pending fields describe the source-adapter baseline. Current delivered resources and remaining work are reconciled per builder in currentDeliveryLedger.',
    workingSets:{
    V:'Only referenced visuals and original host variants',S:'Original support provider independent of V and LOD',
    P:'Preparation may read resource closure; no domain transition',N:'Existing Presence authority; no builder grants access'},
    builders,captures,isolatedNativeProbes:probeStatefulBuilders()};
}

if(process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href) {
  const result=buildBuilderAdapters();
  writeFileSync(resolve(root,base,'q1/q1-builder-adapters.json'),JSON.stringify(result,null,2)+'\n');
  console.log(result.builders.length+' source adapters; '+Object.keys(result.captures).length+' visual selectors');
}
