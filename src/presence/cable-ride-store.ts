import type { CableRideSnapshot } from '../shared/cable-ride.js';

/** Process-local ride ledger keyed by the stable Presence peer id. Resume
 * tickets only restore that id; they never contain or grant ride authority. */
export function createCableRideStore() {
  const rides = new Map<string, CableRideSnapshot>();
  return Object.freeze({
    get(playerId: string) { return rides.get(playerId); },
    set(playerId: string, snapshot: CableRideSnapshot) {
      if (!playerId) throw new TypeError('Cable ride player id is required.');
      rides.set(playerId, Object.freeze({ ...snapshot }));
    },
    clear(playerId: string) { rides.delete(playerId); },
    clearAll() { rides.clear(); },
    get size() { return rides.size; },
  });
}
