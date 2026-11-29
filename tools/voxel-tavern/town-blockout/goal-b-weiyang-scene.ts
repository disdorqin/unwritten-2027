import {
  createGoalBWeiyangMainRingWithKenneyAssets,
  type WeiyangRingOptions,
} from './goal-b-weiyang-main-ring.js';
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createGoalBWeiyangCanonCabins } from './goal-b-weiyang-canon-cabins.js';
import { createGoalBWeiyangExpeditionPort } from './goal-b-weiyang-expedition-port.js';
import { createGoalBWeiyangLifeBand } from './goal-b-weiyang-life-band.js';

export type GoalBWeiyangSceneOptions = Readonly<{
  ring?: WeiyangRingOptions;
  kitBaseUrl?: string;
  loader?: GLTFLoader;
}>;

/**
 * Ready-to-mount Goal-B hub candidate: the three-deck 80 m ring, four licensed
 * Kenney GLB modules, five frozen cabin ports, and the cabin-detail pass. The
 * returned support methods remain local candidates; no room/presence/transfer,
 * event, phone, or story authority is added.
 */
export async function createGoalBWeiyangScene(options: GoalBWeiyangSceneOptions = {}) {
  const ring = await createGoalBWeiyangMainRingWithKenneyAssets(
    options.ring, options.kitBaseUrl, options.loader,
  );
  try {
    const cabins = createGoalBWeiyangCanonCabins(ring);
    const expeditionPort = createGoalBWeiyangExpeditionPort({
      east: ring.center.east,
      north: ring.center.north - ring.outerRadius + 2,
      height: ring.decks.middle.height,
    });
    const lifeBand = createGoalBWeiyangLifeBand({
      attach: {
        east: ring.center.east + ring.outerRadius,
        north: ring.center.north,
        height: ring.decks.middle.height,
      },
      yaw: Math.PI / 2,
    });
    ring.group.add(expeditionPort.group);
    ring.group.add(lifeBand.group);
    let disposed = false;
    function dispose() {
      if (disposed) return;
      disposed = true;
      expeditionPort.dispose();
      lifeBand.dispose();
      cabins.dispose();
      ring.dispose();
    }
    return Object.freeze({
      group: ring.group,
      ring,
      cabins,
      expeditionPort,
      lifeBand,
      decks: ring.decks,
      ports: cabins.cabins,
      ringFloorHeightAt: ring.floorHeightAt,
      ringIsWalkable: ring.isWalkable,
      cabinFloorHeightAt: cabins.floorHeightAt,
      cabinIsWalkable: cabins.isWalkable,
      expeditionFloorHeightAt: expeditionPort.floorHeightAt,
      expeditionIsWalkable: expeditionPort.isWalkable,
      expeditionBlockedAt: expeditionPort.blockedAt,
      setExpeditionGatePresentation: expeditionPort.setGatePresentation,
      lifeBandFloorHeightAt: lifeBand.floorHeightAt,
      lifeBandIsWalkable: lifeBand.isWalkable,
      lifeBandBlockedAt: lifeBand.blockedAt,
      dispose,
    });
  } catch (error) {
    ring.dispose();
    throw error;
  }
}
