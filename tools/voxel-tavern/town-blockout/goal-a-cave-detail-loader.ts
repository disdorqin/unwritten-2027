import { Group, type Object3D } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { GoalACaveDetailTemplates } from './underground-cave-detail-set.js';

export type LoadedGoalACaveDetails = Readonly<{
  templates: GoalACaveDetailTemplates;
  dispose(): void;
}>;

function disposeObjectTree(root: Object3D) {
  const geometries = new Set<{ dispose(): void }>();
  const materials = new Set<{ dispose(): void }>();
  root.traverse((node) => {
    if (!('isMesh' in node) || node.isMesh !== true) return;
    const mesh = node as Object3D & { geometry?: { dispose(): void }; material?: { dispose(): void } | readonly { dispose(): void }[] };
    if (mesh.geometry) geometries.add(mesh.geometry);
    for (const material of Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : []) materials.add(material);
  });
  for (const geometry of geometries) geometry.dispose();
  for (const material of materials) material.dispose();
}

/**
 * Load the two pinned CC0 Kenney source meshes once through the existing Three
 * GLTFLoader adapter. Vite resolves these static URLs into build assets; the
 * loaded source geometries/materials remain owned here until the host unloads.
 */
export async function loadGoalACaveDetailTemplates(): Promise<LoadedGoalACaveDetails> {
  const loader = new GLTFLoader();
  const [cornerAsset, wallAsset] = await Promise.all([
    loader.loadAsync(new URL('../../../assets-source/goal-world/underground/kenney-modular-cave-kit/template-detail.glb', import.meta.url).href),
    loader.loadAsync(new URL('../../../assets-source/goal-world/underground/kenney-modular-cave-kit/template-wall-detail-a.glb', import.meta.url).href),
  ]);
  const corner = cornerAsset.scene ?? new Group();
  const wall = wallAsset.scene ?? new Group();
  let disposed = false;
  return Object.freeze({
    templates: Object.freeze({ corner, wall }),
    dispose() {
      if (disposed) return;
      disposed = true;
      disposeObjectTree(corner);
      disposeObjectTree(wall);
    },
  });
}
