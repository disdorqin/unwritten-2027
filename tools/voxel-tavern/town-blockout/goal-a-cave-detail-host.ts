import { Group } from 'three';
import {
  GOAL_A_CAVE_DETAIL_LAYERS,
  mountGoalACaveDetailLayers,
  type CaveDetailPose,
  type GoalACaveDetailLayer,
  type GoalACaveDetailTemplates,
} from './underground-cave-detail-set.js';

type LayerTarget = Readonly<{ target: Group; pose: CaveDetailPose }>;

/**
 * Incremental lifecycle bridge from the certified underground host roots to
 * the four-layer visual-only Kenney dressing set. A layer can appear later
 * (the deep C2 domains are registered on demand); the set mounts only after
 * all four real roots are present. Replacing/unregistering a root first
 * detaches the previous set, and never disposes the shared GLB templates.
 */
export function createGoalACaveDetailHost() {
  const targets = new Map<GoalACaveDetailLayer, LayerTarget>();
  let templates: GoalACaveDetailTemplates | undefined;
  const mounted = new Map<GoalACaveDetailLayer, Extract<ReturnType<typeof mountGoalACaveDetailLayers>, { kind: 'ready' }>>();
  let disposed = false;

  function unmount(layer: GoalACaveDetailLayer) {
    mounted.get(layer)?.dispose();
    mounted.delete(layer);
  }

  function mount(layer: GoalACaveDetailLayer) {
    unmount(layer);
    const entry = targets.get(layer);
    if (disposed || !templates || !entry) return;
    const result = mountGoalACaveDetailLayers([{ layer, ...entry }], templates);
    if (result.kind === 'ready') mounted.set(layer, result);
  }

  function remountAll() {
    for (const { id } of GOAL_A_CAVE_DETAIL_LAYERS) mount(id);
  }

  return Object.freeze({
    setTemplates(next: GoalACaveDetailTemplates) {
      if (disposed) return false;
      if (!(next.corner instanceof Group) && !next.corner.isObject3D) return false;
      if (!(next.wall instanceof Group) && !next.wall.isObject3D) return false;
      templates = next;
      remountAll();
      return true;
    },
    register(layer: GoalACaveDetailLayer, target: Group, pose: CaveDetailPose) {
      if (disposed || !GOAL_A_CAVE_DETAIL_LAYERS.some((entry) => entry.id === layer) || !(target instanceof Group)) return () => undefined;
      const previous = targets.get(layer);
      if (previous?.target === target) return () => undefined;
      targets.set(layer, { target, pose });
      mount(layer);
      let active = true;
      return () => {
        if (!active) return;
        active = false;
        if (targets.get(layer)?.target !== target) return;
        targets.delete(layer);
        unmount(layer);
      };
    },
    status() {
      return Object.freeze({
        kind: disposed ? 'disposed' as const : mounted.size > 0 ? 'ready' as const : 'awaiting-layers' as const,
        registeredLayers: Object.freeze(GOAL_A_CAVE_DETAIL_LAYERS.filter(({ id }) => targets.has(id)).map(({ id }) => id)),
        mountedLayers: Object.freeze(GOAL_A_CAVE_DETAIL_LAYERS.filter(({ id }) => mounted.has(id)).map(({ id }) => id)),
        visualMeshCount: [...mounted.values()].reduce((count, result) => count + result.visualMeshCount, 0),
      });
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const layer of mounted.keys()) mounted.get(layer)?.dispose();
      mounted.clear();
      targets.clear();
      templates = undefined;
    },
  });
}
