/** Thin client for the existing server-owned world-domain transfer event.
 * It never supplies player position, a landing, or an authorization claim.
 */
export type WorldDomainTransferLanding = Readonly<{
  east: number; north: number; height: number; yaw: number;
}>;
export type WorldDomainTransferReply =
  | Readonly<{ kind: 'accepted'; requestId: string; domain: string; revision: number; landing: WorldDomainTransferLanding; spaceMissionConsoleAnchor?:Readonly<{east:number;north:number;height:number}> }>
  | Readonly<{ kind: 'rejected'; requestId: string; reason: string }>;
export type WorldDomainTransferRequest = Readonly<{ requestId: string; targetDomain: string }>;

type Pending = {
  resolve: (reply: WorldDomainTransferReply) => void;
  timer: ReturnType<typeof setTimeout>;
  targetDomain: string;
};

const finiteLanding = (value: unknown): value is WorldDomainTransferLanding => {
  if (!value || typeof value !== 'object') return false;
  const point = value as Record<string, unknown>;
  return [point.east, point.north, point.height, point.yaw].every(v => typeof v === 'number' && Number.isFinite(v));
};
const finiteAnchor=(value:unknown):value is Readonly<{east:number;north:number;height:number}>=>{
  if(!value||typeof value!=='object')return false;const p=value as Record<string,unknown>;
  return [p.east,p.north,p.height].every(v=>typeof v==='number'&&Number.isFinite(v));
};

/**
 * Request/response seam for a server-accepted domain move. The caller changes
 * scene/domain only after receiving `kind: accepted`; timeouts and disconnects
 * resolve as rejected and leave source state untouched.
 */
export function createWorldDomainTransferClient(
  send: (message: string) => boolean,
  options: Readonly<{ requestId?: () => string; timeoutMs?: number }> = {},
) {
  const pending = new Map<string, Pending>();
  const makeId = options.requestId ?? (() => globalThis.crypto.randomUUID());
  const timeoutMs = options.timeoutMs ?? 8_000;
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) throw new RangeError('Transfer timeout must be positive.');

  function request(targetDomain: string): Promise<WorldDomainTransferReply> {
    if (!/^[a-z0-9][a-z0-9-]*(?:\/[a-z0-9][a-z0-9-]*)*$/.test(targetDomain) || targetDomain.length > 64) {
      return Promise.resolve({ kind: 'rejected', requestId: '', reason: 'invalid-target' });
    }
    if (pending.size > 0) {
      return Promise.resolve({ kind: 'rejected', requestId: '', reason: 'transfer-in-flight' });
    }
    const requestId = makeId();
    if (!/^[\w:.-]{8,128}$/.test(requestId) || pending.has(requestId)) {
      return Promise.resolve({ kind: 'rejected', requestId: '', reason: 'invalid-request-id' });
    }
    return new Promise(resolve => {
      const timer = setTimeout(() => {
        pending.delete(requestId);
        resolve({ kind: 'rejected', requestId, reason: 'timeout' });
      }, timeoutMs);
      pending.set(requestId, { resolve, timer, targetDomain });
      const message = JSON.stringify({ type: 'event', kind: 'world-domain-transfer', requestId, targetDomain });
      if (!send(message)) settle({ kind: 'rejected', requestId, reason: 'offline' });
    });
  }

  function settle(reply: WorldDomainTransferReply): WorldDomainTransferReply | false {
    const slot = pending.get(reply.requestId);
    if (!slot) return false;
    pending.delete(reply.requestId);
    clearTimeout(slot.timer);
    slot.resolve(reply);
    return reply;
  }

  function receive(value: unknown, validate?: (reply: Extract<WorldDomainTransferReply, { kind: 'accepted' }>) => boolean): WorldDomainTransferReply | false {
    if (!value || typeof value !== 'object') return false;
    const result = value as Record<string, unknown>;
    if (result.type !== 'world-domain-transfer-result' || typeof result.requestId !== 'string') return false;
    if (result.kind === 'accepted' && typeof result.domain === 'string' &&
        Number.isSafeInteger(result.revision) && finiteLanding(result.landing)) {
      const slot = pending.get(result.requestId);
      if (!slot) return false;
      if (result.domain !== slot.targetDomain) {
        return settle({ kind: 'rejected', requestId: result.requestId, reason: 'domain-mismatch' });
      }
      const accepted = { kind: 'accepted' as const, requestId: result.requestId, domain: result.domain,
        revision: result.revision as number, landing: { ...result.landing },
        ...(result.domain==='weiyang-hub'&&finiteAnchor(result.spaceMissionConsoleAnchor)?{spaceMissionConsoleAnchor:{...result.spaceMissionConsoleAnchor}}:{}) };
      try {
        if (validate && validate(accepted) !== true) {
          return settle({ kind: 'rejected', requestId: result.requestId, reason: 'invalid-accepted-result' });
        }
      } catch {
        return settle({ kind: 'rejected', requestId: result.requestId, reason: 'invalid-accepted-result' });
      }
      return settle(accepted);
    }
    if (result.kind === 'rejected' && typeof result.reason === 'string') {
      return settle({ kind: 'rejected', requestId: result.requestId, reason: result.reason });
    }
    return false;
  }

  function disconnect() {
    for (const [requestId, slot] of pending) {
      clearTimeout(slot.timer);
      slot.resolve({ kind: 'rejected', requestId, reason: 'disconnected' });
    }
    pending.clear();
  }

  return Object.freeze({ request, receive, disconnect, pending: () => pending.size });
}
