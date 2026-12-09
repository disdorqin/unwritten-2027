import catalogue from '../../../../../assets-source/world-v4/legacy/q1/activities/q1-native-activity-ports.json' with { type: 'json' };
import type { ElevatorDeck } from '../../../../shared/goal-b-elevator-wire.ts';
import { zodiacStarStoneIds, type ZodiacStarStoneId } from '../../../../shared/zodiac-star-stones.ts';

export type Q1ActivitySelection =
  | { semanticId: 'cable.front.ride'; action: 'board-0' | 'board-1' | 'exit';
      domain: 'town' | 'mountain'; foot: { east: number; north: number; height: number } }
  | { semanticId: 'underground.returnShaft.depart' | 'underground.firstShaft.depart'; revision: number }
  | { semanticId: 'underground.interlayer.depart'; target: 'underground/mine' | 'underground/mine-2' }
  | { semanticId: 'weiyang.elevator.ride'; operation?: 'ride'; target: ElevatorDeck }
  | { semanticId: 'weiyang.elevator.call'; operation?: 'call'; target: ElevatorDeck }
  | { semanticId: 'weiyang.elevator.ride'; operation: 'exit'; target?: never }
  | { semanticId: 'goalB.flight.launch' | 'goalB.flight.ignite' | 'goalB.skyWing.launch' }
  | { semanticId: 'world.domainTransfer'; target: string }
  | { semanticId: 'zodiac.stone.pickup'; operation?: 'pickup' | 'prepare'; stone: ZodiacStarStoneId; revision: number }
  | { semanticId: 'zodiac.stone.deposit'; operation?: 'deposit' | 'handoff'; stone: ZodiacStarStoneId; revision: number };

export type Q1ZodiacSelection = Extract<Q1ActivitySelection, { semanticId: 'zodiac.stone.pickup' | 'zodiac.stone.deposit' }>;

const activities = new Map(catalogue.bindings.map(binding => [binding.semanticId, binding]));

/** Content-side source, guarding owner, anchor provider and state contract for D's host. */
export function getQ1Activity(semanticId: string) {
  return activities.get(semanticId);
}

/**
 * Translate a selection made by the original mounted owner's guards into native call arguments.
 * Constructing an intent has no side effects. D retains mount admission, fresh snapshot and
 * domain checks, authenticated dispatch, acceptance and rollback.
 */
export function prepareQ1ActivityIntent(selection: Q1ActivitySelection) {
  switch (selection.semanticId) {
    case 'cable.front.ride': {
      if ((selection.domain !== 'town' && selection.domain !== 'mountain') ||
          !['board-0', 'board-1', 'exit'].includes(selection.action) || !selection.foot) return null;
      const { east, north, height } = selection.foot;
      if (![east, north, height].every(Number.isFinite)) return null;
      return { port: 'cableController.requestRideAction', args: [selection.action, { east, north, height }] } as const;
    }
    case 'underground.returnShaft.depart':
    case 'underground.firstShaft.depart': {
      if (!Number.isSafeInteger(selection.revision) || selection.revision < 0) return null;
      const action = selection.semanticId === 'underground.returnShaft.depart' ? 'return-shaft' : 'first-shaft';
      return { port: 'presence.undergroundRuntime.send',
        args: [{ action, operation: 'depart', expectedRevision: selection.revision }] } as const;
    }
    case 'underground.interlayer.depart': {
      if (selection.target !== 'underground/mine' && selection.target !== 'underground/mine-2') return null;
      return { port: 'presence.undergroundRuntime.send',
        args: [{ action: 'lift', operation: 'depart', targetDomain: selection.target }] } as const;
    }
    case 'weiyang.elevator.ride':
    case 'weiyang.elevator.call': {
      if (selection.operation === 'exit') {
        if (selection.semanticId !== 'weiyang.elevator.ride' || selection.target !== undefined) return null;
        return { port: 'presence.goalBElevator.request', args: [{ action: 'exit' }] } as const;
      }
      if (!['lower', 'middle', 'upper'].includes(selection.target)) return null;
      const action = selection.semanticId === 'weiyang.elevator.ride' ? 'ride' : 'call';
      if (selection.operation !== undefined && selection.operation !== action) return null;
      return { port: 'presence.goalBElevator.request', args: [{ action, target: selection.target }] } as const;
    }
    case 'goalB.flight.launch':
    case 'goalB.flight.ignite': {
      const action = selection.semanticId === 'goalB.flight.launch' ? 'launch' : 'ignite';
      return { port: 'presence.goalBFlight.request', args: [{ action }] } as const;
    }
    case 'goalB.skyWing.launch':
      return { port: 'presence.goalBSkyWing.request', args: [{ action: 'launch' }] } as const;
    case 'world.domainTransfer':
      if (typeof selection.target !== 'string' || !selection.target.trim()) return null;
      return { port: 'presence.requestWorldDomainTransfer', args: [selection.target] } as const;
    case 'zodiac.stone.pickup':
    case 'zodiac.stone.deposit': {
      if (!Number.isSafeInteger(selection.revision) || selection.revision < 0 ||
          !zodiacStarStoneIds.includes(selection.stone)) return null;
      const action = selection.operation ?? (selection.semanticId === 'zodiac.stone.pickup' ? 'pickup' : 'deposit');
      if (selection.semanticId === 'zodiac.stone.pickup' ? action !== 'prepare' && action !== 'pickup' :
          action !== 'deposit' && action !== 'handoff') return null;
      // The twelfth stone is delivered by the witnessed story; it is never carried or picked up.
      if (action === 'handoff' ? selection.stone !== 'goat' || selection.revision !== 0 : selection.stone === 'goat') return null;
      return { port: 'presence.zodiacStars.send', args: [{ action, id: selection.stone, revision: selection.revision }] } as const;
    }
    default:
      return null;
  }
}

/**
 * D's current Zodiac endpoint takes the same native payload. No source lease, preparation,
 * orbit progress, story witness or inventory is inferred from this translation. Call only
 * after D selects a fresh mounted offer, and honour requestZodiacAction's boolean result.
 * GoalB and transport retain their native contracts until D supplies their formal ports.
 */
export function prepareQ1FormalActivityIntent(selection: Q1ZodiacSelection) {
  if (selection.semanticId !== 'zodiac.stone.pickup' && selection.semanticId !== 'zodiac.stone.deposit') return null;
  const native = prepareQ1ActivityIntent(selection);
  if (!native || native.port !== 'presence.zodiacStars.send') return null;
  return { port: 'FormalPresenceClient.requestZodiacAction', args: native.args } as const;
}
