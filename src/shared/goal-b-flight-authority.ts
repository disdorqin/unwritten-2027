import {
  type AircraftInput,
  type AircraftLoadout,
  type AircraftPoint,
  type AircraftRunway,
  type AircraftThrottle,
  type AircraftWorld,
  type AircraftThrust,
  createAircraftFlight,
} from './aircraft-flight.js';

export type GoalBFlightControls = Readonly<{
  sequence: number;
  throttle: AircraftThrottle;
  turn: number;
  pitch: number;
}>;

export type GoalBFlightSnapshot = NonNullable<ReturnType<ReturnType<typeof createAircraftFlight>['snapshot']>>;
export type GoalBFlightState = Readonly<{ revision: number; inputSequence: number; flight: GoalBFlightSnapshot | null }>;
export type GoalBFlightReject = 'unavailable' | 'not-authorized' | 'not-assembled' | 'bad-request' |
  'stale-sequence' | 'conflict' | 'runway-invalid' | 'launch-rejected';

/**
 * Server-owned boundary for the original deterministic flight simulation.
 * Requests carry controls only: pose, time, loadout, destination and landing
 * are always read/derived by the host. This module owns no wire codec, item
 * ledger, persistence schema or global router.
 */
export type GoalBFlightAuthorityHost = Readonly<{
  read(playerId: string): GoalBFlightState | undefined | Promise<GoalBFlightState | undefined>;
  /** Server accepted feet in the mountain domain; never request coordinates. */
  acceptedFeet(playerId: string): AircraftPoint | undefined;
  /** Read from B's accepted item/assembly authority, not client inventory. */
  loadout(playerId: string): AircraftLoadout | undefined;
  /** Existing assembled craft ignition, chapter/key and fuel policy. */
  canOperate(playerId: string): boolean;
  world(playerId: string): AircraftWorld | undefined;
  power(playerId: string): AircraftThrust | undefined;
  runway(playerId: string): AircraftRunway | undefined;
  /** Build or retrieve one server-owned engine for this player's active flight. */
  engine(playerId: string, world: AircraftWorld, power: AircraftThrust): ReturnType<typeof createAircraftFlight>;
  /** Atomic compare-and-swap; B persists this accepted snapshot in its ledger. */
  commit(playerId: string, expectedRevision: number, next: GoalBFlightState, guard: () => boolean): boolean | Promise<boolean>;
  /** Server simulation delta, never supplied by the client. */
  tickSeconds(): number;
  /** Monotonic server clock. A stale/disconnected controller returns to glide. */
  controlNow?(): number;
  controlLeaseMs?: number;
  controlAllowed?(playerId:string):boolean;
  /** A true result means actual registered host support accepted the landed feet. */
  legalLanding(playerId: string, feet: AircraftPoint, flight: GoalBFlightSnapshot): boolean;
}>;

const finitePoint = (point: AircraftPoint | undefined): point is AircraftPoint =>
  !!point && [point.east, point.north, point.height].every(Number.isFinite);

function validControls(value: unknown): value is GoalBFlightControls {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const item = value as Record<string, unknown>;
  // Strict key allowlist rejects client position/destination/delta-time injection.
  if (Object.keys(item).sort().join(',') !== 'pitch,sequence,throttle,turn') return false;
  return Number.isSafeInteger(item.sequence) && (item.sequence as number) >= 0 &&
    ['off', 'cruise', 'full'].includes(String(item.throttle)) &&
    typeof item.turn === 'number' && Number.isFinite(item.turn) && Math.abs(item.turn) <= 1 &&
    typeof item.pitch === 'number' && Number.isFinite(item.pitch) && Math.abs(item.pitch) <= 1;
}

/**
 * A one-player request adapter intended to be installed by B's single
 * Presence/service authority. Call tick() only from the server simulation loop.
 */
