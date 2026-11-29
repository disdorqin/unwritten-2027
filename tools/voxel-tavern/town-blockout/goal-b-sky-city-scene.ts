import { Color, Scene } from 'three';
import type { AircraftPoint } from '../../../src/shared/aircraft-flight';
import { mountSkyCityHost } from './sky-city-host';
import { createSkyCitySite } from './sky-city-site';
import { skyCityApproachSite } from './sky-city-approach';

export type GoalBSkyCityView = Readonly<
  | { kind: 'ground' | 'summit' | 'city' }
  | { kind: 'aircraft'; feet: AircraftPoint }
>;

/**
 * Build a Goal-B-owned scene candidate by composing the existing surveyed
 * Y750 site and sky-city host. It does not alter viewer routing, presence,
 * transfer authority, or the shared production scene.
 */
export function buildGoalBSkyCityScene() {
  const site = createSkyCitySite(skyCityApproachSite.origin, skyCityApproachSite.yaw);
  const scene = new Scene();
  scene.name = 'goal-b-sky-city-candidate';
  scene.background = new Color('#adc2dd');
  scene.userData = { goalB: true, candidateOnly: true, domain: 'sky-city-Y750', authority: false };
  const host = mountSkyCityHost(scene, site);
  let disposed = false;
  return Object.freeze({
    scene,
    site,
    host,
    update(view: GoalBSkyCityView, seconds: number) {
      if (disposed || !Number.isFinite(seconds)) return;
      host.update(view, seconds);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      host.dispose();
      scene.clear();
    },
  });
}
