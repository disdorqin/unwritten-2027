import type {PerfChunk} from '../residency';

/**
 * Generic asset description, renderer-independent.
 *
 * A host registers *parts* instead of whole scenes: one building is a set of
 * walls/roof/windows/props, a forest is a prototype plus placements, a door is
 * two parts sharing one state group. The engine only needs identity, space,
 * bounds, revisions and a safety class; it never learns a place or model name.
 *
 * World convention (same as the rest of the town): X = east, Z = -north,
 * Y = up. `bounds` is 3D, so two decks of the same freighter at the same XZ
 * can be told apart, and floors/states can be compiled independently.
 */
export type AssetKind =
  /** Fixed authored geometry: merge candidate inside one space cell. */
  | 'static'
  /** Repeated geometry, same prototype placed many times: instance candidate. */
  | 'instance'
  /** Discrete variant owner (lamp on/off, dream/empty): base + variant parts. */
  | 'variant'
  /** Rigid but animated (door, lift, cable car): never merged, kept on path. */
  | 'rigid'
  /** Continuous visual (particles, shader, sea, aurora): always passthrough. */
  | 'visual'
  /** Not proven safe: kept on the original draw path, never merged. */
  | 'unknown';

export type Bounds3 = Readonly<{
  minX: number;
  minY: number;
  minZ: number;
  maxX: number;
  maxY: number;
  maxZ: number;
}>;

export type AssetPartDescriptor = Readonly<{
  /** Domain/line that owns the asset, e.g. 'town', 'underground', 'skycity'. */
  domainId: string;
  /** Fine-grained space: 'surface', 'plaza', 'house-12', 'bridge-3', 'bldg-7'. */
  spaceId: string;
  /** Vertical separation inside one XZ column: 'surface', 'cave-2', 'deck-a'. */
  floorId: string;
  /** Stable asset identity inside the domain, e.g. 'house-12' or 'pine'. */
  assetId: string;
  /** Stable part identity inside the asset, e.g. 'wall-n', 'roof', 'hinge'. */
  partId: string;
  /** Who owns the source truth (model line, terrain line, host). Host-facing. */
  owner: string;
  /** Content revisions. Any change makes the derived resource stale. */
  geometryRev: string;
  materialRev: string;
  transformRev: string;
  bounds: Bounds3;
  kind: AssetKind;
  /** True when removing this part could leave a hole under the player. */
  coverageRequired: boolean;
  /** Shared-geometry prototype for `instance` parts; stable across placements. */
  prototypeId?: string;
  /** Discrete state group shared by a base part and its variant parts. */
  stateGroup?: string;
  /** Current variant selection inside the state group ('on', 'dream', ...). */
  variantId?: string;
  /** Host pick/collision handle. The compiler never replaces these objects. */
  pickId?: string;
  supportId?: string;
  castsShadow: boolean;
  receivesShadow: boolean;
}>;

export type AssetDescriptorIssue = Readonly<{
  field: string;
  problem: string;
}>;

/** Stable part identity. Never contains a camera, clock or state epoch. */
export function assetPartKey(part: AssetPartDescriptor): string {
  return JSON.stringify([part.owner, part.domainId, part.spaceId, part.floorId, part.assetId, part.partId]);
}

/**
 * Derived-resource identity: a compiled merge/instance/allocation may be reused
 * exactly while this key is unchanged. Deliberately excludes:
 *  - yaw / camera / viewport (they only select what is visible),
 *  - time of day / weather,
 *  - the current variant (base parts stay stable, variant parts carry their
 *    own `resourceKeyFor`).
 */
export function assetResourceKey(part: AssetPartDescriptor): string {
  return JSON.stringify([
    part.owner,
    part.domainId,
    part.floorId,
    part.spaceId,
    part.assetId,
    part.partId,
    part.kind,
    part.geometryRev,
    part.materialRev,
    part.transformRev,
    part.prototypeId ?? null,
    part.variantId ?? null,
  ]);
}

