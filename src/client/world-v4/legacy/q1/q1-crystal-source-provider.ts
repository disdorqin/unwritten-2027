import { crystalLocal, crystalRoutePassage } from '../../../../../tools/voxel-tavern/town-blockout/town-c-r30-crystal-support';
import type { mountR30CrystalSideArt } from '../../../../../tools/voxel-tavern/town-blockout/town-c-r30-crystal-side-art';
import type { mountR30CrystalVestibule } from '../../../../../tools/voxel-tavern/town-blockout/town-c-r30-crystal-vestibule';
import type { CrystalCavernFrame, CrystalCavernPoint } from '../../../../../tools/voxel-tavern/town-blockout/underground-crystal-cavern';

/** Candidate adapter for three actual mounted source components. Host admission,
 * other obstacles, player state and transitions remain the host's responsibility. */
export function createQ1CrystalSourceProvider(options: Readonly<{
  frame: CrystalCavernFrame;
  sideArt: ReturnType<typeof mountR30CrystalSideArt>;
  vestibule: ReturnType<typeof mountR30CrystalVestibule>;
}>) {
  const { frame, sideArt, vestibule } = options;
  if (![frame.east, frame.north, frame.height, frame.yaw].every(Number.isFinite)) {
    throw new Error('Invalid crystal frame');
  }
  return {
    passageAt(point: CrystalCavernPoint, radius: number, height: number) {
      if (![point.east, point.north, point.height, radius, height].every(Number.isFinite) || radius <= 0 || height <= 0) return;
      const local = crystalLocal(frame, point);
      const passage = crystalRoutePassage(local.east, local.north, radius, height);
      if (!passage || sideArt.blocks(local.east, local.north, passage.floor, radius, height) ||
          vestibule.blocks(local.east, local.north, passage.floor, radius, height)) return;
      return { ...passage, floor: passage.floor + frame.height };
    },
  };
}
