import type { Object3D, Scene } from 'three';
import { goalBExpeditionHubDomain } from './goal-b-expedition-transfer-adapter.js';
import { createGoalBWeiyangScene, type GoalBWeiyangSceneOptions } from './goal-b-weiyang-scene.js';

/** A domain snapshot already accepted by the upper Presence/session layer. */
export type AcceptedDomainSnapshot = Readonly<{ domainId: string; revision: number }>;

export type MountedDomainResource = Readonly<{
  group: Object3D;
  dispose(): void | Promise<void>;
}>;

/**
 * Owns only scene lifetime. It does not authorize a transfer or manufacture a
 * domain snapshot: callers must pass the server-accepted state/recovery value.
 * Leaving the domain detaches and disposes its assets; re-entry reloads once.
 */
export function createAcceptedDomainSceneMount<T extends MountedDomainResource>(
  scene: Scene,
  domainId: string,
  create: () => T | Promise<T>,
) {
  if (!scene || !domainId || typeof create !== 'function') throw new TypeError('Scene, domain id and factory are required.');

  let disposed = false;
  let desiredDomain: string | undefined;
  let lastAccepted: AcceptedDomainSnapshot | undefined;
  let mounted: T | undefined;
  let mountedDomain: string | undefined;
  let chain: Promise<void> = Promise.resolve();
  let releaseChain: Promise<void> | undefined;

  async function releaseCurrent() {
    const current = mounted;
    if (!current) return;
    mounted = undefined;
    mountedDomain = undefined;
    current.group.removeFromParent();
    await current.dispose();
  }

  function enqueueTransition() {
    chain = chain.catch(() => undefined).then(async () => {
      if (disposed) return;
      if (mounted && (desiredDomain !== domainId || mountedDomain !== domainId)) await releaseCurrent();
      if (disposed || desiredDomain !== domainId || mounted) return;

      const next = await create();
      // A transfer may have completed while GLBs were loading. Never mount a
      // stale scene; release it immediately and leave the accepted source alone.
      if (disposed || desiredDomain !== domainId) {
        next.group.removeFromParent();
        await next.dispose();
        return;
      }
      mounted = next;
      mountedDomain = domainId;
      scene.add(next.group);
    });
    return chain;
  }

  async function applyAcceptedState(state: AcceptedDomainSnapshot | undefined): Promise<boolean> {
    if (disposed) return false;
    if (state !== undefined) {
      if (!state || !state.domainId || !Number.isSafeInteger(state.revision) || state.revision < 0) return false;
      if (lastAccepted && state.revision < lastAccepted.revision) return false;
      if (lastAccepted && state.revision === lastAccepted.revision && state.domainId !== lastAccepted.domainId) return false;
      lastAccepted = Object.freeze({ domainId: state.domainId, revision: state.revision });
      desiredDomain = state.domainId;
    } else {
      // Transport loss hides/releases local domain resources but retains the
      // last accepted revision so reconnect can restore the same server state.
      desiredDomain = undefined;
    }
    await enqueueTransition();
    return !disposed;
  }

  function dispose(): Promise<void> {
    if (releaseChain) return releaseChain;
    disposed = true;
    desiredDomain = undefined;
    releaseChain = chain.catch(() => undefined).then(releaseCurrent);
    return releaseChain;
  }

  return Object.freeze({
    applyAcceptedState,
    dispose,
    /** Read-only current resource for the accepted-domain host adapter. */
    mountedResource: () => mounted,
    status: () => Object.freeze({
      disposed,
      desiredDomain,
      mounted: mountedDomain === domainId,
      accepted: lastAccepted,
    }),
  });
}

/** Production-composition entry for the already-authored Weiyang hub scene. */
export function createGoalBWeiyangRuntime(
  hostScene: Scene,
  options: GoalBWeiyangSceneOptions = {},
) {
  return createAcceptedDomainSceneMount(
    hostScene,
    goalBExpeditionHubDomain,
    () => createGoalBWeiyangScene(options),
  );
}
