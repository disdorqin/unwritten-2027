import type { AircraftPoint } from './aircraft-flight.js';
import {
  createStarportAssembly, starportAssemblyParts,
  type StarportAssemblyHost, type StarportAssemblySite, type StarportAssemblyPart, type StarportAssemblyState,
} from './starport-assembly.js';

export type GoalBStarportReceipt = Readonly<{ receiptId: string; part: StarportAssemblyPart; accepted: true }>;
export type GoalBStoredAssembly = Readonly<{
  revision: number;
  installed: readonly StarportAssemblyPart[];
  ignited: boolean;
}>;

/** B implements this over its durable item/crafting receipts and existing Presence pose authority. */
export type GoalBStarportAssemblyHost = Readonly<{
  read(playerId: string): GoalBStoredAssembly | undefined | Promise<GoalBStoredAssembly | undefined>;
  receipt(playerId: string, part: StarportAssemblyPart): GoalBStarportReceipt | undefined | Promise<GoalBStarportReceipt | undefined>;
  pose(playerId: string): AircraftPoint | undefined;
  readIgnition(playerId: string): Readonly<{ keyOne: boolean; layersOverlap: boolean }> | undefined;
  /** Recheck receipt ownership/consumption + assembly revision + guard in one ledger transaction. */
  commit(playerId: string, expectedRevision: number, next: StarportAssemblyState,
    consumeReceiptIds: readonly string[], guard: () => boolean): boolean | Promise<boolean>;
}>;

function validStored(value: GoalBStoredAssembly | undefined): value is GoalBStoredAssembly {
  if (!value || !Number.isSafeInteger(value.revision) || value.revision < 0 || typeof value.ignited !== 'boolean' ||
      !Array.isArray(value.installed) || value.installed.some(part => !starportAssemblyParts.includes(part)) ||
      new Set(value.installed).size !== value.installed.length) return false;
  return !value.ignited || value.installed.length === starportAssemblyParts.length;
}

/**
 * Reuses the original socket/reach/ignition strategy while replacing the old
 * carried-items bit with B's actual accepted, single-use equipment receipts.
 */
export function createGoalBStarportAssembly(site: StarportAssemblySite, host: GoalBStarportAssemblyHost) {
  const adapter: StarportAssemblyHost = {
    async read(playerId) {
      const stored = await host.read(playerId);
      if (!validStored(stored)) return;
      const receipts = await Promise.all(starportAssemblyParts.map(part => host.receipt(playerId, part)));
      const carried = receipts.flatMap((receipt, index) => receipt?.accepted && receipt.part === starportAssemblyParts[index] &&
        typeof receipt.receiptId === 'string' && receipt.receiptId.length > 0 && !stored.installed.includes(receipt.part)
        ? [receipt.part] : []);
      return { revision: stored.revision, carried, installed: [...stored.installed], ignited: stored.ignited };
    },
    pose: playerId => host.pose(playerId),
    readIgnition: playerId => host.readIgnition(playerId),
    async commit(playerId, expectedRevision, next, guard) {
      const stored = await host.read(playerId);
      if (!validStored(stored) || stored.revision !== expectedRevision) return false;
      const newlyInstalled = next.installed.filter(part => !stored.installed.includes(part));
      const receipts = await Promise.all(newlyInstalled.map(part => host.receipt(playerId, part)));
      if (receipts.some((receipt, index) => !receipt?.accepted || receipt.part !== newlyInstalled[index] ||
          typeof receipt.receiptId !== 'string' || !receipt.receiptId)) return false;
      return host.commit(playerId, expectedRevision, next, receipts.map(receipt => receipt!.receiptId), guard);
    },
  };
  return createStarportAssembly(site, adapter);
}
