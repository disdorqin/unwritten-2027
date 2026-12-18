import { createCeremonyDirector, type CeremonyCue, type CeremonyState } from '../../../../../tools/voxel-tavern/town-blockout/town-ceremony';

/** Testable per-client schedule core. This is intentionally not re-exported
 * from host.ts or the public runtime: tests can inject epochs, production
 * receives the one authoritative Presence snapshot through its host adapter. */
export function createCeremonyTimeline(onCue: (cue: CeremonyCue) => void = () => {}) {
  let epochMs: number | undefined;
  let dispatch = false;
  const director = createCeremonyDirector({ now: () => epochMs ?? 0, utcOffsetMinutes: 480 }, {
    onCue(cue) { if (dispatch) onCue(cue); },
  });
  return {
    advance(nextEpochMs: number, shouldDispatch: boolean, baselineOnly = false): CeremonyState {
      if (!Number.isFinite(nextEpochMs)) throw new Error('authoritative ceremony epoch must be finite');
      epochMs = nextEpochMs; dispatch = shouldDispatch && !baselineOnly;
      try { return director.update(); } finally { dispatch = false; }
    },
    state: () => epochMs === undefined ? undefined : director.state(),
  };
}
