import { Asset, type Application, type ContainerResource, type Entity, type RenderComponent } from 'playcanvas';
import { getStaticVisualBounds } from '../../src/client/engine/rendering/q2/pc-static-clusters';
import {
  summarizeScenario, type DriverSample, type MemoryCheckpoint, type ScenarioFrame, type ScenarioInput, type ScenarioSummary,
} from '../../src/client/engine/diagnostics/q2/scenario-capture';

type RenderSample = Omit<ScenarioFrame, 'frame' | 'frameMs' | 'phase'>;
type MemorySample = Omit<MemoryCheckpoint, 'checkpoint'>;
type Transition = {
  /** Anchor confirmed by the actual mounted/returned state. */
  anchor: string;
  stages?: ScenarioInput['stages'];
  releases?: ScenarioInput['releases'];
};

export interface AssetRouteOptions {
  app: Application;
  sessionId: string;
  conditionId: string;
  iteration: number;
  pose(angle: number): void;
  render(): RenderSample;
  initialAngle?: number;
  steady?: boolean;
  roundtrips?: boolean;
  homeAnchor?: () => string;
  visit?: () => Promise<Transition>;
  leave?: () => Promise<Transition>;
  memory?: () => MemorySample;
  /** Bracket a real draw, return a deferred non-blocking readback. Only sampled every 30 frames. */
  beginGpuTimer?: () => () => () => Promise<number | null>;
  /** Reset-and-read driver attribution. Called once before and once after every draw. */
  driverMark?: () => DriverSample;
  /**
   * Do not render while a visit/return is in flight, so the first draw of a newly mounted
   * region falls inside the measured window. Off by default: the default keeps sampling
   * through the transition so a JS stall during an operation is never hidden.
   */
  gateTransitionDraws?: boolean;
  /**
   * Frames to capture after a gated transition. The GPU backlog of a first draw surfaces one to
   * two frames later, so a single frame after arrival cannot see it. Ignored unless gated.
   */
  arrivalFrames?: number;
  /** Called only on a transition error, including partially mounted visits. */
  disposeVisit?: () => Promise<void>;
}

const nextFrame = () => new Promise<number>(resolve => requestAnimationFrame(resolve));

