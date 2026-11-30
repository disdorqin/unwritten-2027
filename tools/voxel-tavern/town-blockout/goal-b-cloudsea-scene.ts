import { Group } from 'three';
import { createGoalBCloudSeaBody, type GoalBCloudSeaBodyOptions } from './goal-b-cloudsea-body.js';
import {
  createGoalBCloudSeaSky, type GoalBCloudSeaOptions, type GoalBSkyState,
} from './goal-b-cloudsea-sky.js';
import { createGoalBCloudSeaStarport, type GoalBStarportOptions } from './goal-b-cloudsea-starport.js';
import { createGoalBStarportAssemblyVisual, type GoalBAssemblyPreviewStage } from './goal-b-starport-assembly-visual.js';
import { createGoalBCloudSeaAssemblyActivity } from './goal-b-cloudsea-assembly-activity.js';

export type GoalBCloudSeaSceneOptions = Readonly<{
  /** Frozen 320/670 survey anchor remains host-supplied, never guessed here. */
  center: GoalBStarportOptions['center'];
  /** Canonical Goal-A terrain sampler is the single source for apron support. */
  supportAt: GoalBStarportOptions['supportAt'];
  seed?: number;
  cellsPerSide?: number;
  bodyCellSize?: number;
  initialAssemblyStage?: GoalBAssemblyPreviewStage;
}>;

/**
 * Compose the cloud sea's three atmospheric point sheets, volumetric cloud body,
 * sampled 64 m starport apron and render-only three-part assembly. Everything is
 * still a local visual/physics candidate: this creates no player authority,
 * terrain source, inventory mutation, flight host, or transfer.
 */
export function createGoalBCloudSeaScene(options: GoalBCloudSeaSceneOptions) {
  if (!options || !options.center || typeof options.supportAt !== 'function') {
    throw new TypeError('An explicit frozen starport center and canonical support sampler are required.');
  }
  const skyOptions: GoalBCloudSeaOptions = {
    center: options.center, seed: options.seed, cellsPerSide: options.cellsPerSide,
  };
  const bodyOptions: GoalBCloudSeaBodyOptions = {
    center: options.center, seed: options.seed, cellSize: options.bodyCellSize,
  };
  const sky = createGoalBCloudSeaSky(skyOptions);
  let body: ReturnType<typeof createGoalBCloudSeaBody> | undefined;
  let starport: ReturnType<typeof createGoalBCloudSeaStarport> | undefined;
  let assembly: ReturnType<typeof createGoalBStarportAssemblyVisual> | undefined;
  let assemblyActivity: ReturnType<typeof createGoalBCloudSeaAssemblyActivity> | undefined;
  const group = new Group();
  group.name = 'goal-b-cloudsea-scene-r1';
  group.userData = { roomCandidate: 'cloudsea-starport', authority: false, terrainOwner: 'goal-a' };
  group.add(sky.group);
  try {
    body = createGoalBCloudSeaBody(bodyOptions);
    starport = createGoalBCloudSeaStarport({ center: options.center, supportAt: options.supportAt });
    assembly = createGoalBStarportAssemblyVisual(starport, options.initialAssemblyStage ?? 'staged');
    assemblyActivity=createGoalBCloudSeaAssemblyActivity(starport,stage=>assembly!.setPreviewStage(stage));
    group.add(body.group, starport.group);
    let disposed = false;
    function dispose() {
      if (disposed) return;
      disposed = true;
      assemblyActivity?.dispose();
      assembly?.dispose();
      starport?.dispose();
      body?.dispose();
      sky.dispose();
      group.removeFromParent();
      group.clear();
    }

    return Object.freeze({
      group,
      sky,
      body,
      starport,
      assembly,
      assemblyActivity,
      runway: starport.runway,
      supportAt: starport.supportAt,
      isWalkable: starport.isWalkable,
      update(nowMs: number, state: GoalBSkyState) {
        sky.update(nowMs, state);
        body!.update(nowMs / 1_000);
      },
      setAssemblyStage(stage: GoalBAssemblyPreviewStage) { assembly!.setPreviewStage(stage); },
      dispose,
    });
  } catch (error) {
    assemblyActivity?.dispose();
    assembly?.dispose();
    starport?.dispose();
    body?.dispose();
    sky.dispose();
    group.removeFromParent();
    group.clear();
    throw error;
  }
}
