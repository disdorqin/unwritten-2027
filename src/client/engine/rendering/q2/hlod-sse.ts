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
