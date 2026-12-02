import {
  createGoalBWeiyangMainRingWithKenneyAssets,
  type WeiyangRingOptions,
  type WeiyangDeckId,
  type WeiyangPassengerFoot,
} from './goal-b-weiyang-main-ring.js';
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { Texture } from 'three';
import { createGoalBWeiyangCanonCabins } from './goal-b-weiyang-canon-cabins.js';
import { createGoalBWeiyangExpeditionPort } from './goal-b-weiyang-expedition-port.js';
import { createGoalBWeiyangLifeBand } from './goal-b-weiyang-life-band.js';
import { createGoalBWeiyangDeckZones } from './goal-b-weiyang-deck-zones.js';
import { createGoalBWeiyangLifeBandActivities } from './goal-b-weiyang-life-band-activities.js';
import { createGoalBWeiyangNavigationActivity } from './goal-b-weiyang-navigation-activity.js';
import { createGoalBWeiyangEquipmentDiagnosticActivity } from './goal-b-weiyang-equipment-diagnostic-activity.js';
import {mountWeiyangFinalArt} from './goal-b-weiyang-final-art';
import type {WeiyangArtKit} from './goal-b-weiyang-art-kit.js';

export type GoalBWeiyangSceneOptions = Readonly<{
  ring?: WeiyangRingOptions;
  kitBaseUrl?: string;
  loader?: GLTFLoader;
  /** Caller-owned space panorama for the bridge window; scene disposal leaves it untouched. */
  windowSkyTexture?: Texture;
  /** Caller-owned art assets; opt in only after sample review. */
  artKit?:WeiyangArtKit;
}>;

/**
 * Ready-to-mount Goal-B hub candidate: the three-deck 80 m ring, four licensed
 * Kenney GLB modules, five frozen cabin ports, and the cabin-detail pass. The
 * returned support methods remain local candidates; no room/presence/transfer,
 * event, phone, or story authority is added.
 */