/** Resource key of the shared base of a state group (never carries variantId). */
export function assetBaseResourceKey(part: AssetPartDescriptor): string {
  return JSON.stringify([
    part.owner,
    part.domainId,
    part.floorId,
    part.spaceId,
    part.assetId,
    part.partId,
    part.kind,
    part.geometryRev,
    part.materialRev,
    part.transformRev,
    part.prototypeId ?? null,
  ]);
}

/**
 * Chunk descriptor for the shared residency engine, derived from a part.
 * The id embeds floor and space, so two layers of one XZ column can never
 * collapse into the same streaming chunk.
 */
export function assetChunk(part: AssetPartDescriptor, cell: string): PerfChunk & Readonly<{domainId: string; floorId: string; spaceId: string}> {
  return {
    id: `${part.domainId}/${part.floorId}/${part.spaceId}/${cell}`,
    revision: `${part.geometryRev}.${part.materialRev}.${part.transformRev}`,
    west: part.bounds.minX,
    east: part.bounds.maxX,
    south: -part.bounds.maxZ,
    north: -part.bounds.minZ,
    staticGeometry: part.kind === 'static' || part.kind === 'instance',
    domainId: part.domainId,
    floorId: part.floorId,
    spaceId: part.spaceId,
  };
}

export function boundsSpan(bounds: Bounds3): Readonly<{width: number; height: number; depth: number}> {
  return {
    width: Math.max(0, bounds.maxX - bounds.minX),
    height: Math.max(0, bounds.maxY - bounds.minY),
    depth: Math.max(0, bounds.maxZ - bounds.minZ),
  };
}

export function boundsCenter(bounds: Bounds3): Readonly<{x: number; y: number; z: number}> {
  return {
    x: (bounds.minX + bounds.maxX) / 2,
    y: (bounds.minY + bounds.maxY) / 2,
    z: (bounds.minZ + bounds.maxZ) / 2,
  };
}

export function boundsVolume(bounds: Bounds3): number {
  const span = boundsSpan(bounds);
  return span.width * span.height * span.depth;
}

/** Non-finite or inverted bounds are rejected before any merge decision. */
export function describeBoundsIssue(bounds: Bounds3): string | undefined {
  const values = [bounds.minX, bounds.minY, bounds.minZ, bounds.maxX, bounds.maxY, bounds.maxZ];
  if (!values.every((value) => Number.isFinite(value))) return 'bounds must be finite';
  if (bounds.minX > bounds.maxX || bounds.minY > bounds.maxY || bounds.minZ > bounds.maxZ) return 'bounds are inverted';
  return undefined;
}

export function validateAssetPart(part: AssetPartDescriptor): AssetDescriptorIssue[] {
  const issues: AssetDescriptorIssue[] = [];
  const required: Array<[keyof AssetPartDescriptor, string]> = [
    ['domainId', 'domain'],
    ['spaceId', 'space'],
    ['floorId', 'floor'],
    ['assetId', 'asset'],
    ['partId', 'part'],
    ['owner', 'owner'],
    ['geometryRev', 'geometry revision'],
    ['materialRev', 'material revision'],
    ['transformRev', 'transform revision'],
  ];
  for (const [field, label] of required) {
    if (typeof part[field] !== 'string' || (part[field] as string).length === 0) issues.push({field, problem: `missing ${label}`});
  }
  const boundsIssue = describeBoundsIssue(part.bounds);
  if (boundsIssue) issues.push({field: 'bounds', problem: boundsIssue});
  if (part.kind === 'instance' && !part.prototypeId) issues.push({field: 'prototypeId', problem: 'instance parts need a prototype'});
  if (part.variantId !== undefined && !part.stateGroup) issues.push({field: 'stateGroup', problem: 'variant parts need a state group'});
  if (part.kind === 'variant' && !part.variantId) issues.push({field: 'variantId', problem: 'variant parts need a variant id'});
  return issues;
}

export type AssetQuery = Readonly<{
  domainId?: string;
  floorId?: string;
  spaceId?: string;
  kind?: AssetKind;
  stateGroup?: string;
}>;

