/**
 * Q1 capture adapter for the original town tour railway (track, platforms,
 * coasting vehicles and their landing/walk floors). The legacy exporter calls
 * this as a `mount` builder; it is not a runtime mount and grants no ride or
 * authority. The canonical town grid is used so the captured track keeps the
 * exact grade/support it has in the original viewer.
 */
import type { Group } from 'three';
import { createTerrainGrid } from './terrain';
import { createTownRailway } from './town-railway';

export function mountTownRailwayForCapture(owner: Group, _heightAt: (east: number, north: number) => number | undefined) {
  const grid = createTerrainGrid();
  const railway = createTownRailway(grid, () => 0);
  railway.group.name = 'town-tour-railway';
  owner.add(railway.group);
  // The exporter only emits explicit builder collision from owner/userData or
  // controller.group.userData; surface the real platform floors and track boxes.
  owner.userData.colliders = railway.group.userData.colliders;
  owner.userData.floors = railway.group.userData.floors;
  return {
    railway,
    stops: railway.stops,
    boarding: railway.boarding,
    cycleSeconds: railway.cycleSeconds,
    routePoints: railway.route.points.length,
  };
}
