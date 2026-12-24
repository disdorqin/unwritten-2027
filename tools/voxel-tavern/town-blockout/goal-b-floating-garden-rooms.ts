import type {PerspectiveCamera} from 'three';
import {createGardenObservation,createLocalFlightPractice,buildLocalActivityMarkers,gardenObservationStations,gardenGlideGates} from './goal-b-local-exploration';
import {mountGardenDomeArt} from './goal-b-garden-dome-art';
import {buildGardenWetland} from './goal-b-garden-wetland';
import type {GardenArtKit} from './goal-b-garden-art-kit';
import {buildGardenGroundGroves} from './goal-b-garden-ground-groves';
import {buildGoalBFloatingGardenSky} from './goal-b-floating-garden-sky';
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
  /** Opt-in B-side art layer for the total controller's candidate host. */
  environmentArt?:boolean;
  /** Caller-owned, optional licensed plant kit. */
  gardenArtKit?:GardenArtKit;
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
  let isles:Awaited<ReturnType<typeof buildGoalBFloatingGardenScene>>|undefined;
  let domeGrove:Awaited<ReturnType<typeof buildGardenGroundGroves>>|undefined;
  let islesGrove:Awaited<ReturnType<typeof buildGardenGroundGroves>>|undefined;
  let domeSky:ReturnType<typeof buildGoalBFloatingGardenSky>|undefined;
  let domeArt:ReturnType<typeof mountGardenDomeArt>|undefined;
  let observation:ReturnType<typeof createGardenObservation>|undefined,practice:ReturnType<typeof createLocalFlightPractice>|undefined;
  let observationMarkers:ReturnType<typeof buildLocalActivityMarkers>|undefined,practiceMarkers:ReturnType<typeof buildLocalActivityMarkers>|undefined;
  let domeWetland:ReturnType<typeof buildGardenWetland>|undefined,islesWetland:ReturnType<typeof buildGardenWetland>|undefined;
  try {
    isles = await buildGoalBFloatingGardenScene({
      supportAt: options.isles.supportAt,
      blocked: options.isles.blocked,
      treeBaseUrl: options.treeBaseUrl,
      loader: options.loader,
    });
    const mountedIsles=isles;
    if(options.environmentArt){
      // One owner for the four source LOD prototypes. Release both room
      // instance sets before the original isles tree source.
      domeGrove=await buildGardenGroundGroves({room:'dome',supportAt:options.dome.supportAt,blocked:dome.blocked,route:dome.route,sources:mountedIsles.trees});
      islesGrove=await buildGardenGroundGroves({room:'isles',supportAt:options.isles.supportAt,blocked:mountedIsles.blocked,sources:mountedIsles.trees});
      domeSky=buildGoalBFloatingGardenSky(true);
      dome.group.add(domeGrove.group,domeSky.group);
      mountedIsles.group.add(islesGrove.group);
    }
    if(options.gardenArtKit)domeArt=mountGardenDomeArt(dome,options.gardenArtKit,mountedIsles.trees);
    if(options.environmentArt&&options.gardenArtKit){
      domeWetland=buildGardenWetland({room:'dome',kit:options.gardenArtKit,supportAt:options.dome.supportAt,route:dome.route,blocked:(e,n,y,r,h)=>dome.blocked(e,n,y,r,h)||(domeGrove?.blocked(e,n,y,r,h)??false)});
      islesWetland=buildGardenWetland({room:'isles',kit:options.gardenArtKit,supportAt:options.isles.supportAt,blocked:(e,n,y,r,h)=>mountedIsles.blocked(e,n,y,r,h)||(islesGrove?.blocked(e,n,y,r,h)??false)});
      dome.group.add(domeWetland.group);mountedIsles.group.add(islesWetland.group);
    }
    if(options.environmentArt){
      observation=createGardenObservation(gardenObservationStations(dome.route,dome.anchors));
      practice=createLocalFlightPractice(gardenGlideGates(mountedIsles.islands.launch),true);
      observationMarkers=buildLocalActivityMarkers(observation.stations,[]);practiceMarkers=buildLocalActivityMarkers([],practice.gates);
      dome.group.add(observationMarkers.group);mountedIsles.group.add(practiceMarkers.group);
    }
    const domeScene={...dome,blocked(e:number,n:number,y:number,r=.28,h=1.8){return dome.blocked(e,n,y,r,h)||(domeGrove?.blocked(e,n,y,r,h)??false)||(domeWetland?.blocked(e,n,y,r,h)??false);}};
    const islesScene={...mountedIsles,blocked(e:number,n:number,y:number,r=.28,h=1.8){return mountedIsles.blocked(e,n,y,r,h)||(islesGrove?.blocked(e,n,y,r,h)??false)||(islesWetland?.blocked(e,n,y,r,h)??false);}};
    let disposed = false;
    const rooms = Object.freeze({
      'alien-garden-dome': Object.freeze({
        domainId: domeManifest.domainId, owner: 'B' as const, origin: domeManifest.origin,
        bounds: domeManifest.bounds, group: dome.group, scene: options.environmentArt?domeScene:dome,
        observation,groveCount:domeGrove?.placements.length??0,updateView(camera:PerspectiveCamera){domeSky?.fitCamera(camera);},
      }),
      'alien-garden-isles': Object.freeze({
        domainId: islesManifest.domainId, owner: 'B' as const, origin: islesManifest.origin,
        bounds: islesManifest.bounds, group: mountedIsles.group, scene: options.environmentArt?islesScene:mountedIsles,
        practice,groveCount:islesGrove?.placements.length??0,updateView(camera:PerspectiveCamera){mountedIsles.sky.fitCamera(camera);},
      }),
    });
    return Object.freeze({
      rooms,
      domainIds: Object.freeze([domeManifest.domainId, islesManifest.domainId]),
      sourceBodies:()=>({
       'alien-garden-dome':{props:dome.sourceBounds(),grove:domeGrove?.placements.map(p=>p.bounds)??[],wetland:domeWetland?.blockers??[]},
       'alien-garden-isles':{floating:mountedIsles.islands.sourceGeometry(),returnGate:mountedIsles.pois.sourceReturnGate(),grove:islesGrove?.placements.map(p=>p.bounds)??[],wetland:islesWetland?.blockers??[]},
      }),
      wireEnabled: false as const,
      authority: false as const,
      getRoom(domainId: string) {
        if (disposed) return undefined;
        return rooms[domainId as keyof typeof rooms];
      },
      dispose() {
        if (disposed) return;
        disposed = true;
        observation?.dispose();practice?.dispose();observationMarkers?.dispose();practiceMarkers?.dispose();
        domeWetland?.dispose();islesWetland?.dispose();domeArt?.dispose();domeGrove?.dispose();islesGrove?.dispose();domeSky?.dispose();mountedIsles.dispose();
        dome.dispose();
      },
    });
  } catch (error) {
    observation?.dispose();practice?.dispose();observationMarkers?.dispose();practiceMarkers?.dispose();
    domeWetland?.dispose();islesWetland?.dispose();domeArt?.dispose();domeGrove?.dispose();islesGrove?.dispose();domeSky?.dispose();isles?.dispose();dome.dispose();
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
      treeBaseUrl:options.treeBaseUrl,loader:options.loader,environmentArt:options.environmentArt,gardenArtKit:options.gardenArtKit,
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
