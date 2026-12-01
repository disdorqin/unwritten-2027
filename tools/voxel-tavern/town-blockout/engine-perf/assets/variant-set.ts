/**
 * Discrete variant slots (PF02-B).
 *
 * A slot separates one shared static base from a small set of discrete states
 * (lamp on/off, sky dream/empty, ore present/harvested, hatch closed/open).
 * The base revision is intentionally *not* part of the state key: a state
 * change may only touch the parts that belong to the variant being switched to,
 * so a resident base never rebuilds because the player flips a switch.
 *
 * This module is pure data. It never touches geometry, collision, pick targets
 * or the network; the host's authoritative state sends `VariantStateMessage`s
 * and the render adapter applies them.
 */

export type VariantId = string;

export interface VariantDefinition {
  /** Stable part ids that only exist while this variant is active. */
  readonly partIds: readonly string[];
  /** Geometry/material revision of these parts; changes force a rebuild. */
  readonly revision: string;
}

export interface VariantSlot {
  readonly domainId: string;
  readonly assetId: string;
  readonly stateGroup: string;
  /**
   * Parts of the shared static base. They stay resident across every variant
   * switch and their revision is tracked separately from `variants`.
   */
  readonly basePartIds: readonly string[];
  /** Revision of the shared base. A state change must never alter it. */
  readonly baseRevision: string;
  readonly variants: Readonly<Record<VariantId, VariantDefinition>>;
  readonly initialVariantId: VariantId;
}

export interface VariantStateMessage {
  readonly domainId: string;
  readonly assetId: string;
  readonly stateGroup: string;
  readonly stateId: string;
  /** Monotonic per slot. Older or repeated sequences are rejected as stale. */
  readonly sequence: number;
}

export type VariantRejection =
  | 'unknown-slot'
  | 'unknown-variant'
  | 'stale-sequence'
  | 'invalid-sequence';

export type VariantDecision =
  | Readonly<{
      applied: true;
      slotKey: string;
      variantId: VariantId;
      previousVariantId: VariantId;
      sequence: number;
      changed: boolean;
      baseRevision: string;
      basePartIds: readonly string[];
      activatedPartIds: readonly string[];
      deactivatedPartIds: readonly string[];
    }>
  | Readonly<{
      applied: false;
      reason: VariantRejection;
      slotKey: string;
      sequence: number;
      currentSequence: number;
      currentVariantId: VariantId | null;
    }>;

export function variantSlotKey(slot: Pick<VariantSlot, 'domainId' | 'assetId' | 'stateGroup'>): string {
  return JSON.stringify([slot.domainId, slot.assetId, slot.stateGroup]);
}

/**
 * Resource identity of one variant payload. Note the absence of yaw, camera,
 * daylight phase and state epoch: those change visibility, never the resource.
 */
export function variantResourceKey(slot: VariantSlot, variantId: VariantId): string {
  const definition = slot.variants[variantId];
  if (!definition) throw new Error(`unknown variant ${variantId} for ${variantSlotKey(slot)}`);
  return JSON.stringify([slot.domainId, slot.assetId, slot.stateGroup, variantId, definition.revision]);
}

function validateSlot(slot: VariantSlot): void {
  const fail = (problem: string): never => {
    throw new TypeError(`invalid variant slot: ${problem}`);
  };
  if (!slot.domainId || !slot.assetId || !slot.stateGroup) fail('domainId/assetId/stateGroup are required');
  if (!slot.baseRevision) fail('baseRevision is required');
  const variantIds = Object.keys(slot.variants);
  if (variantIds.length === 0) fail('at least one variant is required');
  if (!slot.variants[slot.initialVariantId]) fail(`initialVariantId ${slot.initialVariantId} is not a variant`);
  const seen = new Set<string>();
  for (const partId of slot.basePartIds) {
    if (!partId) fail('base part ids must be non-empty');
    if (seen.has(partId)) fail(`duplicate part id ${partId}`);
    seen.add(partId);
  }
  for (const variantId of variantIds) {
    const definition = slot.variants[variantId];
    if (!variantId) fail('variant ids must be non-empty');
    if (!definition.revision) fail(`variant ${variantId} needs a revision`);
    for (const partId of definition.partIds) {
      if (!partId) fail(`variant ${variantId} has an empty part id`);
      if (seen.has(partId)) fail(`part id ${partId} is declared twice`);
      seen.add(partId);
    }
  }
}

