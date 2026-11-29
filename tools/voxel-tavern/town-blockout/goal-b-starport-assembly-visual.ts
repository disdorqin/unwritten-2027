import {
  BoxGeometry, Group, Mesh, MeshStandardMaterial, OctahedronGeometry, Object3D,
  type BufferGeometry, type Material,
} from 'three';
import { createFlightBoosterVisual, createSnowWingVisual } from './flight-equipment-visuals.js';
import type { createGoalBCloudSeaStarport } from './goal-b-cloudsea-starport.js';

type Apron = ReturnType<typeof createGoalBCloudSeaStarport>;

export type GoalBAssemblyPreviewStage = 'staged' | 'wing-installed' | 'booster-installed' | 'assembled';

const stageSet = new Set<GoalBAssemblyPreviewStage>(['staged', 'wing-installed', 'booster-installed', 'assembled']);

/**
 * GB05 render-only assembly mock. Stages are deterministic, repeatable previews;
 * they do not consume items, write permanent state, trigger server events or
 * change the existing aircraft authority contract.
 */
export function createGoalBStarportAssemblyVisual(apron: Apron, initialStage: GoalBAssemblyPreviewStage = 'staged') {
  if (!apron || !apron.group || typeof apron.supportAt !== 'function') {
    throw new TypeError('A sampled Goal-B cloud-sea starport apron is required.');
  }
  if (!stageSet.has(initialStage)) throw new RangeError(`Unknown Goal-B assembly preview stage: ${initialStage}`);
  const assemblyMarker = apron.markers.find(marker => marker.id === 'assembly');
  if (!assemblyMarker) throw new Error('The frozen Goal-B starport assembly marker is missing.');
  const ground = apron.supportAt(assemblyMarker.east, assemblyMarker.north);
  if (ground === undefined) throw new Error('Canonical support is missing beneath the Goal-B assembly preview.');

  const group = new Group();
  group.name = 'goal-b-starport-assembly-visual-only';
  group.userData = { visualOnly: true, collision: false, resourceAuthority: false, persistent: false };
  group.position.set(assemblyMarker.east - apron.center.east, ground, -(assemblyMarker.north - apron.center.north));
  apron.group.add(group);

  const geometries = new Set<BufferGeometry>();
  const materials = new Set<Material>();
  const plateMaterial = new MeshStandardMaterial({ color: 0x46535b, roughness: .82, metalness: .25 });
  const trimMaterial = new MeshStandardMaterial({ color: 0x9f855a, roughness: .7, metalness: .38 });
  materials.add(plateMaterial); materials.add(trimMaterial);
  // Keep the full 3.8 m wing span on its own rack; the narrower modules get
  // separate 1 m pads with a clear gap between all staged footprints.
  const slotX = [-2.35, 0, 1.5] as const;
  const slotWidth = [4.05, 1, 1] as const;
  for (let index = 0; index < slotX.length; index++) {
    const part = ['snow-wing', 'booster', 'navigation-core'][index]!;
    const plate = new Mesh(new BoxGeometry(slotWidth[index]!, .08, .86), plateMaterial);
    geometries.add(plate.geometry);
    plate.name = `goal-b-assembly-slot-${part}`;
    plate.position.set(slotX[index]!, .12, 0);
    group.add(plate);
    const rim = new Mesh(new BoxGeometry(slotWidth[index]! + .06, .025, .92), trimMaterial);
    geometries.add(rim.geometry);
    rim.name = `goal-b-assembly-slot-rim-${part}`;
    rim.position.set(slotX[index]!, .072, 0);
    group.add(rim);
  }

  const wing = createSnowWingVisual();
  const booster = createFlightBoosterVisual();
  wing.group.userData.visualOnly = true;
  booster.group.userData.visualOnly = true;
  group.add(wing.group, booster.group);

  const coreGroup = new Group();
  coreGroup.name = 'goal-b-navigation-core-visual-only';
  coreGroup.userData = { visualOnly: true, collision: false, resourceAuthority: false, persistent: false };
  const coreCrystalGeometry = new OctahedronGeometry(.34, 0);
  const coreFrameGeometry = new BoxGeometry(.72, .12, .72);
  geometries.add(coreCrystalGeometry); geometries.add(coreFrameGeometry);
  const coreCrystalMaterial = new MeshStandardMaterial({
    color: 0x96c7ca, emissive: 0x153436, roughness: .38, metalness: .2, flatShading: true,
  });
  materials.add(coreCrystalMaterial);
  const core = new Mesh(coreCrystalGeometry, coreCrystalMaterial);
  core.name = 'goal-b-navigation-core-crystal';
  core.position.y = .36;
  coreGroup.add(core);
  const coreFrame = new Mesh(coreFrameGeometry, trimMaterial);
  coreFrame.name = 'goal-b-navigation-core-cradle';
  coreFrame.position.y = .08;
  coreGroup.add(coreFrame);
  const coreMount = new Object3D();
  coreMount.name = 'mount:navigationCore';
  coreMount.position.set(0, .3, .2);
  coreGroup.add(coreMount);
  group.add(coreGroup);

  const foundWingMount = wing.group.getObjectByName('mount:boosterBay');
  const foundBoosterMount = booster.group.getObjectByName('mount:wingSocket');
  if (!foundWingMount || !foundBoosterMount) {
    wing.dispose(); booster.dispose();
    throw new Error('Existing snow-wing/booster socket markers are required for the assembly preview.');
  }
  const wingMount = foundWingMount;
  const boosterMount = foundBoosterMount;
  const boosterCoreMount = new Object3D();
  boosterCoreMount.name = 'mount:navigationCore';
  boosterCoreMount.position.set(0, .23, .2);
  booster.group.add(boosterCoreMount);

  let stage: GoalBAssemblyPreviewStage = 'staged';
  let disposed = false;

  function setPreviewStage(next: GoalBAssemblyPreviewStage) {
    if (disposed) throw new Error('Goal-B assembly preview is disposed.');
    if (!stageSet.has(next)) throw new RangeError(`Unknown Goal-B assembly preview stage: ${next}`);
    stage = next;
    // Start with every part independently visible on its own slot.
    group.add(coreGroup);
    coreGroup.position.set(slotX[2], .16, 0);
    wing.group.position.set(slotX[0], .52, 0);
    wing.group.visible = true;
    booster.group.position.set(slotX[1], .43, 0);
    booster.group.visible = next === 'staged' || next === 'wing-installed';
    if (next === 'wing-installed' || next === 'booster-installed' || next === 'assembled') {
      wing.group.position.set(0, .72, 0);
    }
    if (next === 'booster-installed' || next === 'assembled') {
      const target = wingMount.position.clone().add(wing.group.position);
      booster.group.position.copy(target.sub(boosterMount.position));
      booster.group.visible = true;
      // The core stays separately staged until the final preview step.
      coreGroup.position.set(slotX[2], .16, 0);
    }
    if (next === 'assembled') {
      booster.group.add(coreGroup);
      coreGroup.position.copy(boosterCoreMount.position).sub(coreMount.position);
    }
  }

  setPreviewStage(initialStage);

  function dispose() {
    if (disposed) return;
    disposed = true;
    group.removeFromParent();
    wing.dispose();
    booster.dispose();
    for (const geometry of geometries) geometry.dispose();
    for (const material of materials) material.dispose();
    geometries.clear(); materials.clear();
    group.clear();
  }

  return {
    group,
    get stage() { return stage; },
    setPreviewStage,
    parts: Object.freeze(['snow-wing', 'booster', 'navigation-core'] as const),
    dispose,
  };
}
