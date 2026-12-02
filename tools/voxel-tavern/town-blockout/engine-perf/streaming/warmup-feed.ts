/** PF03-B host feed contract: turn residency changes into warmup candidates.
 *
 * The retention warmup queue only knows what it has been told about. This
 * module is the pure translation from "these chunks are (or will be) resident"
 * to "these streams should be created before the player walks into them".
 *
 * Rules that keep the four-page contract (no rebuild on look-around):
 *  - a stream is fed only when its tier actually changes (or its revision is
 *    forced), so yaw-only camera movement produces no work;
 *  - an already-resident tier is never fed again until it unloads or the
 *    host marks its revision changed;
 *  - ordering is deterministic (distance, then id) because the queue must be
 *    reproducible across sessions for tests.
 *
 * No renderer, no three.js, no ownership: bytes/programs are host estimates.
 */
import type {PerfChunk, PerfFoot, PerfTier} from '../residency';
import {chunkDistance} from '../residency';
import type {RetentionSeam} from './retention-warmup';

/** Metadata the host must supply per chunk before it can be warmed. */
export type WarmupStream = Readonly<{
  chunk: PerfChunk;
  tier: 'near' | 'middle' | 'far';
  /** Upload bytes of the derived buffers for this tier. */
  bytes: number;
  /** Shader programs expected on first display of this tier. */
  programs: number;
}>;

export type WarmupView = Readonly<{east: number; north: number}>;

export type WarmupFeedOptions = Readonly<{
  foot: PerfFoot;
  /** Normalized eye direction in E/N metres; omitted means "unknown, no bonus". */
  view?: WarmupView;
  /** Forward cone half width in metres for the "imminent" priority bonus. */
  imminentDistance?: number;
  /** Priority added for tiers the resolver wants displayed immediately. */
  nearBonus?: number;
}>;

export type WarmupFeedEntry = RetentionSeam & Readonly<{
  chunkId: string;
  tier: 'near' | 'middle' | 'far';
  distance: number;
}>;

export type WarmupFeedInput = Readonly<{
  /** Tier the host currently shows (or `unloaded`). */
  previous: ReadonlyMap<string, PerfTier>;
  /** Tier the residency resolver wants next. */
  next: ReadonlyMap<string, PerfTier>;
  streams: ReadonlyMap<string, WarmupStream>;
  options: WarmupFeedOptions;
  /** Chunk ids whose derived content changed; re-fed even if the tier is stable. */
  changedRevisions?: ReadonlySet<string>;
}>;

const DEFAULT_NEAR_BONUS = 2;
const DEFAULT_IMMINENT_DISTANCE = 192;

function forwardBoost(
  chunk: PerfChunk,
  foot: PerfFoot,
  view: WarmupView | undefined,
  imminentDistance: number,
): number {
  if (!view) return 0;
  const length = Math.hypot(view.east, view.north);
  if (length <= 0) return 0;
  const east = (chunk.west + chunk.east) / 2 - foot.east;
  const north = (chunk.south + chunk.north) / 2 - foot.north;
  const along = (east * view.east + north * view.north) / length;
  const lateral = Math.abs(east * view.north - north * view.east) / length;
  return along > 0 && along <= imminentDistance && lateral <= imminentDistance / 2 ? 1 : 0;
}

/**
 * Pure feed builder. Feed the result into `RetentionWarmup.add()`.
 * Entries are sorted by distance (near first), then id, so two sessions with
 * the same inputs produce byte-identical queues.
 */
export function deriveWarmupFeed(input: WarmupFeedInput): readonly WarmupFeedEntry[] {
  const nearBonus = input.options.nearBonus ?? DEFAULT_NEAR_BONUS;
  const imminentDistance = input.options.imminentDistance ?? DEFAULT_IMMINENT_DISTANCE;
  const entries: WarmupFeedEntry[] = [];
  for (const [id, tier] of input.next) {
    if (tier === 'unloaded') continue;
    const previous = input.previous.get(id) ?? 'unloaded';
    const forced = input.changedRevisions?.has(id) === true;
    if (previous === tier && !forced) continue;
    const stream = input.streams.get(id);
    if (!stream) continue;
    if (stream.tier !== tier) continue;
    const distance = chunkDistance(stream.chunk, input.options.foot);
    const priority =
      (tier === 'near' ? nearBonus : 0) +
      forwardBoost(stream.chunk, input.options.foot, input.options.view, imminentDistance);
    entries.push({
      id,
      chunkId: id,
      tier,
      distance,
      priority,
      bytes: stream.bytes,
      programs: stream.programs,
    });
  }
  entries.sort((left, right) => (left.distance - right.distance) || (left.id < right.id ? -1 : 1));
  return entries;
}
