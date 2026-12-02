import { BoxGeometry, Group, Mesh, MeshStandardMaterial } from 'three';
import { crystalCavernPlan, crystalCavernR30Pieces, crystalCavernToWorld, crystalCavernTrailHeight, type CrystalCavernFrame, type CrystalCavernPoint } from './underground-crystal-cavern.js';
import { crystalLocal, r30CrystalDomain } from './town-c-r30-crystal-support.js';

export type CrystalObservationStatus = 'observed' | 'unknown' | 'out-of-position' | 'not-aimed' | 'unavailable';
const clusterIds = Object.freeze(['15', '16', '17'] as const);
type AcceptedCrystalFoot = CrystalCavernPoint & Readonly<{ domainId: string }>;

/** AX02 local, non-persistent observation console attached to the actual cavern overlook. */
export function mountR30CrystalObservation(parent: Group, frame: CrystalCavernFrame) {
  const group = new Group();
  group.name = 'goal-a/underground/crystal/ax02-observation-post';
  const center = crystalCavernPlan.overlook;
  group.position.set(center.east + 5.1, center.height, -center.north);
  const bodyMaterial = new MeshStandardMaterial({ color: '#46555a', roughness: .78, metalness: .25 });
  const indicatorMaterial = new MeshStandardMaterial({ color: '#59716e', emissive: '#1e3937', emissiveIntensity: .25 });
  const body = new Mesh(new BoxGeometry(.92, .94, .42), bodyMaterial);
  body.name = 'ax02-crystal-observation-console';
  body.userData.assetDescriptor = Object.freeze({ id: 'goal-a/crystal/ax02/observation-console', owner: 'goal-a', domainId: r30CrystalDomain, spaceId: 'crystal-cavern/overlook', state: 'S0-SX', prototypeId: 'crystal-observation/stone-and-crystal-viewer', kind: 'static', resourceOwner: 'goal-a/crystal/ax02' });
  group.add(body);
  const dots = clusterIds.map((id, i) => {
    const dot = new Mesh(new BoxGeometry(.16, .12, .05), indicatorMaterial.clone());
    dot.name = `ax02-cluster-indicator-${id}`;
    dot.position.set((i - 1) * .24, .05, .24);
    dot.userData.assetDescriptor = Object.freeze({ id: `goal-a/crystal/ax02/cluster-${id}-indicator`, owner: 'goal-a', domainId: r30CrystalDomain, spaceId: 'crystal-cavern/overlook', state: 'S0-SX', prototypeId: 'crystal-observation/cluster-indicator', kind: 'discrete-visual', states: ['unseen', 'observed'], resourceOwner: 'goal-a/crystal/ax02' });
    group.add(dot); return dot;
  });
  const lens = new Mesh(new BoxGeometry(.34, .2, .045), new MeshStandardMaterial({ color: '#496b70', emissive: '#123b42', emissiveIntensity: .3, metalness: .48, roughness: .28 }));
  lens.name = 'ax02-observation-lens';
  lens.position.set(0, .32, .235);
  lens.userData.assetDescriptor = Object.freeze({ id: 'goal-a/crystal/ax02/view-lens', owner: 'goal-a', domainId: r30CrystalDomain, spaceId: 'crystal-cavern/overlook', state: 'S0-SX', prototypeId: 'crystal-observation/lens-feedback', kind: 'discrete-visual', resourceOwner: 'goal-a/crystal/ax02' });
  group.add(lens); parent.add(group);
  const targets = new Map<string, CrystalCavernPoint>();
  for (const id of clusterIds) {
    const parts = crystalCavernR30Pieces.filter((piece) => piece.name.startsWith(`u3/crystals/${id}/spike-`));
    if (!parts.length) continue;
    const local = parts.reduce((sum, piece) => ({ east: sum.east + piece.center[0], north: sum.north + piece.center[2], height: sum.height + piece.center[1] }), { east: 0, north: 0, height: 0 });
    targets.set(id, crystalCavernToWorld(frame, [local.east / parts.length, local.height / parts.length, local.north / parts.length]));
  }
  const seen = new Set<string>();
  function observe(clusterId: string, foot: AcceptedCrystalFoot | undefined, isAimingAt: (point: CrystalCavernPoint) => boolean): CrystalObservationStatus {
    if (disposed || !foot || foot.domainId !== r30CrystalDomain || ![foot.east, foot.north, foot.height].every(Number.isFinite)) return 'unavailable';
    const target = targets.get(clusterId);
    if (!target) return 'unknown';
    const local = crystalLocal(frame, foot);
    if (Math.hypot(local.east - center.east, local.north - center.north) > 5.2 || Math.abs(local.height - center.height) > .55) return 'out-of-position';
    if (isAimingAt(target) !== true) return 'not-aimed';
    seen.add(clusterId);
    const index = clusterIds.indexOf(clusterId as typeof clusterIds[number]);
    const dot = dots[index];
    if (dot) {
      const material = dot.material as MeshStandardMaterial;
      material.color.set('#9ce5c1'); material.emissive.set('#3d9066'); material.emissiveIntensity = 1.25;
    }
    (lens.material as MeshStandardMaterial).emissive.set('#57d0d6');
    (lens.material as MeshStandardMaterial).emissiveIntensity = 1.1;
    return 'observed';
  }
  let disposed = false;
  return Object.freeze({ group, targets, observed: () => Object.freeze([...seen]), observe,
    reset() { seen.clear(); for (const dot of dots) { const material = dot.material as MeshStandardMaterial; material.color.set('#59716e'); material.emissive.set('#1e3937'); material.emissiveIntensity = .25; } const mat = lens.material as MeshStandardMaterial; mat.emissive.set('#123b42'); mat.emissiveIntensity = .3; },
    dispose() { if (disposed) return; disposed = true; group.removeFromParent(); body.geometry.dispose(); bodyMaterial.dispose(); indicatorMaterial.dispose(); for (const dot of dots) { dot.geometry.dispose(); (dot.material as MeshStandardMaterial).dispose(); } lens.geometry.dispose(); (lens.material as MeshStandardMaterial).dispose(); group.clear(); },
  });
}
