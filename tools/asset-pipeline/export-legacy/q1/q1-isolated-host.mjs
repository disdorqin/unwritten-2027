// Isolated legacy source host for capture. No runtime registration.
import { Group, Scene } from 'three';
import { createZa22CloudRoute, za22StationApproach } from '../../../voxel-tavern/town-blockout/town-za22-cloud-route.ts';
import { mountWestCraterRoad } from '../../../voxel-tavern/town-blockout/town-za22-crater-road.ts';
import { createTerrainGrid, worldBounds } from '../../../voxel-tavern/town-blockout/terrain.ts';
import { mountUndergroundDomainHost } from '../../../voxel-tavern/town-blockout/underground-domain-host.ts';
import { defaultPresenceWorldDomains, validatePresenceWorldDomains } from '../../../../src/presence/world-domain-registry.ts';
import { installLegacyCapture } from '../../../voxel-tavern/town-blockout/legacy-capture-adapter.ts';

function captureNodes(scene, names) {
  const originalDocument = globalThis.document;
  if (!originalDocument) globalThis.document = new EventTarget();
  try {
    installLegacyCapture({ scene });
  } finally {
    if (!originalDocument) delete globalThis.document;
  }
  const api = globalThis.__bLegacyCapture;
  return names.flatMap(name => {
    const groups = api.supportData({ name });
    if (!groups.length) throw Error('Source not mounted: ' + name);
    const paths = new Set();
    return groups.map(group => {
      if (paths.has(group.path) || group.captureKeys.join() !== 'bQ1CaptureColliders' ||
          group.colliders.length === 0 || group.floors.length) throw Error('Invalid mounted projection: ' + name);
      paths.add(group.path);
      const node = scene.getObjectByProperty('uuid', group.uuid);
      const local = node.userData.bQ1CaptureColliders;
      if (local.length !== group.colliders.length) throw Error('Skipped source envelope: ' + name);
      return { name, nodePath: group.path, matrixWorld: api.matrix(group.uuid),
        // Retain the authored local envelope as well as its conservative world extent.
        colliders: group.colliders, localColliders: local };
    });
  });
}

export function summit() {
  let now = Date.UTC(2026, 0, 1);
  const route = createZa22CloudRoute({ now: () => now, enterOrExit() {}, view() {} });
  const action = route.action(za22StationApproach);
  if (!action) throw Error('Base station missing its boarding action');
  action.run();
  for (let t = 0; t < 600 && !route.assembly(); t++) {
    route.update(za22StationApproach);
    now += 1000;
  }
  if (!route.assembly() || !route.riding()) throw Error('Cable route failed to mount the summit assembly');
  return captureNodes(route.scene, ['main-summit-wing-rack', 'cloud-terrace-starport-stone-ring']);
}

export function crystal() {
  const scene = new Scene();
  const parent = new Group();
  parent.name = 'underground-domain-host';
  const grid = createTerrainGrid();
  const road = mountWestCraterRoad(worldBounds.depth, north => grid.groundHeightAt(0, north));
  scene.add(road.group, parent);
  const domains = validatePresenceWorldDomains(defaultPresenceWorldDomains);
  // Apply the same surveyed-room admission predicate as mounted-presence-underground.
  // This isolated host never takes a player, dispatches actions or opens the gate.
  const host = mountUndergroundDomainHost({ parent, road, crystalBridge: {
    acceptsFrame(frame, room) {
      const registered = domains.get(frame.domainId);
      const origin = registered?.origin;
      return frame.domainId === 'underground/crystal' && !!origin &&
        Math.hypot(origin.east - room.origin.east, origin.north - room.origin.north,
          origin.height - room.origin.height) < .001 &&
        registered.width === room.bounds.width && registered.depth === room.bounds.depth &&
        registered.height === room.bounds.height;
    },
    readGateStage: () => 'closed'
  } });
  if (host.kind !== 'ready') throw Error('Underground host: ' + host.kind);
  try {
    host.mounted.sync();
    if (!host.crystalHost?.mounted || !host.mounted.hasCrystalMouth()) {
      throw Error('Crystal room, support or mine mouth was not accepted: ' + JSON.stringify(host.crystalHost?.contract?.room));
    }
    return captureNodes(scene, ['r30-crystal-side-trail-rockwork', 'r30-crystal-continuous-spine', 'r30-crystal-vestibule']);
  } finally {
    host.mounted.dispose();
  }
}
