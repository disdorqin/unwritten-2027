export const townPhysicsDelta = 1 / 60;
const maximumSteps = 2;
const timeEpsilon = 1e-9;
type PhysicsClockStats = Readonly<{ elapsedSeconds: number; availableSteps: number; executedSteps: number; discardedSteps: number }>;

export function createTownPhysicsClock(enableDiagnostics = false) {
  let remainder = 0;
  let last: PhysicsClockStats = Object.freeze({ elapsedSeconds: 0, availableSteps: 0, executedSteps: 0, discardedSteps: 0 });
  let totals = { elapsedSeconds: 0, availableSteps: 0, executedSteps: 0, discardedSteps: 0 };
  return {
    advance(seconds: number, step: () => void) {
      remainder += seconds;
      const available = Math.floor((remainder + timeEpsilon) / townPhysicsDelta);
      // Discard full steps beyond the catch-up budget. Keep the interpolation fraction.
      remainder = Math.max(0, remainder - available * townPhysicsDelta);
      const steps = Math.min(available, maximumSteps);
      if (enableDiagnostics) {
        const discarded = available - steps;
        last = Object.freeze({ elapsedSeconds: seconds, availableSteps: available, executedSteps: steps, discardedSteps: discarded });
        totals = { elapsedSeconds: totals.elapsedSeconds + seconds, availableSteps: totals.availableSteps + available,
          executedSteps: totals.executedSteps + steps, discardedSteps: totals.discardedSteps + discarded };
      }
      for (let i = 0; i < steps; i++) step();
      return remainder / townPhysicsDelta;
    },
    diagnostics() { return enableDiagnostics ? Object.freeze({ last, totals: Object.freeze({ ...totals }), remainderSeconds: remainder }) : undefined; },
    reset() {
      remainder = 0;
      if (enableDiagnostics) {
        last = Object.freeze({ elapsedSeconds: 0, availableSteps: 0, executedSteps: 0, discardedSteps: 0 });
        totals = { elapsedSeconds: 0, availableSteps: 0, executedSteps: 0, discardedSteps: 0 };
      }
    },
  };
}