type SlotState = {variantId: VariantId; sequence: number};

/**
 * Tracks the authoritative variant of every slot. Sequence handling lives here
 * so every host (production viewer or a test fixture) rejects late messages the
 * same way: per slot, strictly increasing, unknown variants never advance it.
 */
export class VariantSet {
  private readonly slots = new Map<string, VariantSlot>();
  private readonly state = new Map<string, SlotState>();

  constructor(slots: readonly VariantSlot[]) {
    for (const slot of slots) {
      validateSlot(slot);
      const key = variantSlotKey(slot);
      if (this.slots.has(key)) throw new TypeError(`duplicate variant slot ${key}`);
      this.slots.set(key, slot);
      this.state.set(key, {variantId: slot.initialVariantId, sequence: 0});
    }
  }

  get size(): number {
    return this.slots.size;
  }

  /** Slots in stable key order, so diff/planning output is deterministic. */
  list(): readonly (VariantSlot & {readonly slotKey: string})[] {
    return [...this.slots.entries()]
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([slotKey, slot]) => ({...slot, slotKey}));
  }

  slot(slotKey: string): VariantSlot | undefined {
    return this.slots.get(slotKey);
  }

  current(slotKey: string): Readonly<SlotState> | undefined {
    const state = this.state.get(slotKey);
    return state ? {...state} : undefined;
  }

  /** Deterministic snapshot, e.g. for a save file or a fixture assertion. */
  snapshot(): readonly Readonly<{slotKey: string; variantId: VariantId; sequence: number}>[] {
    return [...this.state.entries()]
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([slotKey, state]) => ({slotKey, ...state}));
  }

  /**
   * Apply one authoritative state message.
   *
   * A message for an already current variant still advances the sequence (the
   * host re-asserted its state) but reports `changed: false` with empty part
   * diffs, so callers can skip all build/upload work. Old sequences, unknown
   * slots and unknown variants are rejected without advancing anything.
   */
  apply(message: VariantStateMessage): VariantDecision {
    const slotKey = variantSlotKey(message);
    const slot = this.slots.get(slotKey);
    if (!slot) {
      return {
        applied: false,
        reason: 'unknown-slot',
        slotKey,
        sequence: message.sequence,
        currentSequence: 0,
        currentVariantId: null,
      };
    }
    const state = this.state.get(slotKey);
    if (!state) {
      return {
        applied: false,
        reason: 'unknown-slot',
        slotKey,
        sequence: message.sequence,
        currentSequence: 0,
        currentVariantId: null,
      };
    }
    if (!Number.isSafeInteger(message.sequence) || message.sequence < 0) {
      return {
        applied: false,
        reason: 'invalid-sequence',
        slotKey,
        sequence: message.sequence,
        currentSequence: state.sequence,
        currentVariantId: state.variantId,
      };
    }
    if (message.sequence <= state.sequence) {
      return {
        applied: false,
        reason: 'stale-sequence',
        slotKey,
        sequence: message.sequence,
        currentSequence: state.sequence,
        currentVariantId: state.variantId,
      };
    }
    const next = slot.variants[message.stateId];
    if (!next) {
      return {
        applied: false,
        reason: 'unknown-variant',
        slotKey,
        sequence: message.sequence,
        currentSequence: state.sequence,
        currentVariantId: state.variantId,
      };
    }
    const previousVariantId = state.variantId;
    const previous = slot.variants[previousVariantId];
    const changed = previousVariantId !== message.stateId;
    const activatedPartIds = changed ? [...next.partIds] : [];
    const deactivatedPartIds = changed ? [...(previous?.partIds ?? [])] : [];
    state.variantId = message.stateId;
    state.sequence = message.sequence;
    return {
      applied: true,
      slotKey,
      variantId: message.stateId,
      previousVariantId,
      sequence: message.sequence,
      changed,
      baseRevision: slot.baseRevision,
      basePartIds: [...slot.basePartIds],
      activatedPartIds,
      deactivatedPartIds,
    };
  }
}
