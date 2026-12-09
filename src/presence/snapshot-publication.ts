/** Preserve changed snapshots and action receipts; bound duplicate traffic.
 * The caller supplies its own monotonic clock and records only successful sends.
 * A new peer starts without a receipt and always receives a full snapshot. */
export interface SnapshotPublication { at: number; payload: string }
export function shouldPublishSnapshot(previous: SnapshotPublication | undefined, payload: string, now: number, heartbeatMs: number, force = false): boolean {
  return force || !previous || previous.payload !== payload || now < previous.at || now - previous.at >= heartbeatMs;
}
