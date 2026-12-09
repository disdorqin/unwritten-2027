import { Vector3 } from 'three';
import type { mountMainSummitWingRack } from '../../../../../tools/voxel-tavern/town-blockout/main-summit-wing-rack';
import type { mountCloudTerraceArt } from '../../../../../tools/voxel-tavern/town-blockout/main-summit-cloud-terrace-art';

type Source = Pick<ReturnType<typeof mountMainSummitWingRack> | ReturnType<typeof mountCloudTerraceArt>, 'group' | 'blocked'>;
type Foot = Readonly<{ east: number; north: number; height: number }>;

/** Forward collision queries to the actual mounted source. The parent of each
 * source is the coordinate frame accepted by its original blocked function. */
export function createQ1SummitSourceProvider(source: Source) {
  return {
    blocked(foot: Foot, radius: number, height: number): boolean | undefined {
      if (![foot.east, foot.north, foot.height, radius, height].every(Number.isFinite) || radius <= 0 || height <= 0) return;
      const parent = source.group.parent;
      if (!parent) return;
      parent.updateWorldMatrix(true, false);
      const matrix = parent.matrixWorld;
      const e = matrix.elements;
      const epsilon = 1e-8;
      // Preserve circular body radius and vertical clearance. Scaled, tilted,
      // reflected or otherwise non-rigid frames need a different provider.
      if (!e.every(Number.isFinite) || Math.abs(e[1]) > epsilon || Math.abs(e[4]) > epsilon ||
          Math.abs(e[6]) > epsilon || Math.abs(e[9]) > epsilon || Math.abs(e[5] - 1) > epsilon ||
          Math.abs(e[3]) > epsilon || Math.abs(e[7]) > epsilon || Math.abs(e[11]) > epsilon || Math.abs(e[15] - 1) > epsilon ||
          Math.abs(e[0] * e[0] + e[2] * e[2] - 1) > epsilon ||
          Math.abs(e[8] * e[8] + e[10] * e[10] - 1) > epsilon ||
          Math.abs(e[0] * e[8] + e[2] * e[10]) > epsilon || matrix.determinant() < 0) return;
      const local = new Vector3(foot.east, foot.height, -foot.north).applyMatrix4(matrix.clone().invert());
      return source.blocked(local.x, -local.z, local.y, radius, height);
    },
  };
}
