/**
 * Interior-face culling for merged static geometry.
 *
 * A voxel-built town merges many block faces into large meshes; faces that sit
 * between two solid cells can never be seen and only cost vertices, and they
 * defeat the point of merging (draw calls drop but triangles do not). This
 * helper computes that subset from an occupancy predicate so any future block
 * world - buildings, mountains, forests, vehicles - can use the same rule
 * without naming a single model.
 */
export type Cell = readonly [number, number, number];
export type Axis = 0 | 1 | 2;
export type Direction = 1 | -1;

export type FaceRef = Readonly<{cell: Cell; axis: Axis; side: Direction}>;

export type FaceCullResult = Readonly<{
  /** Faces that still have an open neighbor (or a missing one at the border). */
  visible: readonly FaceRef[];
  visibleFaces: number;
  hiddenFaces: number;
  truncated: boolean;
}>;

export type FaceCullOptions = Readonly<{
  /** Safety cap for very large merges; the result reports `truncated`. */
  maxFaces?: number;
}>;

export const FACE_DIRECTIONS: readonly Readonly<{axis: Axis; side: Direction}>[] = Object.freeze([
  {axis: 0, side: -1},
  {axis: 0, side: 1},
  {axis: 1, side: -1},
  {axis: 1, side: 1},
  {axis: 2, side: -1},
  {axis: 2, side: 1},
]);

export function neighborOf(cell: Cell, axis: Axis, side: Direction): Cell {
  const next: [number, number, number] = [cell[0], cell[1], cell[2]];
  next[axis] += side;
  return next;
}

/**
 * A face is hidden only when the cell right behind it is solid. The predicate
 * must answer for the merged region, so a wall at the edge of the merged mesh
 * keeps its outer face.
 */
export function isFaceHidden(cell: Cell, axis: Axis, side: Direction, solid: (cell: Cell) => boolean): boolean {
  return solid(neighborOf(cell, axis, side));
}

export function cullInteriorFaces(cells: Iterable<Cell>, options: FaceCullOptions = {}): FaceCullResult {
  const maxFaces = options.maxFaces ?? 1_000_000;
  const solid = new Set<string>();
  for (const cell of cells) solid.add(`${cell[0]},${cell[1]},${cell[2]}`);
  const isSolid = (cell: Cell): boolean => solid.has(`${cell[0]},${cell[1]},${cell[2]}`);
  const visible: FaceRef[] = [];
  let hiddenFaces = 0;
  let truncated = false;
  outer: for (const cell of solid) {
    const [x, y, z] = cell.split(',').map(Number) as [number, number, number];
    for (const {axis, side} of FACE_DIRECTIONS) {
      if (isSolid(neighborOf([x, y, z], axis, side))) {
        hiddenFaces += 1;
        continue;
      }
      if (visible.length >= maxFaces) {
        truncated = true;
        break outer;
      }
      visible.push({cell: [x, y, z], axis, side});
    }
  }
  return {visible, visibleFaces: visible.length, hiddenFaces, truncated};
}