export async function createGoalBWeiyangScene(options: GoalBWeiyangSceneOptions = {}) {
  const ring = await createGoalBWeiyangMainRingWithKenneyAssets(
    {...options.ring,bridgeOuterVisualClearance:!!options.artKit}, options.kitBaseUrl, options.loader,
  );
  let lifeBandActivities:ReturnType<typeof createGoalBWeiyangLifeBandActivities>|undefined;
  let navigationActivity:ReturnType<typeof createGoalBWeiyangNavigationActivity>|undefined;
  let diagnosticActivity:ReturnType<typeof createGoalBWeiyangEquipmentDiagnosticActivity>|undefined;
  try {
    const cabins = createGoalBWeiyangCanonCabins(ring, options.windowSkyTexture,options.artKit);
    navigationActivity=createGoalBWeiyangNavigationActivity(cabins);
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
    const lifeArt=options.artKit?mountWeiyangFinalArt(options.artKit,[],lifeBand.group):undefined;
    lifeBandActivities=createGoalBWeiyangLifeBandActivities(lifeBand);
    diagnosticActivity=createGoalBWeiyangEquipmentDiagnosticActivity(lifeBand);
    const deckZones = createGoalBWeiyangDeckZones({
      center: ring.center,
      outerRadius: ring.outerRadius,
      deckHeights: {
        lower: ring.decks.lower.height,
        middle: ring.decks.middle.height,
        upper: ring.decks.upper.height,
      },
    });
    // These independent scene builders author their roots in world E/N space.
    // Convert once to the ring-local frame before parenting; their support
    // queries and immutable anchors deliberately remain in world coordinates.
    for (const component of [expeditionPort, lifeBand, deckZones]) {
      component.group.position.sub(ring.group.position);
      ring.group.add(component.group);
    }
    let disposed = false;
    // Candidate movement consumes the authored components in their common
    // world frame. It cannot switch decks, open gates, or create a domain.
    function walkableAt(east: number, north: number, deck: WeiyangDeckId, radius = .28) {
      if (disposed || ![east, north, radius].every(Number.isFinite) || radius < 0 || !ring.decks[deck]) return false;
      const height = ring.decks[deck].height;
      if (ring.blockedAt(east, north, height, radius)) return false;
      if (ring.floorHeightAt(east, north, deck) === height && ring.isWalkable(east, north, deck, radius)) return true;
      if (cabins.cabins.some(c => c.port.deck === deck && cabins.floorHeightAt(east, north, c.id) === height && cabins.isWalkable(east, north, c.id, radius))) return true;
      if (deck === 'middle' && lifeBand.floorHeightAt(east, north) === height && lifeBand.isWalkable(east, north, radius) && !lifeBand.blockedAt(east, north, height, radius)) return true;
      if (deck === 'middle' && expeditionPort.floorHeightAt(east, north) === height && expeditionPort.isWalkable(east, north, radius) && !expeditionPort.blockedAt(east, north, height, radius)) return true;
      return deckZones.floorHeightAt(east, north, deck) === height && deckZones.isWalkable(east, north, deck, radius) && !deckZones.blockedAt(east, north, height, deck, radius);
    }
    function step(foot: WeiyangPassengerFoot, east: number, north: number, deck: WeiyangDeckId, radius = .28): WeiyangPassengerFoot | undefined {
      if (disposed || !ring.decks[deck] || ![foot.east, foot.north, foot.height, east, north, radius].every(Number.isFinite) || radius < 0 || Math.abs(foot.height-ring.decks[deck].height) > .08 ) return undefined;
      // The rider is locked by the server receipt. Other players may walk
      // the ship, but cannot enter the occupied car or its sill.
      if(ring.elevatorSnapshot().passengerBoarded&&Math.hypot(east-ring.center.east,north-ring.center.north)<2.43)return undefined;
      const distance = Math.hypot(east-foot.east, north-foot.north);
      if (distance > .35 || !walkableAt(foot.east, foot.north, deck, radius)) return undefined;
      const count = Math.max(1, Math.ceil(distance/.04));
      for (let i=1; i<=count; i++) if (!walkableAt(foot.east+(east-foot.east)*i/count, foot.north+(north-foot.north)*i/count, deck, radius)) return undefined;
      return {east, north, height:ring.decks[deck].height};
    }
    // The original docking cabin, not the expedition console or town spawn,
    // is the S-1 airlock arrival/return anchor. Stand 1.2m inside its
    // certified physical doorway and face the ring.
    function dockingApproach(){
      const port=cabins.cabins.find(c=>c.id==='docking')?.port;if(!port)return;
      const yaw=port.yaw+Math.PI;
      const p={east:port.east-Math.sin(yaw)*1.2,north:port.north+Math.cos(yaw)*1.2,height:port.height};
      return walkableAt(p.east,p.north,port.deck)?p:undefined;
    }
    function atDockingApproach(p:WeiyangPassengerFoot){
      const a=dockingApproach();
      return !!a&&[p.east,p.north,p.height].every(Number.isFinite)&&Math.abs(p.height-a.height)<=.025&&
       Math.hypot(p.east-a.east,p.north-a.north)<=1.2&&walkableAt(p.east,p.north,'middle');
    }
    function dispose() {
      if (disposed) return;
      disposed = true;
      expeditionPort.dispose();
      lifeBandActivities?.dispose();
      navigationActivity?.dispose();
      diagnosticActivity?.dispose();
      lifeArt?.dispose();lifeBand.dispose();
      deckZones.dispose();
      cabins.dispose();
      ring.dispose();
    }
    return Object.freeze({
      group: ring.group,
      ring,
      cabins,
      expeditionPort,
      lifeBand,
      lifeBandActivities,
      navigationActivity,
      diagnosticActivity,
      deckZones,
      decks: ring.decks,
      ports: cabins.cabins,
      walkableAt,
      step,dockingApproach,atDockingApproach,
      ringFloorHeightAt: ring.floorHeightAt,
      ringIsWalkable: ring.isWalkable,
      cabinFloorHeightAt: cabins.floorHeightAt,
      cabinIsWalkable: cabins.isWalkable,
      expeditionFloorHeightAt: expeditionPort.floorHeightAt,
      expeditionIsWalkable: expeditionPort.isWalkable,
      expeditionBlockedAt: expeditionPort.blockedAt,
      setExpeditionGatePresentation: expeditionPort.setGatePresentation,
      selectExpeditionTargetDomain: expeditionPort.selectTargetDomain,
      clearExpeditionTargetSelection: expeditionPort.clearTargetSelection,
      getSelectedExpeditionTargetDomain: expeditionPort.getSelectedTargetDomain,
      lifeBandFloorHeightAt: lifeBand.floorHeightAt,
      lifeBandIsWalkable: lifeBand.isWalkable,
      lifeBandBlockedAt: lifeBand.blockedAt,
      deckZoneFloorHeightAt: deckZones.floorHeightAt,
      deckZoneIsWalkable: deckZones.isWalkable,
      deckZoneBlockedAt: deckZones.blockedAt,
      dispose,
    });
  } catch (error) {
    lifeBandActivities?.dispose();
    navigationActivity?.dispose();
    diagnosticActivity?.dispose();
    ring.dispose();
    throw error;
  }
}
