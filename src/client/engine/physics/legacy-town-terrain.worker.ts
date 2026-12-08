import { sampleTerrainGrid } from '../../../../tools/voxel-tavern/town-blockout/terrain';

// Use the same canonical builder as the synchronous fallback, with ownership
// transferred to the caller instead of cloning the two grid arrays.
const scope = self as unknown as {
  onmessage: ((event: MessageEvent) => void) | null;
  postMessage: (value: unknown, transfer?: Transferable[]) => void;
};
scope.onmessage = ({ data }) => {
  if (data?.type !== 'sample-town-terrain-v1') return;
  try {
    const start = performance.now();
    const { elevation, surfaces } = sampleTerrainGrid();
    scope.postMessage({ type: 'town-terrain-samples-v1', elevation, surfaces,
      computeMs: performance.now() - start }, [elevation.buffer as ArrayBuffer, surfaces.buffer as ArrayBuffer]);
  } catch (error) {
    scope.postMessage({ type: 'town-terrain-error-v1', error: String(error) });
  }
};