export function createGoalBFlightAuthority(host: GoalBFlightAuthorityHost) {
  const engines = new Map<string, ReturnType<typeof createAircraftFlight>>();
  const latestControls = new Map<string, {input:Omit<GoalBFlightControls, 'sequence'>;at:number}>();
  const controlNow=host.controlNow??(()=>performance.now());
  const controlLease=host.controlLeaseMs??1800;
  if(!Number.isFinite(controlLease)||controlLease<=0)throw new RangeError('Invalid flight control lease');
  const generations=new Map<string,number>();
  const locks = new Map<string, Promise<void>>();

  async function exclusive<T>(playerId: string, run: () => Promise<T>): Promise<T> {
    const previous = locks.get(playerId) ?? Promise.resolve();
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    const queued = previous.then(() => gate);
    locks.set(playerId, queued);
    await previous;
    try { return await run(); }
    finally {
      release();
      if (locks.get(playerId) === queued) locks.delete(playerId);
    }
  }

  async function launchOnce(playerId: string): Promise<{ kind: 'launched'; state: GoalBFlightState } | { kind: GoalBFlightReject }> {
    if (!playerId) return { kind: 'bad-request' };
    const current = await host.read(playerId), feet = host.acceptedFeet(playerId);
    const loadout = host.loadout(playerId), world = host.world(playerId), power = host.power(playerId), runway = host.runway(playerId);
    if (!current || !Number.isSafeInteger(current.revision) || current.revision < 0 ||
        !Number.isSafeInteger(current.inputSequence) || current.inputSequence < 0 || !finitePoint(feet) ||
        !world || !power || !runway) return { kind: 'unavailable' };
    if (!host.canOperate(playerId)) return { kind: 'not-authorized' };
    if (!loadout?.snowWingClaimed || !loadout.boosterOwned || !loadout.aircraftAssembled) return { kind: 'not-assembled' };
    // A server restart must not turn a persisted airborne/recovery flight into
    // an apparently idle engine and allow another launch from stale feet.
    if (current.flight && current.flight.phase !== 'landed') return { kind: 'launch-rejected' };
    const engine = engines.get(playerId) ?? host.engine(playerId, world, power);
    if (!engine.launchRunway(true, feet, runway)) return { kind: 'runway-invalid' };
    const flight = engine.snapshot();
    if (!flight) return { kind: 'launch-rejected' };
    const next = { revision: current.revision + 1, inputSequence: current.inputSequence, flight };
    const guard = () => host.canOperate(playerId) && finitePoint(host.acceptedFeet(playerId)) &&
      Math.hypot(host.acceptedFeet(playerId)!.east - feet.east, host.acceptedFeet(playerId)!.north - feet.north,
        host.acceptedFeet(playerId)!.height - feet.height) <= .25;
    if (!await host.commit(playerId, current.revision, next, guard)) {
      engines.delete(playerId);
      return { kind: 'conflict' };
    }
    engines.set(playerId, engine);
    latestControls.delete(playerId);
    return { kind: 'launched', state: next };
  }

  async function controlsOnce(playerId: string, request: unknown): Promise<
    { kind: 'accepted'; state: GoalBFlightState } | { kind: GoalBFlightReject }> {
    if (!playerId || !validControls(request)) return { kind: 'bad-request' };
    const current = await host.read(playerId);
    if (!current || !current.flight || current.flight.phase==='landed' || !Number.isSafeInteger(current.revision) || current.revision < 0 ||
        !Number.isSafeInteger(current.inputSequence) || current.inputSequence < 0) return { kind: 'unavailable' };
    if (host.controlAllowed?.(playerId)===false)return {kind:'not-authorized'};
    const generation=generations.get(playerId)??0;
    if (request.sequence <= current.inputSequence) return { kind: 'stale-sequence' };
    if (!host.canOperate(playerId)) return { kind: 'not-authorized' };
    const next = { revision: current.revision + 1, inputSequence: request.sequence, flight: current.flight };
    const guard = () => host.canOperate(playerId)&&host.controlAllowed?.(playerId)!==false&&(generations.get(playerId)??0)===generation;
    if (!await host.commit(playerId, current.revision, next, guard)) {
      return { kind: 'conflict' };
    }
    if(guard())latestControls.set(playerId, {input:{ throttle: request.throttle, turn: request.turn, pitch: request.pitch },at:controlNow()});
    return { kind: 'accepted', state: next };
  }

  async function tickOnce(playerId: string): Promise<
    { kind: 'advanced' | 'landing-rejected-recovering'; state: GoalBFlightState } | { kind: GoalBFlightReject }> {
    if (!playerId) return { kind: 'bad-request' };
    const current = await host.read(playerId);
    if (!current || !current.flight || !Number.isSafeInteger(current.revision) || current.revision < 0 ||
        !Number.isSafeInteger(current.inputSequence) || current.inputSequence < 0) return { kind: 'unavailable' };
    if (!host.canOperate(playerId)) return { kind: 'not-authorized' };
    let engine = engines.get(playerId);
    if (!engine) {
      const world = host.world(playerId), power = host.power(playerId);
      if (!world || !power) return { kind: 'unavailable' };
      engine = host.engine(playerId, world, power);
      if (!engine.restore(current.flight)) return { kind: 'unavailable' };
      engines.set(playerId, engine);
    }
    const seconds = host.tickSeconds();
    if (!Number.isFinite(seconds) || seconds <= 0 || seconds > .1) return { kind: 'unavailable' };
    const controller=latestControls.get(playerId),time=controlNow();
    const input=controller&&time>=controller.at&&time-controller.at<=controlLease&&host.controlAllowed?.(playerId)!==false
      ?controller.input:{throttle:'off' as const,turn:0,pitch:0};
    const flight = engine.advance(seconds, input);
    if (!flight) return { kind: 'unavailable' };
    let acceptedFlight = flight;
    let kind: 'advanced' | 'landing-rejected-recovering' = 'advanced';
    if (flight.phase === 'landed' && !host.legalLanding(playerId, flight.point, flight)) {
      const recovery = engine.rejectLanding();
      if (!recovery) return { kind: 'unavailable' };
      acceptedFlight = recovery;
      kind = 'landing-rejected-recovering';
    }
    const next = { revision: current.revision + 1, inputSequence: current.inputSequence, flight: acceptedFlight };
    const guard = () => host.canOperate(playerId) && engines.get(playerId) === engine;
    if (!await host.commit(playerId, current.revision, next, guard)) {
      engines.delete(playerId);
      latestControls.delete(playerId);
      return { kind: 'conflict' };
    }
    if (acceptedFlight.phase === 'landed') {
      engines.delete(playerId);
      latestControls.delete(playerId);
    }
    return { kind, state: next };
  }

  return Object.freeze({
    launch: (playerId: string) => exclusive(playerId, () => launchOnce(playerId)),
    controls: (playerId: string, request: unknown) => exclusive(playerId, () => controlsOnce(playerId, request)),
    tick: (playerId: string) => exclusive(playerId, () => tickOnce(playerId)),
    releaseControls(playerId:string){latestControls.delete(playerId);generations.set(playerId,(generations.get(playerId)??0)+1);},
    /** Connection replacement resets input and reconstructs physical state from durable CAS. */
    forget(playerId:string){latestControls.delete(playerId);generations.set(playerId,(generations.get(playerId)??0)+1);engines.delete(playerId);},
  });
}

/** Request shape exported to the router: the caller adds identity, never coordinates. */
export type GoalBFlightControlRequest = GoalBFlightControls;
export type GoalBFlightInput = AircraftInput;
