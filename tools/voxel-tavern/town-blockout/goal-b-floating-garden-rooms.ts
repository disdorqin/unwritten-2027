import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { GardenTerrainSupport } from './alien-world/geometry/floating-garden-isles.js';
import { buildGoalBFloatingGardenDome } from './goal-b-floating-garden-dome.js';
import { buildGoalBFloatingGardenScene } from './goal-b-floating-garden-scene.js';
import { getGoalBExpeditionManifest } from './goal-b-expedition-manifest.js';
import { buildGoalBFloatingGardenTerrain } from './goal-b-floating-garden-terrain.js';

export type GoalBFloatingGardenRoomInput = Readonly<{
  /** Room-local canonical support. The owner supplies one sampler per domain. */
  supportAt: GardenTerrainSupport;
  blocked: (east: number, north: number, feet: number, radius: number, bodyHeight: number) => boolean;
}>;

export type GoalBFloatingGardenRoomsOptions = Readonly<{
  dome: GoalBFloatingGardenRoomInput;
  isles: GoalBFloatingGardenRoomInput;
  treeBaseUrl?: string;
  loader?: GLTFLoader;
}>;

/**
 * Load the two B-owned 512 m floating-garden destinations as separate room
 * candidates. They intentionally do not share coordinates, terrain, support,
 * room authority, presence, or transfer behavior.
 */
export async function buildGoalBFloatingGardenRooms(options: GoalBFloatingGardenRoomsOptions) {
  if (!options?.dome || !options?.isles ||
      typeof options.dome.supportAt !== 'function' || typeof options.dome.blocked !== 'function' ||
      typeof options.isles.supportAt !== 'function' || typeof options.isles.blocked !== 'function') {
    throw new TypeError('Separate canonical supportAt and blocked callbacks are required for both floating-garden rooms.');
  }
  const domeManifest = getGoalBExpeditionManifest('alien-garden-dome')!;
  const islesManifest = getGoalBExpeditionManifest('alien-garden-isles')!;
  if (domeManifest.owner !== 'B' || islesManifest.owner !== 'B' ||
      domeManifest.bounds.width !== 512 || islesManifest.bounds.width !== 512 ||
      domeManifest.wireEnabled || islesManifest.wireEnabled) {
    throw new Error('Floating-garden room manifests no longer match the frozen B candidate contract.');
  }

  const dome = buildGoalBFloatingGardenDome(options.dome);
  try {
    const isles = await buildGoalBFloatingGardenScene({
      supportAt: options.isles.supportAt,
      blocked: options.isles.blocked,
      treeBaseUrl: options.treeBaseUrl,
      loader: options.loader,
    });
    let disposed = false;
    const rooms = Object.freeze({
      'alien-garden-dome': Object.freeze({
        domainId: domeManifest.domainId, owner: 'B' as const, origin: domeManifest.origin,
        bounds: domeManifest.bounds, group: dome.group, scene: dome,
      }),
      'alien-garden-isles': Object.freeze({
        domainId: islesManifest.domainId, owner: 'B' as const, origin: islesManifest.origin,
        bounds: islesManifest.bounds, group: isles.group, scene: isles,
      }),
    });
    return Object.freeze({
      rooms,
      domainIds: Object.freeze([domeManifest.domainId, islesManifest.domainId]),
      wireEnabled: false as const,
      authority: false as const,
      getRoom(domainId: string) {
        if (disposed) return undefined;
        return rooms[domainId as keyof typeof rooms];
      },
      dispose() {
        if (disposed) return;
        disposed = true;
        isles.dispose();
        dome.dispose();
      },
    });
  } catch (error) {
    dome.dispose();
    throw error;
  }
}

/** Production-shaped B candidate using only the exact accepted GA21 leaf.
 * Kept separate from explicit flat unit fixtures so tests cannot be mistaken
 * for terrain acceptance. Both rendered ground and support query share the
 * same 2 m canonical triangles and fixed per-domain origin. */
export async function buildGoalBFloatingGardenSharedTerrainRooms(options: Omit<GoalBFloatingGardenRoomsOptions,'dome'|'isles'> = {}) {
  const domeTerrain=buildGoalBFloatingGardenTerrain('alien-garden-dome');
  let islesTerrain:ReturnType<typeof buildGoalBFloatingGardenTerrain>|undefined;
  let rooms:Awaited<ReturnType<typeof buildGoalBFloatingGardenRooms>>|undefined;
  try{
    islesTerrain=buildGoalBFloatingGardenTerrain('alien-garden-isles');
    rooms=await buildGoalBFloatingGardenRooms({
      dome:{supportAt:domeTerrain.supportAt,blocked:domeTerrain.blocked},
      isles:{supportAt:islesTerrain.supportAt,blocked:islesTerrain.blocked},
      treeBaseUrl:options.treeBaseUrl,loader:options.loader,
    });
    const dome=rooms.getRoom('alien-garden-dome')!;
    const isles=rooms.getRoom('alien-garden-isles')!;
    dome.group.add(domeTerrain.group);
    isles.group.add(islesTerrain.group);
    let disposed=false;
    return Object.freeze({
      ...rooms,
      terrain:Object.freeze({'alien-garden-dome':domeTerrain,'alien-garden-isles':islesTerrain}),
      dispose(){
        if(disposed)return;disposed=true;
        rooms!.dispose();domeTerrain.dispose();islesTerrain!.dispose();
      },
    });
  }catch(error){
    rooms?.dispose();domeTerrain.dispose();islesTerrain?.dispose();throw error;
  }
}