/**
 * Registry over part descriptors. It is a bookkeeping layer only: it never
 * owns source geometry, collision or network state. Updates publish dirty
 * events so a host can recompile exactly the affected parts.
 */
export class AssetRegistry {
  private readonly parts = new Map<string, AssetPartDescriptor>();
  private readonly dirty: AssetPartDescriptor[] = [];
  private readonly lastResourceKey = new Map<string, string>();
  private sequence = 0;

  register(part: AssetPartDescriptor): string {
    const issues = validateAssetPart(part);
    if (issues.length) throw new RangeError(`invalid asset part: ${issues.map((issue) => `${issue.field}: ${issue.problem}`).join('; ')}`);
    const key = assetPartKey(part);
    const previous = this.parts.get(key);
    this.parts.set(key, part);
    if (!previous || assetResourceKey(previous) !== assetResourceKey(part)) {
      this.lastResourceKey.set(key, assetResourceKey(part));
      this.dirty.push(part);
    }
    return key;
  }

  remove(part: AssetPartDescriptor): boolean {
    const key = assetPartKey(part);
    if (!this.parts.delete(key)) return false;
    this.lastResourceKey.delete(key);
    this.dirty.push(part);
    return true;
  }

  clear(): void {
    this.parts.clear();
    this.lastResourceKey.clear();
    this.dirty.length = 0;
  }

  get size(): number {
    return this.parts.size;
  }

  list(query: AssetQuery = {}): AssetPartDescriptor[] {
    const result: AssetPartDescriptor[] = [];
    for (const part of this.parts.values()) {
      if (query.domainId !== undefined && part.domainId !== query.domainId) continue;
      if (query.floorId !== undefined && part.floorId !== query.floorId) continue;
      if (query.spaceId !== undefined && part.spaceId !== query.spaceId) continue;
      if (query.kind !== undefined && part.kind !== query.kind) continue;
      if (query.stateGroup !== undefined && part.stateGroup !== query.stateGroup) continue;
      result.push(part);
    }
    return result.sort((left, right) => {
      const a = assetPartKey(left);
      const b = assetPartKey(right);
      return a < b ? -1 : a > b ? 1 : 0;
    });
  }

  /** Changes since the last drain, one entry per part, latest state wins. */
  drainDirty(): AssetPartDescriptor[] {
    const fresh = this.dirty.slice();
    this.dirty.length = 0;
    return fresh;
  }

  /** Monotonic sequence a host can attach to compiled revisions. */
  nextSequence(): number {
    this.sequence += 1;
    return this.sequence;
  }
}

export type AssetDirtyState = Readonly<{
  domainId: string;
  assetId: string;
  stateGroup: string;
  variantId: string;
  sequence: number;
}>;

/**
 * Stale-state guard for discrete variants. A host forwards authoritative state
 * changes here; compilation only re-keys the affected parts, and an older
 * sequence arriving late is dropped instead of flashing the previous look.
 */
export class VariantStateTracker {
  private readonly current = new Map<string, AssetDirtyState>();

  /** Returns true when the change is accepted (newer than the known state). */
  apply(state: AssetDirtyState): boolean {
    if (!Number.isSafeInteger(state.sequence) || state.sequence < 0) throw new RangeError('sequence');
    const key = JSON.stringify([state.domainId, state.assetId, state.stateGroup]);
    const previous = this.current.get(key);
    if (previous && state.sequence <= previous.sequence) return false;
    this.current.set(key, state);
    return true;
  }

  variantOf(domainId: string, assetId: string, stateGroup: string): string | undefined {
    return this.current.get(JSON.stringify([domainId, assetId, stateGroup]))?.variantId;
  }

  /** Parts whose variant differs from the tracked state, base parts excluded. */
  staleParts(parts: readonly AssetPartDescriptor[]): AssetPartDescriptor[] {
    return parts.filter((part) => {
      if (!part.stateGroup || part.variantId === undefined) return false;
      return this.variantOf(part.domainId, part.assetId, part.stateGroup) !== part.variantId;
    });
  }

  clear(): void {
    this.current.clear();
  }
}
