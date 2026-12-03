export const townPhysicsDelta = 1 / 60;
const maximumSteps = 2;
const maximumDroppedVerticalSteps = 45;
const timeEpsilon = 1e-9;

export function createTownPhysicsClock() {
  let remainder = 0;
  return {
    advance(seconds: number, step: () => void, recoverDroppedVertical?: (steps: number) => void) {
      remainder += seconds;
      const available = Math.floor((remainder + timeEpsilon) / townPhysicsDelta);
      // Discard full steps beyond the catch-up budget. Keep the interpolation fraction.
      remainder = Math.max(0, remainder - available * townPhysicsDelta);
      const steps = Math.min(available, maximumSteps);
      // Recover only the time that would otherwise be discarded, and only
      // through the caller's already-airborne vertical collision path.
      const dropped = Math.min(maximumDroppedVerticalSteps, available - steps);
      if (dropped > 0) recoverDroppedVertical?.(dropped);
      for (let i = 0; i < steps; i++) step();
      return remainder / townPhysicsDelta;
    },
    reset() {
      remainder = 0;
    },
  };
}

// Visible main-thread stalls may leave a predicted jump in the air after its
// server-side lifetime. Reuse vertical collision steps, never horizontal input.
export function advanceStalledJumpVertical(
  seconds: number,
  stillAirborne: () => boolean,
  stepVertical: (seconds: number) => void,
) {
  if (!Number.isFinite(seconds) || seconds <= .60) return;
  const omitted = Math.min(.75, seconds - maximumSteps * townPhysicsDelta);
  const steps = Math.floor((omitted + timeEpsilon) / townPhysicsDelta);
  for (let i = 0; i < steps && stillAirborne(); i++) stepVertical(townPhysicsDelta);
}
