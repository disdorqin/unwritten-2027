import { BoxGeometry, Group, Mesh, MeshStandardMaterial, type BufferGeometry, type Material } from 'three';

/**
 * B-owned, mount-only visual fixtures for the two cross-domain GB18 clues.
 * The supplied anchors belong to their scene owners; this module assigns no
 * coordinates, collision, access, event, inventory, text, or persistence.
 */
/** Marker-only public contract keeps the anchor usable across the repo's two Three.js type roots. */
export type GoalBClueMountAnchor = Readonly<{ isObject3D: true; isGroup: true }>;
export type GoalBUnderworldClueAnchors = Readonly<{
  captainSeatUnderlay: GoalBClueMountAnchor;
  craterCalibrationRecordSlot: GoalBClueMountAnchor;
}>;

function isMountGroup(value: unknown): value is Group {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as { isObject3D?: unknown; isGroup?: unknown; add?: unknown; remove?: unknown };
  return candidate.isObject3D === true && candidate.isGroup === true &&
    typeof candidate.add === 'function' && typeof candidate.remove === 'function';
}

export function attachGoalBUnderworldClueFixtures(anchors: GoalBUnderworldClueAnchors) {
  if (!isMountGroup(anchors.captainSeatUnderlay) || !isMountGroup(anchors.craterCalibrationRecordSlot)) {
    throw new TypeError('GB18 requires both owner-supplied under-seat and calibration-record anchors');
  }

  const geometry = new BoxGeometry(1, 1, 1);
  const geometries = new Set<BufferGeometry>([geometry]);
  const materials: Material[] = [
    new MeshStandardMaterial({ color: 0xbdb19a, roughness: 1 }),
    new MeshStandardMaterial({ color: 0x55493a, metalness: .25, roughness: .83 }),
    new MeshStandardMaterial({ color: 0x9b8055, metalness: .46, roughness: .65 }),
    new MeshStandardMaterial({ color: 0x68747a, metalness: .28, roughness: .82 }),
  ];
  const [paper, dark, brass, steel] = materials as [
    MeshStandardMaterial, MeshStandardMaterial, MeshStandardMaterial, MeshStandardMaterial,
  ];
  const mounted: Group[] = [];
  let disposed = false;

  const addBox = (root: Group, name: string, finish: Material,
    x: number, y: number, z: number, width: number, height: number, depth: number) => {
    const mesh = new Mesh(geometry, finish);
    mesh.name = name;
    mesh.position.set(x, y, z);
    mesh.scale.set(width, height, depth);
    root.add(mesh);
    return mesh;
  };

  const removedPage = new Group();
  removedPage.name = 'goal-b-gb18-locked-removed-ship-page';
  removedPage.userData = {
    visualOnly: true, lockedClueCandidate: true, blankText: true,
    collectibleAuthority: false, storyAuthority: false,
  };
  addBox(removedPage, 'goal-b-gb18-removed-page-blank-leaf', paper, 0, .006, 0, .27, .012, .19);
  addBox(removedPage, 'goal-b-gb18-removed-page-folded-corner', paper, .108, .014, -.067, .045, .008, .045);
  addBox(removedPage, 'goal-b-gb18-removed-page-torn-edge', dark, 0, .004, .094, .16, .004, .006);
  addBox(removedPage, 'goal-b-gb18-removed-page-corner-crease', brass, -.105, .013, .07, .012, .003, .035);

  const calibrationRecord = new Group();
  calibrationRecord.name = 'goal-b-gb18-locked-crater-calibration-record';
  calibrationRecord.userData = {
    visualOnly: true, lockedClueCandidate: true, blankText: true,
    interactiveAuthority: false, storyAuthority: false,
  };
  addBox(calibrationRecord, 'goal-b-gb18-calibration-record-backing', steel, 0, .012, 0, .34, .024, .24);
  addBox(calibrationRecord, 'goal-b-gb18-calibration-record-blank-sheet', paper, 0, .026, 0, .29, .006, .19);
  for (let index = 0; index < 3; index++) {
    const z = -.055 + index * .055;
    addBox(calibrationRecord, `goal-b-gb18-calibration-record-rule-${index}`, dark,
      0, .030, z, .21, .002, .003);
    addBox(calibrationRecord, `goal-b-gb18-calibration-record-caliper-${index}`, brass,
      [-.06, .035, .075][index]!, .034, z, .022, .006, .012);
  }
  addBox(calibrationRecord, 'goal-b-gb18-calibration-record-retainer', brass, 0, .033, -.088, .20, .012, .016);

  removedPage.position.set(0, 0, 0);
  calibrationRecord.position.set(0, 0, 0);
  (anchors.captainSeatUnderlay as unknown as Group).add(removedPage);
  mounted.push(removedPage);
  (anchors.craterCalibrationRecordSlot as unknown as Group).add(calibrationRecord);
  mounted.push(calibrationRecord);

  function dispose() {
    if (disposed) return;
    disposed = true;
    for (const fixture of mounted) fixture.removeFromParent();
    for (const ownedGeometry of geometries) ownedGeometry.dispose();
    for (const material of materials) material.dispose();
    mounted.length = 0;
  }

  return { removedPage, calibrationRecord, dispose };
}
