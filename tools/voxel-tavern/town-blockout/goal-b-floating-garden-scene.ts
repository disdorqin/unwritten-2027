import { Group } from 'three';
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import {
  buildFloatingGardenIsles, loadFloatingGardenTreeAssets,
} from './alien-world/geometry/floating-garden-isles.js';
import type { GardenTerrainSupport } from './alien-world/geometry/floating-garden-isles.js';
import { buildGoalBFloatingGardenPois } from './goal-b-floating-garden-pois.js';
import { buildGoalBFloatingGardenSky } from './goal-b-floating-garden-sky.js';

export type GoalBFloatingGardenSceneOptions = Readonly<{
  /** Injected canonical Goal-A support and collision; this module owns no terrain. */
  supportAt: GardenTerrainSupport;
  blocked: (east: number, north: number, feet: number, radius: number, bodyHeight: number) => boolean;
  treeBaseUrl?: string;
  loader?: GLTFLoader;
}>;

/**
 * Compose the frozen 512 m floating-isles room from its independently owned
 * island surface, injected ground support, visible POIs, and licensed tree LODs.
 * It remains a local scene candidate; it creates no room, transfer, or authority.
 */
export async function buildGoalBFloatingGardenScene(options: GoalBFloatingGardenSceneOptions) {
  if (!options || typeof options.supportAt !== 'function' || typeof options.blocked !== 'function') {
    throw new TypeError('Canonical supportAt and blocked callbacks are required for the floating-garden scene.');
  }
  const islands = buildFloatingGardenIsles({ terrainSupport: options.supportAt });
  const sky = buildGoalBFloatingGardenSky(true);
  let pois: ReturnType<typeof buildGoalBFloatingGardenPois> | undefined;
  const group = new Group();
  group.name = 'goal-b-floating-garden-scene-r1';
  group.userData = { roomCandidate: 'alien-garden-isles', terrainOwner: 'goal-a', authority: false };
  group.add(sky.group);
  group.add(islands.group);

  try {
    pois = buildGoalBFloatingGardenPois({
      supportAt: options.supportAt,
      blocked: options.blocked,
      islandSupportAt: (east, north, feet) => islands.surfaceAt(east, north, feet)?.height,
      islandBlocked: (east, north, feet, radius, bodyHeight) => islands.blocked(east, north, feet, bodyHeight, radius),
    });
    group.add(pois.group);
    const trees = await loadFloatingGardenTreeAssets(
      islands.group, options.treeBaseUrl, options.loader,
    );
    let disposed = false;
    function dispose() {
      if (disposed) return;
      disposed = true;
      pois?.dispose();
      sky.dispose();
      islands.dispose();
      group.removeFromParent();
      group.clear();
    }

    return Object.freeze({
      group,
      sky,
      islands,
      pois,
      trees,
      supportHeightAt(east: number, north: number) {
        const islandSupport = islands.supportAt(east, north);
        if (islandSupport) return islandSupport.height;
        const height = options.supportAt(east, north);
        return height !== undefined && Number.isFinite(height) ? height : undefined;
      },
      /** Terrain-only floor for gliding; elevated island/stair support is still used for takeoff and checks. */
      landingHeightAt(east: number, north: number) {
        const height = options.supportAt(east, north);
        return height !== undefined && Number.isFinite(height) ? height : undefined;
      },
      surfaceAt(east: number, north: number, feet: number) {
        const floating = islands.surfaceAt(east, north, feet);
        if (floating) return floating;
        const height = options.supportAt(east, north);
        if (height === undefined || !Number.isFinite(height) || Math.abs(height - feet) > .55) return undefined;
        return Object.freeze({ height, kind: 'canonical-ground' as const });
      },
      blocked(east: number, north: number, feet: number, radius = .28, bodyHeight = 1.8) {
        if (![east, north, feet, radius, bodyHeight].every(Number.isFinite) || radius < 0 || bodyHeight <= 0) return true;
        return islands.blocked(east, north, feet, bodyHeight, radius) ||
          pois!.blocked(east, north, feet, radius, bodyHeight);
      },
      dispose,
    });
  } catch (error) {
    pois?.dispose();
    sky.dispose();
    islands.dispose();
    group.removeFromParent();
    group.clear();
    throw error;
  }
}
