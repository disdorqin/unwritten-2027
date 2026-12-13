const WINDOW_MS = 5000;
const BUCKET_MS = 100;
const BUCKET_COUNT = WINDOW_MS / BUCKET_MS;
const FRAME_OVERHEAD_BYTES = 74; // Estimated WS + TLS + TCP overhead in the load plan.
// The demotion cap is a per-guest budget, not a flat server budget: the old
// 350 kB/s constant was measured at 16 guests and silently became a 5 kB/s per
// guest ceiling at 64. That latched `forced` on a full public room, which then
// re-inflated the near lane back to 60 ms/3 records and defeated the latency
// work it was supposed to protect. `MIN_SCALE_GUESTS` keeps the historical
// 350 kB/s floor for small rooms and lets the cap grow linearly beyond it.
const MIN_SCALE_GUESTS = 16;
const DEMOTE_BYTES_PER_SECOND = 350_000;
const DEMOTE_BYTES_PER_GUEST = DEMOTE_BYTES_PER_SECOND / MIN_SCALE_GUESTS;
const RECOVER_BYTES_PER_SECOND = 200_000;
const RECOVER_RATIO = RECOVER_BYTES_PER_SECOND / DEMOTE_BYTES_PER_SECOND;
const RECOVER_MS = 30_000;

export function createPresenceEgress() {
  const buckets = new Uint32Array(BUCKET_COUNT);
  let lastBucket: number | undefined;
  let bytes = 0;
  let forced = false;
  let belowSince: number | undefined;

  function advance(now: number) {
    const bucket = Math.floor(now / BUCKET_MS);
    if (lastBucket === undefined || bucket - lastBucket >= BUCKET_COUNT) {
      buckets.fill(0);
      bytes = 0;
    } else {
      for (let i = lastBucket + 1; i <= bucket; i++) {
        const index = i % BUCKET_COUNT;
        bytes -= buckets[index];
        buckets[index] = 0;
      }
    }
    lastBucket = bucket;
    return bucket % BUCKET_COUNT;
  }

  return {
    record(now: number, payloadBytes: number) {
      const index = advance(now);
      const estimated = payloadBytes + FRAME_OVERHEAD_BYTES;
      buckets[index] += estimated;
      bytes += estimated;
    },
    sample(now: number, online = MIN_SCALE_GUESTS) {
      advance(now);
      const bytesPerSecond = bytes / (WINDOW_MS / 1000);
      const scale = Math.max(MIN_SCALE_GUESTS, Number.isFinite(online) ? online : MIN_SCALE_GUESTS);
      const demoteThreshold = DEMOTE_BYTES_PER_GUEST * scale;
      const recoverThreshold = demoteThreshold * RECOVER_RATIO;
      if (bytesPerSecond > demoteThreshold) {
        forced = true;
        belowSince = undefined;
      } else if (forced) {
        if (bytesPerSecond < recoverThreshold) {
          belowSince ??= now;
          if (now - belowSince >= RECOVER_MS) {
            forced = false;
            belowSince = undefined;
          }
        } else {
          belowSince = undefined;
        }
      }
      return { bytesPerSecond, forced };
    },
  };
}
