import {batchKey} from './batching';
import type {BatchDescriptor} from './batching';

/**
 * Static-merge planning. The planner never merges anything itself: it decides
 * which chunks *may* share one draw, so a host can build them with its own
 * instancing/merge path. Everything it cannot prove safe is skipped and keeps
 * its original render path.
 */
export type BatchCandidate = Readonly<BatchDescriptor & {
  id: string;
  triangles?: number;
  vertices?: number;
  bytes?: number;
}>;

export type BatchEntry = Readonly<{
  key: string;
  group: string;
  members: readonly string[];
  triangles: number;
  vertices: number;
  bytes: number;
}>;

export type BatchSkipReason = 'ineligible' | 'single-member' | 'invalid';
export type BatchSkip = Readonly<{id: string; reason: BatchSkipReason; detail?: string}>;

export type BatchPlan = Readonly<{
  batches: readonly BatchEntry[];
  skipped: readonly BatchSkip[];
  drawsBefore: number;
  drawsAfter: number;
  savedDraws: number;
  triangles: number;
}>;

export type BatchOptions = Readonly<{
  /** A merge only pays off from this many members on. */
  minMembers?: number;
  /** One batch must stay below this triangle count so culling stays effective. */
  maxTrianglesPerBatch?: number;
  maxMembersPerBatch?: number;
}>;

const DEFAULT_OPTIONS: Required<BatchOptions> = Object.freeze({minMembers: 2, maxTrianglesPerBatch: 60_000, maxMembersPerBatch: 4_096});

function isFiniteCount(value: number | undefined): number {
  return value !== undefined && Number.isFinite(value) && value > 0 ? value : 0;
}

function chunkGroup(group: string, members: BatchCandidate[], options: Required<BatchOptions>): BatchEntry[] {
  const entries: BatchEntry[] = [];
  let current: BatchCandidate[] = [];
  let triangles = 0;
  let vertices = 0;
  let bytes = 0;
  const flush = (): void => {
    if (!current.length) return;
    const key = entries.length ? `${group}#${entries.length}` : group;
    entries.push({key, group, members: current.map((member) => member.id), triangles, vertices, bytes});
    current = [];
    triangles = 0;
    vertices = 0;
    bytes = 0;
  };
  for (const member of members) {
    const memberTriangles = isFiniteCount(member.triangles);
    const overflow = current.length > 0
      && (triangles + memberTriangles > options.maxTrianglesPerBatch || current.length >= options.maxMembersPerBatch);
    if (overflow) flush();
    current.push(member);
    triangles += memberTriangles;
    vertices += isFiniteCount(member.vertices);
    bytes += isFiniteCount(member.bytes);
  }
  flush();
  return entries;
}

/**
 * Groups merge-eligible chunks into draw calls. Deterministic: candidates are
 * bucketed and sorted by id, so two plans over the same input are identical.
 */
export function planBatches(candidates: readonly BatchCandidate[], options: BatchOptions = {}): BatchPlan {
  const resolved: Required<BatchOptions> = {...DEFAULT_OPTIONS, ...options};
  const groups = new Map<string, BatchCandidate[]>();
  const skipped: BatchSkip[] = [];
  let drawsBefore = 0;
  for (const candidate of candidates) {
    if (!candidate || typeof candidate.id !== 'string' || candidate.id.length === 0) {
      skipped.push({id: String(candidate?.id ?? '?'), reason: 'invalid'});
      continue;
    }
    drawsBefore += 1;
    const key = batchKey(candidate);
    if (key === undefined) {
      skipped.push({id: candidate.id, reason: 'ineligible', detail: candidate.ineligibleReason});
      continue;
    }
    const group = groups.get(key);
    if (group) group.push(candidate);
    else groups.set(key, [candidate]);
  }
  const batches: BatchEntry[] = [];
  for (const key of [...groups.keys()].sort()) {
    const members = groups.get(key)!.slice().sort((left, right) => (left.id < right.id ? -1 : left.id > right.id ? 1 : 0));
    if (members.length < resolved.minMembers) {
      for (const member of members) skipped.push({id: member.id, reason: 'single-member'});
      continue;
    }
    batches.push(...chunkGroup(key, members, resolved));
  }
  const triangles = batches.reduce((sum, batch) => sum + batch.triangles, 0);
  return {
    batches,
    skipped,
    drawsBefore,
    drawsAfter: batches.length + skipped.length,
    savedDraws: drawsBefore - (batches.length + skipped.length),
    triangles,
  };
}
