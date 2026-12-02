export type AcceptedWorldDomainFoot = Readonly<{
  domainId: string;
  revision: number;
  version: number;
  east: number;
  north: number;
  height: number;
  yaw: number;
}>;

type ServerFootMessage = Readonly<{
  type: 'world-domain-foot';
  domain: string;
  revision: number;
  version: number;
  foot: Readonly<{ east: number; north: number; height: number; yaw: number }>;
}>;

const validFoot = (foot: unknown): foot is ServerFootMessage['foot'] => !!foot && typeof foot === 'object' &&
  ['east', 'north', 'height', 'yaw'].every(key => Number.isFinite((foot as Record<string, unknown>)[key]));

/**
 * Tracks only server replies: an accepted transfer seeds the landing, then
 * world-domain-foot updates replace it with the server's normalized legacy
 * presence record. It is telemetry, not permission or collision authority.
 */
export function createWorldDomainFootClient(isRegisteredWorldFoot: (domainId: string, foot: ServerFootMessage['foot']) => boolean) {
  if (typeof isRegisteredWorldFoot !== 'function') throw new TypeError('A registered-foot validator is required.');
  let current: AcceptedWorldDomainFoot | undefined;

  function seed(domainId: string, revision: number, foot: ServerFootMessage['foot']) {
    if (!domainId || !Number.isSafeInteger(revision) || revision < 0 || !validFoot(foot) || !isRegisteredWorldFoot(domainId, foot)) return false;
    current = Object.freeze({ domainId, revision, version: 0, ...foot });
    return true;
  }

  function receive(value: unknown) {
    if (!value || typeof value !== 'object') return false;
    const message = value as Partial<ServerFootMessage>;
    if (message.type !== 'world-domain-foot' || typeof message.domain !== 'string' || !Number.isSafeInteger(message.revision) ||
        !Number.isSafeInteger(message.version) || message.version! <= 0 || !validFoot(message.foot)) return false;
    if (!current || message.domain !== current.domainId || message.revision !== current.revision || message.version! <= current.version) return false;
    if (!isRegisteredWorldFoot(message.domain, message.foot)) return false;
    current = Object.freeze({ domainId: message.domain, revision: message.revision!, version: message.version!, ...message.foot });
    return true;
  }

  return Object.freeze({ seed, receive, current: () => current, clear: () => { current = undefined; } });
}
