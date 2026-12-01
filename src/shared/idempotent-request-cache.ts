/**
 * Small bounded idempotency cache for server-side world mutations.
 * Duplicate in-flight requests share one promise; completed requests replay
 * the original result. Reusing a key for a different operation is rejected.
 */
export class IdempotencyKeyConflict extends Error {
  constructor() { super('Idempotency key was already used for another request.'); }
}

type Entry<T> = {
  fingerprint: string;
  expiresAt: number;
  pending?: Promise<T>;
  value?: T;
};

export function createIdempotentRequestCache<T>(options: Readonly<{
  now?: () => number;
  ttlMs?: number;
  maxEntriesPerPlayer?: number;
}> = {}) {
  const now = options.now ?? Date.now;
  const ttlMs = options.ttlMs ?? 5 * 60_000;
  const maxEntries = options.maxEntriesPerPlayer ?? 32;
  if (!Number.isFinite(ttlMs) || ttlMs <= 0 || !Number.isSafeInteger(maxEntries) || maxEntries < 1) {
    throw new RangeError('Invalid idempotency cache limits.');
  }
  const byPlayer = new Map<string, Map<string, Entry<T>>>();

  async function run(player: string, requestId: string | undefined, fingerprint: string,
    operation: () => T | Promise<T>): Promise<T> {
    if (!requestId) return operation();
    if (!player || !/^[\w:.-]{8,128}$/.test(requestId) || !fingerprint) {
      throw new TypeError('Invalid idempotency request identity.');
    }
    const time = now();
    let entries = byPlayer.get(player);
    if (!entries) byPlayer.set(player, entries = new Map());
    for (const [key, entry] of entries) if (entry.expiresAt <= time) entries.delete(key);
    const previous = entries.get(requestId);
    if (previous) {
      if (previous.fingerprint !== fingerprint) throw new IdempotencyKeyConflict();
      if (previous.pending) return previous.pending;
      return previous.value as T;
    }

    const entry: Entry<T> = { fingerprint, expiresAt: time + ttlMs };
    // Insert before invoking user code so synchronous re-entry also coalesces.
    const pending = Promise.resolve().then(operation);
    entry.pending = pending;
    entries.set(requestId, entry);
    try {
      const value = await pending;
      entry.value = value;
      entry.pending = undefined;
      entry.expiresAt = now() + ttlMs;
      while (entries.size > maxEntries) entries.delete(entries.keys().next().value!);
      return value;
    } catch (error) {
      entries.delete(requestId);
      if (!entries.size) byPlayer.delete(player);
      throw error;
    }
  }

  return Object.freeze({ run, clearPlayer(player: string) { byPlayer.delete(player); },
    clear() { byPlayer.clear(); } });
}
