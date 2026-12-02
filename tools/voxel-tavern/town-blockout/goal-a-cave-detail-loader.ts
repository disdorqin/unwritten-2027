import { Group, LoadingManager, Texture, type Object3D } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { GoalACaveDetailTemplates } from './underground-cave-detail-set.js';

export type LoadedGoalACaveDetails = Readonly<{
  templates: GoalACaveDetailTemplates;
  dispose(): void;
}>;

function disposeObjectTree(root: Object3D) {
  const geometries = new Set<{ dispose(): void }>();
  const materials = new Set<{ dispose(): void }>();
  const textures = new Set<Texture>();
  root.traverse((node) => {
    if (!('isMesh' in node) || node.isMesh !== true) return;
    const mesh = node as Object3D & { geometry?: { dispose(): void }; material?: { dispose(): void } | readonly { dispose(): void }[] };
    if (mesh.geometry) geometries.add(mesh.geometry);
    for (const material of Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : []) materials.add(material);
  });
  for (const geometry of geometries) geometry.dispose();
  for (const material of materials) {
    for (const value of Object.values(material)) if (value instanceof Texture) textures.add(value);
    material.dispose();
  }
  for (const texture of textures) texture.dispose();
}

/**
 * Load the two pinned CC0 Kenney source meshes once through the existing Three
 * GLTFLoader adapter. Vite resolves these static URLs into build assets; the
 * loaded source geometries/materials remain owned here until the host unloads.
 */
export async function loadGoalACaveDetailTemplates(): Promise<LoadedGoalACaveDetails> {
  // GLB external images are not rewritten by Vite's asset hashing.
  const colormap = new URL('../../../assets-source/goal-world/underground/kenney-modular-cave-kit/Textures/colormap.png', import.meta.url).href;
  const manager = new LoadingManager().setURLModifier(url => /(?:^|\/)Textures\/colormap\.png(?:\?.*)?$/.test(url) ? colormap : url);
  const loader = new GLTFLoader(manager);
  const [cornerResult, wallResult] = await Promise.allSettled([
    loader.loadAsync(new URL('../../../assets-source/goal-world/underground/kenney-modular-cave-kit/template-detail.glb', import.meta.url).href),
    loader.loadAsync(new URL('../../../assets-source/goal-world/underground/kenney-modular-cave-kit/template-wall-detail-a.glb', import.meta.url).href),
  ]);
  if (cornerResult.status === 'rejected' || wallResult.status === 'rejected') {
    for (const result of [cornerResult, wallResult]) if (result.status === 'fulfilled') disposeObjectTree(result.value.scene);
    throw new Error('Goal-A cave detail source load incomplete');
  }
  const corner = cornerResult.value.scene ?? new Group();
  const wall = wallResult.value.scene ?? new Group();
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
