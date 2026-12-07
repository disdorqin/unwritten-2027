/** Browser runtime facade. The public application consumes the exact C17
 * selection/provider algorithms, not the Node-only IR comparison package. */
export {createTerrainSelection} from './terrain-selection.ts';
export {createTerrainProvider} from './terrain-provider.ts';
export {hashPatch,stitchEdges} from './patch.ts';
export {sharedNativeEdge} from './native-lod-seam.ts';
export {direction} from './cosmos-core.ts';
export {assertNewSphereScope} from './sphere-scope.ts';
