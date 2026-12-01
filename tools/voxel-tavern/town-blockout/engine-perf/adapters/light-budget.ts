import type { PerspectiveCamera, PointLight, Scene } from 'three';
import { PointLight as PointLightCtor, Vector3 } from 'three';

/**
 * 3.3 F-F06: hold the number of point lights that reach the renderer at a fixed
 * budget, and keep only the nearest ones.
 *
 * Measured driver of the crater cold turn: the point-light count grows
 * 1 -> 34 -> 46 as district/landmark lights stream in. Every growth epoch
 * changes NUM_POINT_LIGHTS in every material cache key, so the whole scene
 * recompiles (render-internal getProgramInfoLog spikes of 298-663ms).
 *
 * This adapter, opt-in via '?perfLightCap=1':
 *   - keeps a pool of intensity-0 point lights so padding fills unused slots;
 *   - hides the farthest real point lights when the real count exceeds the
 *     budget, so the visible count never grows and the program cache key for
 *     each material stays stable;
 *   - restores every manually hidden light on dispose.
 *
 * Default off, candidate only, no material/geometry touch.
 */

export interface LightBudgetStats {
  readonly enabled: boolean;
  readonly budget: number;
  /** Real point lights found in the scene before culling. */
  readonly real: number;
  /** Real point lights left visible (nearest to the camera). */
  readonly kept: number;
  /** Real point lights hidden by the cap this tick. */
  readonly hidden: number;
  readonly padding: number;
  readonly total: number;
  readonly ticks: number;
}

export interface LightBudget {
  readonly enabled: boolean;
  /** Re-balances culling/padding so the visible total stays at the budget. */
  tick(): void;
  stats(): LightBudgetStats;
  dispose(): void;
}

const POOL_NAME = 'engine-perf-light-budget';
/** Hidden-by-us marker; a light is only restored when it still carries it. */
const CULL_MARK = Symbol('engine-perf-light-cap-hidden');

interface CulledLight extends PointLight {
  [CULL_MARK]?: boolean;
}

const scratch = new Vector3();
const cameraScratch = new Vector3();

function realPointLights(scene: Scene, camera: PerspectiveCamera): PointLight[] {
  const found: PointLight[] = [];
  scene.traverseVisible((object) => {
    if (!(object as { isPointLight?: boolean }).isPointLight) return;
    if (object.name === POOL_NAME) return;
    if (!object.layers.test(camera.layers)) return;
    found.push(object as PointLight);
  });
  return found;
}

export function createLightBudget(
  scene: Scene,
  camera: PerspectiveCamera,
  options: { budget?: number; cull?: boolean } = {},
): LightBudget {
  const budget = Math.max(1, Math.floor(options.budget ?? 34));
  const cull = options.cull ?? true;
  const pool: PointLight[] = [];
  for (let index = 0; index < budget; index += 1) {
    const light = new PointLightCtor(0xffffff, 0, 0, 0);
    light.name = POOL_NAME;
    light.position.set(0, -1000 - index * 2, 0);
    light.castShadow = false;
    light.visible = false;
    scene.add(light);
    pool.push(light);
  }

  let ticks = 0;
  let real = 0;
  let kept = 0;
  let hiddenCount = 0;
  let padding = 0;

  const tick = (): void => {
    ticks += 1;
    const lights = realPointLights(scene, camera);
    real = lights.length;

    if (cull && lights.length > budget) {
      camera.getWorldPosition(cameraScratch);
      const ranked = lights.map((light) => {
        light.getWorldPosition(scratch);
        return { light: light as CulledLight, distance: scratch.distanceToSquared(cameraScratch) };
      });
      ranked.sort((a, b) => a.distance - b.distance);
      kept = budget;
      hiddenCount = ranked.length - budget;
      for (let index = 0; index < ranked.length; index += 1) {
        const entry = ranked[index]!;
        if (index < budget) {
          // A light another system re-showed keeps ownership: unmark, show.
          entry.light[CULL_MARK] = false;
          entry.light.visible = true;
        } else {
          entry.light[CULL_MARK] = true;
          entry.light.visible = false;
        }
      }
    } else {
      kept = lights.length;
      hiddenCount = 0;
    }

    padding = Math.max(0, Math.min(budget, budget - kept));
    for (let index = 0; index < pool.length; index += 1) {
      pool[index]!.visible = index < padding;
    }
  };

  return {
    enabled: true,
    tick,
    stats(): LightBudgetStats {
      return { enabled: true, budget, real, kept, hidden: hiddenCount, padding, total: kept + padding, ticks };
    },
    dispose(): void {
      scene.traverse((object) => {
        const light = object as CulledLight;
        if (light[CULL_MARK]) {
          light[CULL_MARK] = false;
          light.visible = true;
        }
      });
      for (const light of pool) light.removeFromParent();
      pool.length = 0;
    },
  };
}