/** Distinct GLB B is mounted then unloaded on the same device; the original GLB A remains resident. */
export function createAssetVisitHooks(options: {
  app: Application; home: Entity; homeAsset: Asset; destinationUrl: string; camera: Entity;
  prepare?: (entity: Entity) => Promise<() => void>;
  /**
   * Re-run the prewarm over the newly mounted draw set before the guest is treated as ready.
   * Without it a freshly mounted region pays its own first-draw cost on the next turn, which is
   * exactly the stall the resident-scene prewarm removed.
   */
  prewarmMount?: (render: () => void) => Promise<{ steps: number; drainMs: number | null; wallMs: number }>;
  render?: () => void;
}) {
  const { app, home, homeAsset, camera } = options;
  const destination = new URL(options.destinationUrl, location.href).href;
  const source = homeAsset.getFileUrl();
  if (!source) throw new Error('Resident GLB requires an observed source URL');
  const homeUrl = new URL(source, location.href).href;
  if (homeUrl === destination || app.assets.getByUrl(destination)) throw new Error('Visit requires a distinct guest GLB');
  const position = camera.getPosition().clone();
  const rotation = camera.getRotation().clone();
  let guest: Asset | undefined;
  let guestEntity: Entity | undefined;
  let resetPreparation: (() => void) | undefined;
  let mountPrewarm: { steps: number; drainMs: number | null; wallMs: number } | null = null;
  const mountPrewarms: { steps: number; drainMs: number | null; wallMs: number }[] = [];
  function homeAnchor() {
    return home.enabled && home.parent && app.assets.get(homeAsset.id) === homeAsset && homeAsset.loaded ? homeUrl : '';
  }
  async function disposeVisit() {
    const asset = guest;
    // Re-enable the resident A before releasing B. Never unload the original A container.
    home.enabled = true;
    camera.setPosition(position);
    camera.setRotation(rotation);
    try {
      resetPreparation?.();
    } finally {
      resetPreparation = undefined;
      guestEntity?.destroy();
      guestEntity = undefined;
      if (asset) {
        try { asset.unload(); } finally { app.assets.remove(asset); }
        guest = undefined;
        if (app.assets.get(asset.id) || asset.resource) throw new Error('Guest asset remained registered after release');
      }
    }
  }
  return {
    homeAnchor, disposeVisit,
    /** Evidence from every visit's mount prewarm, in visit order. Empty when none ran. */
    mountPrewarms,
    async visit(): Promise<Transition> {
      if (guest || !homeAnchor()) throw new Error('Home must be mounted before each visit');
      const request = performance.now();
      const response = await fetch(destination);
      if (!response.ok) throw new Error('Failed to fetch guest GLB: ' + response.status);
      const contents = await response.arrayBuffer();
      const fetched = performance.now();
      const asset = new Asset('Q2 route guest', 'container', { url: destination, contents });
      guest = asset;
      try {
        app.assets.add(asset);
        await new Promise<void>((resolve, reject) => {
          const loaded = asset.once('load', () => { failed.off(); resolve(); });
          const failed = asset.once('error', (message: string) => { loaded.off(); reject(new Error(message)); });
          app.assets.load(asset);
        });
        const instantiatedAt = performance.now();
        const entity = (asset.resource as ContainerResource).instantiateRenderEntity();
        guestEntity = entity;
        app.root.addChild(entity);
        app.root.syncHierarchy();
        const renders = entity.findComponents('render') as RenderComponent[];
        const meshes = renders.flatMap(component => component.meshInstances);
        if (!meshes.length) throw new Error('Guest container contains no renderable mesh');
        const instantiatedMs = performance.now() - instantiatedAt;
        const bounds = getStaticVisualBounds(meshes);
        if (!bounds) throw new Error('Guest container has no measurable static bounds');
        resetPreparation = await options.prepare?.(entity);
        const p = bounds.center;
        const r = Math.max(1, bounds.halfExtents.length());
        camera.setPosition(p.x + 1.3 * r, p.y + 0.8 * r, p.z + 1.3 * r);
        camera.lookAt(p);
        home.enabled = false;
        if (!entity.parent || !asset.loaded || app.assets.get(asset.id) !== asset) throw new Error('Guest mount was not observed');
        // The guest is mounted but not yet draw-ready. Settle it before it counts as arrived.
        if (options.prewarmMount && options.render) {
          mountPrewarm = await options.prewarmMount(options.render);
          mountPrewarms.push(mountPrewarm);
        }
        return { anchor: destination, stages: [
          { stage: 'fetch', ms: fetched - request, bytes: contents.byteLength, assetId: 'route-guest' },
          { stage: 'instantiate', ms: instantiatedMs, assetId: 'route-guest' },
          ...(mountPrewarm ? [{ stage: 'upload' as const, ms: mountPrewarm.wallMs, assetId: 'route-guest-prewarm' }] : []),
        ] };
      } catch (error) {
        await disposeVisit();
        throw error;
      }
    },
    async leave(): Promise<Transition> {
      if (!guestEntity || !guest || home.enabled) throw new Error('Missing mounted guest');
      await disposeVisit();
      const anchor = homeAnchor();
      if (!anchor) throw new Error('Failed to restore resident home');
      return { anchor, releases: [{ resource: destination }] };
    },
  };
}

