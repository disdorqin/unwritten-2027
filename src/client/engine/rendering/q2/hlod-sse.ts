export interface HlodStateInput {
  sse: number;
  current: 'parent' | 'children';
  parentReady: boolean;
  childrenReady: boolean;
  refineAbove?: number;
  coarsenBelow?: number;
}

export type HlodDecision = 'parent' | 'children' | 'hold';

export function screenSpaceError(worldError: number, distance: number, fovY: number, viewportHeight: number): number {
  if (![worldError, distance, fovY, viewportHeight].every(Number.isFinite)) return Number.POSITIVE_INFINITY;
  if (worldError < 0 || distance <= 0 || viewportHeight <= 0 || fovY <= 0 || fovY >= Math.PI) return Number.POSITIVE_INFINITY;
  return worldError * viewportHeight / (2 * distance * Math.tan(fovY / 2));
}

export function decideHlod(input: HlodStateInput): HlodDecision {
  const refineAbove = input.refineAbove ?? 3;
  const coarsenBelow = input.coarsenBelow ?? 2;
  if (!Number.isFinite(input.sse) || input.sse < 0 || !Number.isFinite(refineAbove) || !Number.isFinite(coarsenBelow)
    || refineAbove < coarsenBelow) return 'hold';
  if (input.current === 'parent') {
    if (input.sse <= refineAbove) return 'parent';
    return input.childrenReady ? 'children' : 'hold';
  }
  if (input.sse >= coarsenBelow) return 'children';
  return input.parentReady ? 'parent' : 'hold';
}

export interface HlodVisibilitySample {
  id: string;
  distance: number;
  sse: number;
  parentReady: boolean;
  childrenReady: boolean;
  decision: HlodDecision;
}

export function visibilitySample(id: string, distance: number, worldError: number, fovY: number, viewportHeight: number, parentReady: boolean, childrenReady: boolean, current: 'parent' | 'children' = 'parent'): HlodVisibilitySample {
  const sse = screenSpaceError(worldError, distance, fovY, viewportHeight);
  return { id, distance, sse, parentReady, childrenReady, decision: decideHlod({ sse, current, parentReady, childrenReady }) };
}

/** Far-to-near visual groups from the asset manifest. Members are mesh instances or visual-only proxies. */
export interface VisualLodLevel {
  worldError: number;
  members: readonly { visible: boolean }[];
  /** All geometry, textures and programs for this level have crossed the host draw-ready boundary. */
  drawReady: () => boolean;
}

export interface VisualLodView {
  distance: number;
  verticalFovRadians: number;
  viewportHeight: number;
  /** A host-proven potentially-visible room set (including visible through portals/windows). Null keeps rooms visible. */
  visibleRooms: ReadonlySet<string> | null;
}

/** One synchronous visibility commit on the host's pre-render boundary. No entity or collision state changes. */
export function createVisualLod(levels: readonly VisualLodLevel[], initial: number, room: string | null) {
  if (!Number.isInteger(initial) || !levels[initial]) throw new RangeError('missing initial LOD');
  const originals = new Map<VisualLodLevel['members'][number], boolean>();
  let previousError = Number.POSITIVE_INFINITY;
  for (const level of levels) {
    if (!level.members.length || !Number.isFinite(level.worldError) || level.worldError < 0 || level.worldError > previousError) {
      throw new RangeError('invalid ordered visual LOD levels');
    }
    previousError = level.worldError;
    for (const member of level.members) {
      if (originals.has(member)) throw new Error('visual cannot belong to multiple LOD levels');
      originals.set(member, member.visible);
    }
  }
  if (!levels[initial].drawReady()) throw new Error('initial LOD is not draw-ready');
  let active = initial;
  let shown = true;
  let disposed = false;
  const set = (index: number, visible: boolean) => {
    for (const member of levels[index].members) member.visible = visible;
  };
  levels.forEach((_, index) => set(index, index === initial));

  function update(view: VisualLodView) {
    if (disposed) throw new Error('released visual LOD');
    let visible = room === null || view.visibleRooms === null || view.visibleRooms.has(room);
    let next = active;
    const error = (index: number) => screenSpaceError(levels[index].worldError,
      view.distance === 0 ? Number.EPSILON : view.distance, view.verticalFovRadians, view.viewportHeight);
    if (visible && Number.isFinite(error(active))) {
      let target = active;
      while (target + 1 < levels.length && error(target) > 3) target++;
      while (target > 0 && error(target - 1) < 2) target--;
      // Prefer the requested level, then the closest ready intermediate in its direction.
      for (let i = target; i !== active; i += Math.sign(active - target)) {
        if (levels[i].drawReady()) { next = i; break; }
      }
    }
    // A previously culled room can re-enter while its former level has been evicted.
    if (visible && !levels[next].drawReady()) {
      const coarse = levels.slice(0, next).map(level => level.drawReady()).lastIndexOf(true);
      const fallback = coarse >= 0 ? coarse : levels.findIndex(level => level.drawReady());
      if (fallback >= 0) next = fallback;
      else visible = false;
    }
    if (visible && (!shown || next !== active)) set(next, true);
    if (shown && (!visible || next !== active)) set(active, false);
    active = next;
    shown = visible;
    return { level: active, visible: shown };
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    for (const [member, visible] of originals) member.visible = visible;
    originals.clear();
  }
  return { update, dispose };
}
