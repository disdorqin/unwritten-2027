import {
  BoxGeometry, CylinderGeometry, Group, Mesh, MeshStandardMaterial, TorusGeometry,
  type BufferGeometry, type Material,
} from 'three';
import type { GoalBWeiyangCabinId } from './goal-b-weiyang-canon-cabins.js';

type CabinAnchor = Readonly<{ id: GoalBWeiyangCabinId; room: Group }>;
type CabinHost = Readonly<{ cabins: readonly CabinAnchor[] }>;

/**
 * Adds a small, visual-only detail pass to the existing five cabin room groups.
 * Uses the frozen room-local axes (X east, Y up, -Z north); it never changes
 * anchors, collision, access, inventory, communications, or persistence state.
 */
export function attachGoalBWeiyangCabinDetails(host: CabinHost) {
  const geometries = new Set<BufferGeometry>();
  const materials = new Set<Material>();
  const sharedBox = new BoxGeometry(1, 1, 1);
  const brass = new MeshStandardMaterial({ color: 0x9b8055, metalness: .52, roughness: .58 });
  const darkMetal = new MeshStandardMaterial({ color: 0x29343a, metalness: .48, roughness: .72 });
  const warm = new MeshStandardMaterial({ color: 0xb6a17c, roughness: .92 });
  const glass = new MeshStandardMaterial({ color: 0x405d68, emissive: 0x10252c, roughness: .3, metalness: .12 });
  const weld = new MeshStandardMaterial({ color: 0xb27c47, metalness: .34, roughness: .8 });
  const paper = new MeshStandardMaterial({ color: 0xc4b99e, roughness: 1 });
  const cup = new MeshStandardMaterial({ color: 0x66747a, roughness: .73, metalness: .2 });
  const coat = new MeshStandardMaterial({ color: 0x806b60, roughness: .96 });
  const coatSleeves = new MeshStandardMaterial({ color: 0x53636a, roughness: .98 });
  const coatCollar = new MeshStandardMaterial({ color: 0xb4a18b, roughness: 1 });
  const coatSeam = new MeshStandardMaterial({ color: 0x655746, roughness: 1 });
  const berthLamp = new MeshStandardMaterial({
    color: 0x6c9195, emissive: 0x3b7c82, emissiveIntensity: .48, metalness: .12, roughness: .52,
  });
  for (const material of [brass, darkMetal, warm, glass, weld, paper, cup, coat, coatSleeves, coatCollar, coatSeam, berthLamp]) materials.add(material);
  geometries.add(sharedBox);
  const ringGeometry = new TorusGeometry(.31, .035, 6, 20);
  geometries.add(ringGeometry);
  const recordingReelGeometry = new CylinderGeometry(.068, .068, .018, 12);
  const recordingHubGeometry = new CylinderGeometry(.021, .021, .026, 8);
  geometries.add(recordingReelGeometry);
  geometries.add(recordingHubGeometry);

  const detailGroups = new Map<GoalBWeiyangCabinId, Group>();
  const detailCollisionFootprints: { id: GoalBWeiyangCabinId; minX: number; maxX: number; minNorth: number; maxNorth: number }[] = [];
  let disposed = false;

  function box(parent: Group, name: string, material: Material, x: number, y: number, north: number,
    width: number, height: number, depth: number) {
    const mesh = new Mesh(sharedBox, material);
    mesh.name = name;
    mesh.position.set(x, y, -north);
    mesh.scale.set(width, height, depth);
    parent.add(mesh);
    return mesh;
  }

  function addPorthole(parent: Group, id: GoalBWeiyangCabinId, x: number, north: number) {
    const assembly = new Group();
    assembly.name = `${id}-detail-porthole`;
    assembly.position.set(x, 2.05, -north);
    assembly.rotation.y = Math.PI / 2;
    parent.add(assembly);
    const rim = new Mesh(ringGeometry, brass);
    rim.name = `${id}-detail-porthole-rim`;
    assembly.add(rim);
    const pane = box(assembly, `${id}-detail-porthole-glass`, glass, 0, 0, 0, .52, .52, .045);
    pane.position.z = -.035;
    for (const offset of [-.2, .2]) {
      box(assembly, `${id}-detail-porthole-retainer`, darkMetal, offset, 0, 0, .035, .42, .06);
      box(assembly, `${id}-detail-porthole-retainer`, darkMetal, 0, offset, 0, .42, .035, .06);
    }
  }

  const cabins = new Map(host.cabins.map(cabin => [cabin.id, cabin]));
  const required: readonly GoalBWeiyangCabinId[] = ['docking', 'bridge', 'broadcast', 'captain', 'reactor'];
  for (const id of required) {
    const cabin = cabins.get(id);
    if (!cabin) throw new Error(`Missing frozen cabin anchor: ${id}`);
    const detail = new Group();
    detail.name = `goal-b-weiyang-cabin-detail-${id}`;
    cabin.room.add(detail);
    detailGroups.set(id, detail);
  }

  // Side-wall placements keep the entire central entrance/runway clear.
  addPorthole(detailGroups.get('docking')!, 'docking', -2.47, 3.1);
  addPorthole(detailGroups.get('bridge')!, 'bridge', -5.13, 1.45);
  addPorthole(detailGroups.get('broadcast')!, 'broadcast', -2.47, 3.1);
  addPorthole(detailGroups.get('captain')!, 'captain', -4.48, 3.55);
  addPorthole(detailGroups.get('reactor')!, 'reactor', -2.47, 3.2);

  // A flush floor inlay marks the existing docking-cabin wake-up area; it is
  // deliberately a visual cue, not a spawn/transfer or room-access authority.
  const wakePad = new Group();
  wakePad.name = 'docking-detail-awakening-marker';
  wakePad.userData = { visualOnly: true, wakeAuthority: false };
  wakePad.position.set(0, .018, -1.15);
  detailGroups.get('docking')!.add(wakePad);
  const wakeRing = new Mesh(ringGeometry, brass);
  wakeRing.name = 'docking-detail-awakening-marker-ring';
  wakeRing.rotation.x = -Math.PI / 2;
  wakeRing.scale.set(1.22, 1, 1.5);
  wakePad.add(wakeRing);
  box(wakePad, 'docking-detail-awakening-marker-center', warm, 0, -.004, 0, .12, .008, .12);

  // A static concentric acoustic baffle gives the otherwise sparse docking
  // chamber a close-range airlock detail and hints at its hard metal echo.
  // It is flush-mounted high on the starboard wall and owns no sound behavior.
  const echoBaffle = new Group();
  echoBaffle.name = 'docking-detail-acoustic-echo-baffle';
  echoBaffle.userData = { visualOnly: true, soundAuthority: false, interactionAuthority: false };
  echoBaffle.position.set(2.60, 2.62, -6.48);
  echoBaffle.rotation.y = Math.PI / 2;
  detailGroups.get('docking')!.add(echoBaffle);
  box(echoBaffle, 'docking-detail-echo-baffle-backplate', darkMetal, 0, 0, -.045, .76, .76, .09);
  for (const [index, scale] of [1.18, .82, .48].entries()) {
    const ring = new Mesh(ringGeometry, index === 1 ? warm : brass);
    ring.name = `docking-detail-echo-baffle-ring-${index}`;
    ring.scale.setScalar(scale);
    ring.position.z = .012;
    echoBaffle.add(ring);
  }
  box(echoBaffle, 'docking-detail-echo-baffle-center-grille', glass, 0, 0, -.008, .18, .18, .035);
  for (const offset of [-.06, -.02, .02, .06]) {
    box(echoBaffle, 'docking-detail-echo-baffle-grille-slat', brass, offset, 0, -.03, .012, .15, .012);
  }

  // A quiet chart instrument beside (not on top of) the existing bridge chart table.
  const bridge = detailGroups.get('bridge')!;
  const astrolabe = new Group();
  astrolabe.name = 'bridge-detail-chart-instrument';
  astrolabe.position.set(-3.55, 1.02, -3.0);
  bridge.add(astrolabe);
  const dial = new Mesh(ringGeometry, brass);
  dial.name = 'bridge-detail-chart-instrument-ring';
  dial.rotation.x = -Math.PI / 2;
  dial.scale.setScalar(.46);
  astrolabe.add(dial);
  box(astrolabe, 'bridge-detail-chart-instrument-center', warm, 0, .035, 0, .08, .035, .08);
  for (let i = 0; i < 8; i++) {
    const tick = box(astrolabe, 'bridge-detail-chart-tick', brass, 0, .025, 0, .025, .025, .12);
    tick.position.set(0, .025, -.26);
    tick.rotation.y = i * Math.PI / 4;
  }
  const chartLeaf = new Group();
  chartLeaf.name = 'bridge-detail-missing-chart-page';
  chartLeaf.userData = { visualOnly: true, blankText: true };
  chartLeaf.position.set(-3.02, 1.02, -3.0);
  bridge.add(chartLeaf);
  box(chartLeaf, 'bridge-detail-missing-chart-page-blank-leaf', paper, 0, .015, 0, .42, .018, .30);
  for (const [side, edge] of [[-1, 'left'], [1, 'right']] as const) {
    box(chartLeaf, `bridge-detail-missing-chart-page-${edge}-clip`, brass, side * .187, .03, 0, .045, .025, .06);
  }

  // Broadcast-room service wear: headset, coiled lead, and tactile console keys.
  const broadcast = detailGroups.get('broadcast')!;
  const headset = new Group();
  headset.name = 'broadcast-detail-headset';
  headset.position.set(.78, 1.22, -2.12);
  broadcast.add(headset);
  const headband = new Mesh(new TorusGeometry(.16, .025, 6, 16, Math.PI), darkMetal);
  geometries.add((headband.geometry as BufferGeometry));
  headband.name = 'broadcast-detail-headband';
  headband.rotation.z = Math.PI;
  headset.add(headband);
  for (const side of [-1, 1]) box(headset, 'broadcast-detail-earcup', warm, side * .15, -.03, 0, .09, .16, .11);
  for (let i = 0; i < 6; i++) {
    box(broadcast, 'broadcast-detail-console-key', i % 2 ? brass : darkMetal,
      -.67 + i * .27, 1.17, 1.82, .12, .045, .09);
  }
  box(broadcast, 'broadcast-detail-coiled-lead', darkMetal, .8, .98, 2.12, .035, .035, .32);
  const callIndicator = new Group();
  callIndicator.name = 'broadcast-detail-call-indicator';
  callIndicator.userData = { visualOnly: true, callAuthority: false };
  callIndicator.position.set(.88, 1.72, -1.82);
  broadcast.add(callIndicator);
  box(callIndicator, 'broadcast-detail-call-indicator-housing', darkMetal, 0, 0, 0, .22, .14, .16);
  box(callIndicator, 'broadcast-detail-call-indicator-lens', glass, 0, .076, 0, .12, .025, .09);
  const commsArray = new Group();
  commsArray.name = 'broadcast-detail-communications-array';
  commsArray.userData = { visualOnly: true, communicationsAuthority: false };
  commsArray.position.set(0, 2.88, -4.95);
  broadcast.add(commsArray);
  for (let element = 0; element < 3; element++) {
    const x = (element - 1) * .68;
    box(commsArray, `broadcast-detail-communications-array-upright-${element}`, brass, x, .04, 0, .035, .34, .035);
    box(commsArray, `broadcast-detail-communications-array-crossbar-${element}`, warm, x, .10, 0, .24, .025, .035);
  }

  // A blank-labeled reel cartridge marks the archived call without inventing
  // its text or audio; the NPC/dialogue and playback event remain host-owned.
  const recording = new Group();
  recording.name = 'broadcast-detail-archived-recording-cartridge';
  recording.userData = { visualOnly: true, audioAuthority: false, blankLabel: true };
  recording.position.set(-.88, 1.14, -2.15);
  broadcast.add(recording);
  box(recording, 'broadcast-detail-recording-cartridge-body', darkMetal, 0, .025, 0, .28, .055, .24);
  for (const side of [-1, 1]) {
    const reel = new Mesh(recordingReelGeometry, brass);
    reel.name = `broadcast-detail-recording-reel-${side < 0 ? 'left' : 'right'}`;
    reel.position.set(side * .063, .065, 0);
    recording.add(reel);
    const hub = new Mesh(recordingHubGeometry, warm);
    hub.name = `broadcast-detail-recording-reel-hub-${side < 0 ? 'left' : 'right'}`;
    hub.position.set(side * .063, .083, 0);
    recording.add(hub);
  }
  box(recording, 'broadcast-detail-recording-label-blank', warm, 0, .058, .075, .11, .012, .035);

  // Captain's desk has an intentionally empty log cradle: blank leaves, cup, no text.
  const captain = detailGroups.get('captain')!;
  const captainChair = new Group();
  captainChair.name = 'captain-detail-command-chair';
  captainChair.position.set(-1.15, 0, -6.65);
  captain.add(captainChair);
  box(captainChair, 'captain-detail-command-chair-seat', darkMetal, 0, .49, 0, .48, .10, .46);
  box(captainChair, 'captain-detail-command-chair-cushion', warm, 0, .56, .015, .39, .06, .37);
  box(captainChair, 'captain-detail-command-chair-back-frame', darkMetal, 0, .88, -.19, .48, .58, .08);
  box(captainChair, 'captain-detail-command-chair-back-pad', coat, 0, .89, -.235, .38, .42, .035);
  for (const x of [-.19, .19]) for (const z of [-.18, .18]) {
    box(captainChair, 'captain-detail-command-chair-leg', darkMetal, x, .24, z, .055, .48, .055);
  }
  for (const x of [-.25, .25]) {
    box(captainChair, 'captain-detail-command-chair-arm', brass, x, .70, -.015, .055, .055, .39);
    box(captainChair, 'captain-detail-command-chair-arm-post', darkMetal, x, .60, .13, .045, .20, .045);
  }
  detailCollisionFootprints.push({ id: 'captain', minX: -1.40, maxX: -.90, minNorth: 6.40, maxNorth: 6.90 });

  // Three compact reading lamps are fixed above the existing starboard bunks.
  // Their lowest point stays above a standing player's head; no new blocker,
  // switch interaction, or powered-light state is implied by the fixture.
  const berthLights = new Group();
  berthLights.name = 'captain-detail-berth-task-lights';
  berthLights.userData = { visualOnly: true, interactive: false, lightingAuthority: false };
  berthLights.position.z = -.80;
  captain.add(berthLights);
  for (const [index, north] of [2.08, 4.64, 7.20].entries()) {
    const lamp = new Group();
    lamp.name = `captain-detail-berth-task-light-${index}`;
    lamp.position.set(4.55, 2.36, -(north - .80));
    berthLights.add(lamp);
    box(lamp, `captain-detail-berth-task-light-${index}-housing`, darkMetal, 0, 0, 0, .16, .22, .38);
    box(lamp, `captain-detail-berth-task-light-${index}-lens`, berthLamp, -.09, -.015, 0, .045, .12, .25);
    for (const side of [-1, 1]) {
      box(lamp, `captain-detail-berth-task-light-${index}-trim`, brass,
        -.095, side * .082, 0, .035, .018, .29);
    }
    box(lamp, `captain-detail-berth-task-light-${index}-switch`, warm, -.10, -.08, .15, .035, .035, .04);
  }

  const uniform = new Group();
  uniform.name = 'captain-detail-hung-command-uniform';
  uniform.userData = { visualOnly: true, textileAuthority: false };
  uniform.position.set(-4.24, 0, -7.15);
  captain.add(uniform);
  box(uniform, 'captain-detail-uniform-hanger-bar', brass, 0, 2.03, 0, .74, .035, .045);
  box(uniform, 'captain-detail-uniform-hanger-hook', brass, 0, 2.12, -.015, .035, .15, .035);
  box(uniform, 'captain-detail-uniform-coat-body', coat, 0, 1.34, 0, .48, .68, .10);
  box(uniform, 'captain-detail-uniform-left-sleeve', coatSleeves, -.29, 1.43, 0, .16, .48, .11);
  box(uniform, 'captain-detail-uniform-right-sleeve', coatSleeves, .29, 1.43, 0, .16, .48, .11);
  box(uniform, 'captain-detail-uniform-collar', coatCollar, 0, 1.73, -.006, .19, .13, .11);
  box(uniform, 'captain-detail-uniform-seam', coatSeam, 0, 1.36, -.056, .018, .49, .008);

  const deskProps = new Group();
  deskProps.name = 'captain-detail-lived-in-desk-props';
  // The canonical living-cabin table is centered at (0, .84, -5.95). Keep
  // the desk evidence on that actual surface rather than floating it beside
  // the bunks; the comparison board remains a blank, visual-only fixture.
  deskProps.position.set(0, .82, -5.95);
  captain.add(deskProps);
  box(deskProps, 'captain-detail-empty-log-slot-base', darkMetal, 0, .025, 0, .72, .055, .48);
  box(deskProps, 'captain-detail-empty-log-slot-left-rail', brass, -.34, .09, 0, .035, .12, .48);
  box(deskProps, 'captain-detail-empty-log-slot-right-rail', brass, .34, .09, 0, .035, .12, .48);
  box(deskProps, 'captain-detail-blank-log-leaf', paper, 0, .075, -.03, .53, .018, .38);
  box(deskProps, 'captain-detail-blank-log-leaf-second', paper, .025, .094, .015, .53, .018, .38);
  box(deskProps, 'captain-detail-folded-cloth', warm, -.51, .035, .29, .16, .055, .14);
  const mug = box(deskProps, 'captain-detail-cup', cup, .51, .12, -.29, .13, .23, .13);
  mug.rotation.z = .04;
  const frequencyBoard = new Group();
  frequencyBoard.name = 'captain-detail-frequency-comparison-board';
  frequencyBoard.userData = { visualOnly: true, blankText: true, frequencyAuthority: false };
  frequencyBoard.position.set(0, 0, -.34);
  deskProps.add(frequencyBoard);
  box(frequencyBoard, 'captain-detail-frequency-board-blank-plate', darkMetal, 0, .018, 0, .42, .036, .16);
  for (let row = 0; row < 3; row++) {
    box(frequencyBoard, `captain-detail-frequency-board-track-${row}`, brass, 0, .039, -.045 + row * .045, .30, .008, .009);
    box(frequencyBoard, `captain-detail-frequency-board-slider-${row}`, warm,
      [-.09, .045, -.025][row]!, .047, -.045 + row * .045, .035, .012, .022);
  }

  // Small copper-colored weld doublers sit on the existing reactor shell face.
  const reactor = detailGroups.get('reactor')!;
  for (const [x, north, yaw] of [[-.72, 6.62, -.18], [.72, 6.62, .18], [-.72, 7.03, .12], [.72, 7.03, -.12]] as const) {
    const patch = box(reactor, 'reactor-detail-weld-patch', weld, x, 1.72, north, .38, .25, .055);
    patch.rotation.y = yaw;
    for (const dx of [-.11, .11]) {
      const bead = box(reactor, 'reactor-detail-weld-bead', brass, x + dx, 1.72, north - .035, .035, .29, .025);
      bead.rotation.y = yaw;
    }
  }

  // A compact wall-side service rack completes the reactor's frozen repair
  // station silhouette while leaving its centerline and side-access catwalk
  // clear. It is visual-only: no tool pickup, repair state, or authority.
  const toolRack = new Group();
  toolRack.name = 'reactor-detail-maintenance-tool-rack';
  toolRack.userData = { visualOnly: true, interactionAuthority: false, blankText: true };
  toolRack.position.set(2.37, 0, -2.35);
  reactor.add(toolRack);
  box(toolRack, 'reactor-detail-tool-rack-backplate', darkMetal, 0, 1.62, 0, .12, 1.48, 1.74);
  for (const north of [-.62, -.18, .26, .62]) {
    box(toolRack, 'reactor-detail-tool-rack-retainer', brass, -.075, 2.25, north, .10, .07, .13);
  }
  for (const [index, north] of [-.5, -.08, .36].entries()) {
    const handle = box(toolRack, `reactor-detail-insulated-tool-${index}-handle`, weld,
      -.15, 1.58, north, .12, .88, .12);
    handle.rotation.z = index === 1 ? -.12 : .08;
    box(toolRack, `reactor-detail-insulated-tool-${index}-grip`, darkMetal,
      -.15, 1.36, north, .17, .28, .16);
    box(toolRack, `reactor-detail-insulated-tool-${index}-head`, brass,
      -.15, 2.08, north, index === 0 ? .32 : .24, .12, .16);
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    for (const detail of detailGroups.values()) detail.removeFromParent();
    for (const geometry of geometries) geometry.dispose();
    for (const material of materials) material.dispose();
    detailGroups.clear();
  }

  function isWalkable(id: GoalBWeiyangCabinId, east: number, north: number, radius = .27) {
    if (![east, north, radius].every(Number.isFinite) || radius < 0) return false;
    return !detailCollisionFootprints.some(footprint => {
      if (footprint.id !== id) return false;
      const dx = Math.max(footprint.minX - east, east - footprint.maxX, 0);
      const dn = Math.max(footprint.minNorth - north, north - footprint.maxNorth, 0);
      return Math.hypot(dx, dn) <= radius;
    });
  }

  return { details: detailGroups, isWalkable, dispose,
    sourceBlockers:(id:GoalBWeiyangCabinId)=>detailCollisionFootprints.filter(r=>r.id===id).map(r=>({...r})) };
}