/** Standalone real-asset diagnostic route. Host-operated trips require their own observed anchors. */
export async function profileAssetRoute(options: AssetRouteOptions): Promise<ScenarioSummary[]> {
  const inputs: ScenarioInput[] = [];
  let sequence = 0;
  const memory = options.memory ?? (() => ({ gpuBytes: options.app.stats.vramTotalBytes, objects: options.app.assets.list().length }));
  const samplePhase = async (
    phase: ScenarioInput['phase'], iteration: number,
    drive: (draw: () => Promise<void>, elapsedActiveMs: () => number, rebaseline: () => Promise<void>) => Promise<Partial<Pick<ScenarioInput, 'trip' | 'memory' | 'stages' | 'releases'>> | void>,
  ) => {
    const frames: ScenarioFrame[] = [];
    const pending: { frame: number; read: () => Promise<number | null> }[] = [];
    const gpuSamples: { frame: number; ms: number }[] = [];
    let active = 0;
    let t = await nextFrame();
    let visibilityChanged = false;
    const onVisibility = () => { visibilityChanged = true; };
    document.addEventListener('visibilitychange', onVisibility);
    const draw = async () => {
      const frame = ++sequence;
      const hidden = document.hidden;
      const end = frames.length % 30 === 0 ? options.beginGpuTimer?.() : undefined;
      // Discard anything attributed to the gap before this draw, then keep only this draw's calls.
      options.driverMark?.();
      let stats: RenderSample;
      let driver: DriverSample | undefined;
      try {
        stats = options.render();
      } finally {
        driver = options.driverMark?.();
        if (end) pending.push({ frame, read: end() });
      }
      const next = await nextFrame();
      const frameMs = next - t;
      t = next;
      const phase = hidden || document.hidden ? 'hidden' : visibilityChanged ? 'recovering' : 'active';
      visibilityChanged = false;
      frames.push({ ...stats, frame, frameMs, phase, driver });
      if (phase === 'active') active += frameMs;
    };
    let extra;
    try {
      extra = await drive(draw, () => active, async () => { t = await nextFrame(); });
    } finally {
      document.removeEventListener('visibilitychange', onVisibility);
      // Read outside every captured interval and collect only matched results.
      await Promise.all(pending.map(async ({ frame, read }) => {
        const ms = await read();
        if (ms !== null) gpuSamples.push({ frame, ms });
      }));
    }
    inputs.push({ ...extra, phase, sessionId: options.sessionId, conditionId: options.conditionId, iteration, frames, gpuSamples });
  };
  const start = options.initialAngle ?? Math.PI / 4;
  for (const phase of ['cold-turn', 'hot-turn'] as const) {
    await samplePhase(phase, options.iteration, async draw => {
      for (let step = 1; step <= 120; step++) {
        options.pose(start + 2 * Math.PI * step / 120);
        await draw();
      }
    });
  }
  if (options.steady) {
    await samplePhase('steady', 1, async (draw, activeMs) => {
      while (activeMs() < 60_000) await draw();
    });
  }
  if (options.roundtrips) {
    const { visit, leave, homeAnchor } = options;
    if (!visit || !leave || !homeAnchor) throw new Error('Roundtrips require observed visit/return and home anchor hooks');
    for (let i = 1; i <= 5; i++) {
      await samplePhase('roundtrip', i, async (draw, _elapsed, rebaseline) => {
        const from = homeAnchor();
        const checkpoints: MemoryCheckpoint[] = [{ ...memory(), checkpoint: 'before' }];
        // Keep sampling while a fetch/mount/unmount is in flight. A JS stall during
        // an operation therefore stays in the active rAF series.
        const transition = async (action: () => Promise<Transition>) => {
          let finished = false;
          let result: Transition | undefined;
          let error: unknown;
          const completion = Promise.resolve().then(action).then(v => { result = v; }, e => { error = e; })
            .finally(() => { finished = true; });
          try {
            if (options.gateTransitionDraws) {
              // Let the transition finish without rendering, so the guest's first draw lands in
              // the measured window instead of being absorbed by the transition itself. This is
              // what isolates "first use after arriving", which a continuously drawing transition
              // cannot show.
              while (!finished) await nextFrame();
            } else {
              do { await draw(); } while (!finished);
            }
          } finally { await completion; }
          if (options.gateTransitionDraws) {
            // Re-baseline: without this the next frame's interval would span the whole gated
            // transition and report fetch/mount time as a first-draw stall.
            await rebaseline();
          }
          if (!result) throw error ?? new Error('Transition returned no observation');
          // Observed ready state gets a draw opportunity. Under gating, capture a short burst so
          // the first draw's GPU backlog, which lands one to two frames later, is inside the window.
          const burst = options.gateTransitionDraws ? Math.max(1, options.arrivalFrames ?? 30) : 1;
          for (let k = 0; k < burst; k++) await draw();
          return result;
        };
        try {
          const arrived = await transition(visit);
          if (!from || !arrived.anchor || arrived.anchor === from) throw new Error('Visit did not reach a different mounted anchor');
          checkpoints.push({ ...memory(), checkpoint: 'occupied' });
          const returned = await transition(leave);
          if (returned.anchor !== from || homeAnchor() !== from) throw new Error('Original anchor was not restored');
          checkpoints.push({ ...memory(), checkpoint: 'after-release' });
          return {
            trip: { from, via: arrived.anchor, returnedTo: returned.anchor }, memory: checkpoints,
            stages: [...arrived.stages ?? [], ...returned.stages ?? []],
            releases: arrived.releases || returned.releases ? [...arrived.releases ?? [], ...returned.releases ?? []] : undefined,
          };
        } catch (error) {
          await options.disposeVisit?.();
          throw error;
        }
      });
    }
  }
  return inputs.map(summarizeScenario);
}
