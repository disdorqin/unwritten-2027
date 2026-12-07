/**
 * Q2 real GPU harness — one-shot, non-production API validation scene.
 *
 * Creates an isolated PlayCanvas 2.24.3 Application on a dedicated canvas,
 * loads a REAL GLB (tavern / forest / C-line baked housing), and records
 * FIRST-HAND evidence from the real device:
 *   - backend / renderer / KHR_parallel_shader_compile (feature detection)
 *   - real draw calls + primitive(triangle) count from app.stats
 *   - cold-first-render CPU ms (shader compile + upload on first frame)
 *   - asset load / GLB parse / entity-instantiate wall time
 *   - a PNG screenshot of the actual rendered frame (pixel evidence)
 *
 * It does NOT create a second persistent renderer for the game, does not touch
 * AB's pipeline.ts / vertical-slice-main.ts, and is never used as a production
 * FPS number. A software backend is labelled, never sold as RTX4060.
 */
import * as pc from 'playcanvas';
import {
  detectPcCapabilities,
  WebglProgramProbe,
  type PcGraphicsDevicePort,
} from '../../src/client/engine/rendering/q2/pc-shader-adapter';

export interface HarnessEvidence {
  label: string;
  glbUrl: string;
  startedAt: string;
  device: ReturnType<typeof detectPcCapabilities>;
  load: { fetchParseMs: number | null; instantiateMs: number | null; bytes: number | null; error: string | null };
  warm: {
    status: 'rendered' | 'failed' | 'skipped';
    coldFirstFrameCpuMs: number | null;
    draws: number | null;
    triangles: number | null;
    frameMs: number | null;
    error: string | null;
  };
  shaderPort: {
    backend: string;
    parallelAvailable: boolean;
    evidenceSource: string | null;
    linkStatus: boolean | null;
    error: string | null;
  };
  screenshotDataUrl: string | null;
  note: string;
}

const diag = document.getElementById('diag') as HTMLDivElement;
const canvas = document.getElementById('app-canvas') as HTMLCanvasElement;

function say(text: string): void {
  diag.textContent = text;
}

function unmaskedRenderer(device: pc.GraphicsDevice): { renderer: string | null; vendor: string | null } {
  const raw = device as unknown as { gl?: WebGL2RenderingContext; renderer?: string };
  if (raw.gl && typeof raw.gl.getExtension === 'function') {
    try {
      const ext = raw.gl.getExtension('WEBGL_debug_renderer_info') as { UNMASKED_RENDERER_WEBGL?: number; UNMASKED_VENDOR_WEBGL?: number } | null;
      if (ext?.UNMASKED_RENDERER_WEBGL !== undefined) {
        return {
          renderer: String(raw.gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) ?? ''),
          vendor: String(raw.gl.getParameter(ext.UNMASKED_VENDOR_WEBGL) ?? ''),
        };
      }
    } catch { /* renderer disclosure optional */ }
  }
  return { renderer: raw.renderer ?? null, vendor: null };
}

function devicePort(device: pc.GraphicsDevice): PcGraphicsDevicePort {
  const raw = device as unknown as {
    isWebGL2: boolean; isWebGPU: boolean; gl?: WebGL2RenderingContext;
    extParallelShaderCompile?: { COMPLETION_STATUS_KHR: number }; renderer?: string;
  };
  return {
    isWebGL2: raw.isWebGL2 === true,
    isWebGPU: raw.isWebGPU === true,
    gl: raw.gl,
    extParallelShaderCompile: raw.extParallelShaderCompile,
    renderer: raw.renderer,
  };
}

interface HarnessRequest {
  glbUrl: string;
  label: string;
}

/** Run one real GLB load + first real render; resolve with evidence. */
async function runOne(app: pc.Application, camera: pc.Entity, req: HarnessRequest): Promise<HarnessEvidence> {
  const device = app.graphicsDevice;
  const info = unmaskedRenderer(device);
  // Shader chunk version is read from the real device's ShaderChunks instance.
  let chunkVersion: string | null = null;
  try { chunkVersion = (device as unknown as { shaderChunksVersion?: string }).shaderChunksVersion ?? null; } catch { /* absent */ }
  const caps = detectPcCapabilities(devicePort(device), {
    renderer: info.renderer,
    shaderChunksVersion: chunkVersion,
    hasGlslChunks: true,
    hasWgslChunks: true,
  });

  const evidence: HarnessEvidence = {
    label: req.label,
    glbUrl: req.glbUrl,
    startedAt: new Date().toISOString(),
    device: caps,
    load: { fetchParseMs: null, instantiateMs: null, bytes: null, error: null },
    warm: { status: 'skipped', coldFirstFrameCpuMs: null, draws: null, triangles: null, frameMs: null, error: null },
    shaderPort: { backend: caps.backend, parallelAvailable: caps.parallelCompileAvailable, evidenceSource: null, linkStatus: null, error: null },
    screenshotDataUrl: null,
    note: 'One-shot isolated API validation scene; NOT a production FPS number.',
  };

  // Real GLB fetch + PlayCanvas container parse.
  // Use the same asset.once('load'/'error') path AB's registry uses — the
  // loadFromUrl callback form is deprecated in 2.24 and can leave a promise
  // pending when a resource-level error fires only on the asset emitter.
  const t0 = performance.now();
  const asset = await new Promise<pc.Asset>((resolve, reject) => {
    const a = new pc.Asset(req.label, 'container', { url: req.glbUrl });
    const timer = setTimeout(() => {
      a.off('load'); a.off('error');
      reject(new Error('asset-load-timeout-60s'));
    }, 60_000);
    a.once('load', () => { clearTimeout(timer); resolve(a); });
    a.once('error', (err: unknown) => { clearTimeout(timer); reject(new Error(`asset-load-error: ${String(err)}`)); });
    app.assets.add(a);
    app.assets.load(a);
  });
  const t1 = performance.now();
  evidence.load.fetchParseMs = t1 - t0;
  const resource = asset.resource as pc.ContainerResource;
  evidence.load.bytes = resource.renders?.length ?? null;

  // Real entity instantiation from real mesh instances.
  const t2 = performance.now();
  const entity = resource.instantiateRenderEntity();
  app.root.addChild(entity);
  const t3 = performance.now();
  evidence.load.instantiateMs = t3 - t2;

  // Fit camera to the real scene bounds from actual render components, and
  // count REAL triangles from the instantiated mesh instances. app.stats no
  // longer maintains frame.primitives in 2.24.3 (verified in engine source),
  // so geometry facts are read first-hand from mesh.primitive[0].count.
  const renders = entity.findComponents('render') as pc.RenderComponent[];
  let maxExtent = 5;
  const center = new pc.Vec3();
  let boundsCount = 0;
  let realTriangles = 0;
  for (const r of renders) {
    for (const mi of r.meshInstances ?? []) {
      const aabb = mi.aabb;
      if (aabb) {
        center.add(aabb.center);
        boundsCount += 1;
        maxExtent = Math.max(maxExtent, aabb.center.length() + aabb.halfExtents.length());
      }
      // Mesh.primitive[0].count is the index (or vertex) count; real meshes
      // instantiated from GLB are indexed. Divide by 3 for triangles.
      const prim = mi.mesh?.primitive?.[0] as
        | { count?: number; indexed?: boolean } | undefined;
      if (prim?.indexed && typeof prim.count === 'number') {
        realTriangles += Math.floor(prim.count / 3);
      }
    }
  }
  if (boundsCount > 0) center.mulScalar(1 / boundsCount);
  camera.setPosition(center.x + maxExtent * 0.9, center.y + maxExtent * 0.55, center.z + maxExtent * 0.9);
  camera.lookAt(center);

  // Cold first render: disable autoRender, request exactly one frame, wait for
  // frameend. This is the SAME one-shot path AB uses in RenderPipeline.warmShaders.
  let capturedFrame: string | null = null;
  const warm = await new Promise<{ cpu: number | null; draws: number | null; tris: number | null; frame: number | null }>((resolve) => {
    const wasAuto = app.autoRender;
    const onEnd = () => {
      app.off('frameend', onEnd);
      app.autoRender = wasAuto;
      // PlayCanvas fires 'frameend' BEFORE stats.frameEnd(). app.stats is still
      // the PREVIOUS frame's snapshot at this point. The device's first-hand
      // per-frame counter is still live here; read it now, then defer one task
      // to read the committed app.stats (drawCalls.total / frame.primitives).
      const rawDevice = device as unknown as { _drawCallsPerFrame?: number };
      const liveDraws = typeof rawDevice._drawCallsPerFrame === 'number' ? rawDevice._drawCallsPerFrame : null;
      // Capture INSIDE frameend: WebGL default framebuffer is cleared after
      // compositing, so a later toDataURL() can return an empty frame.
      try { capturedFrame = canvas.toDataURL('image/png'); } catch { /* optional */ }
      setTimeout(() => {
        const s = app.stats as unknown as {
          cpuRenderTime?: number; drawCallCount?: number; primitiveCount?: number; frameTime?: number;
          frame?: { primitives?: number; ms?: number };
          drawCalls?: { total?: number };
        };
        resolve({
          cpu: typeof s.cpuRenderTime === 'number' ? s.cpuRenderTime : null,
          draws: liveDraws ?? (typeof s.drawCallCount === 'number' ? s.drawCallCount : null),
          // First-hand geometry count from instantiated meshes, not the
          // stale app.stats.frame.primitives (unused in 2.24.3).
          tris: realTriangles > 0 ? realTriangles : null,
          frame: typeof s.frameTime === 'number' ? s.frameTime : null,
        });
      }, 0);
    };
    app.on('frameend', onEnd);
    app.autoRender = false;
    app.renderNextFrame = true;
  });
  evidence.warm = {
    status: warm.draws !== null ? 'rendered' : 'failed',
    coldFirstFrameCpuMs: warm.cpu,
    draws: warm.draws,
    triangles: warm.tris,
    frameMs: warm.frame,
    error: null,
  };

  // First-hand shader evidence: take a REAL glProgram from the device's program
  // cache via the first render's material, then read LINK_STATUS. We search the
  // device shaderCache for a linked program created by the real render.
  if (caps.backend === 'webgl2' && devicePort(device).gl) {
    const gl = devicePort(device).gl!;
    // PlayCanvas 2.24 caches ShaderInstance in device._shaderCache; the actual
    // WebGLProgram lives on the instance's implementation. Walk both shapes
    // and never fabricate a program: absent a REAL program, stay unverifiable.
    const rawDevice = device as unknown as {
      _shaderCache?: Map<unknown, unknown>;
      shaderCache?: Map<unknown, unknown>;
    };
    const candidates: unknown[] = [
      ...(rawDevice._shaderCache ? [...rawDevice._shaderCache.values()] : []),
      ...(rawDevice.shaderCache ? [...rawDevice.shaderCache.values()] : []),
    ];
    const extractProgram = (value: unknown): WebGLProgram | null => {
      if (!value || typeof value !== 'object') return null;
      const v = value as Record<string, unknown>;
      if (v.glProgram instanceof WebGLProgram) return v.glProgram;
      for (const key of ['impl', 'shader', 'instance', 'webglShader']) {
        const nested = extractProgram(v[key]);
        if (nested) return nested;
      }
      return null;
    };
    let realProgram: WebGLProgram | null = null;
    for (const candidate of candidates) {
      realProgram = extractProgram(candidate);
      if (realProgram) break;
    }
    // Read LINK_STATUS from the REAL program bound after our own render. A
    // program in the device cache may be from an earlier frame (or already
    // destroyed); the bound one is first-hand and guaranteed to have been
    // used by the frame we just measured.
    const bound = gl.getParameter(gl.CURRENT_PROGRAM) as WebGLProgram | null;
    const chosen = bound ?? realProgram;
    if (chosen) {
      const probe = new WebglProgramProbe(devicePort(device), chosen);
      // Poll COMPLETION_STATUS_KHR non-blockingly, but cap the wait: an
      // indefinitely-pending program stays unverifiable, never claimed ready.
      const deadline = performance.now() + 5000;
      while (!probe.isComplete() && performance.now() < deadline) {
        await new Promise((r) => setTimeout(r, 16)); // non-blocking yield
      }
      const ev = probe.evidence();
      evidence.shaderPort.evidenceSource = ev.source;
      evidence.shaderPort.linkStatus = ev.linkStatus;
      evidence.shaderPort.error = ev.error ?? (bound ? null : 'cache-program-lookup-fallback');
    } else {
      evidence.shaderPort.error = 'no-real-glProgram-in-device-cache-or-gl-state';
    }
  }

  // Pixel evidence captured inside frameend (see above).
  evidence.screenshotDataUrl = capturedFrame;

  // Clean this one-shot scene before the next asset (serial GPU).
  app.root.removeChild(entity);
  entity.destroy();
  asset.unload();
  return evidence;
}

async function main(): Promise<void> {
  const params = new URLSearchParams(location.search);
  const glbUrls = params.getAll('glb');
  const labels = params.getAll('label');
  if (glbUrls.length === 0) {
    say('ERROR: no ?glb= parameter');
    (window as unknown as { __Q2_HARNESS__: unknown }).__Q2_HARNESS__ = { error: 'no-glb' };
    return;
  }

  // PlayCanvas 2.24 REQUIRES an async createGraphicsDevice before Application.
  // Constructing Application with the deprecated graphicsDeviceOptions form
  // creates a second implicit device whose context is lost on the first GLB
  // upload. Force WebGL2 here: the harness probes WebGL2 program LINK_STATUS
  // and KHR_parallel_shader_compile, both first-hand device facts.
  say('creating WebGL2 graphics device…');
  const device = await pc.createGraphicsDevice(canvas, {
    deviceTypes: [pc.DEVICETYPE_WEBGL2],
    // Headless ANGLE/D3D11 reports FRAMEBUFFER_UNSUPPORTED for an MSAA
    // framebuffer in this environment; real GPU evidence must not be blocked
    // by a sample-count the harness does not need. Diagnostics record this.
    antialias: false,
    alpha: false,
    powerPreference: 'high-performance',
  });
  device.maxPixelRatio = 1;
  const app = new pc.Application(canvas, {
    graphicsDevice: device,
    keyboard: new pc.Keyboard(window),
    mouse: new pc.Mouse(canvas),
  });
  app.setCanvasFillMode(pc.FILLMODE_NONE);
  app.setCanvasResolution(pc.RESOLUTION_AUTO);
  canvas.width = 960;
  canvas.height = 540;
  app.resizeCanvas();
  app.start();

  // Minimal diagnostic: device + one real empty frame, no asset I/O. This
  // separates a device/init problem from a GLB-load problem.
  if (params.has('probe')) {
    say('probe: rendering one empty frame…');
    const probe = await new Promise<string>((resolve) => {
      const onEnd = () => { app.off('frameend', onEnd); resolve('frameend'); };
      app.on('frameend', onEnd);
      app.renderNextFrame = true;
      setTimeout(() => resolve('timeout'), 8000);
    });
    const gl = (device as unknown as { gl?: WebGL2RenderingContext }).gl;
    const ext = gl?.getExtension('WEBGL_debug_renderer_info');
    const probeResult = {
      probe,
      backend: device.deviceType,
      hasGl: Boolean(gl),
      renderer: ext && gl ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : null,
      parallel: Boolean(gl?.getExtension('KHR_parallel_shader_compile')),
      stats: {
        drawCalls: app.stats.drawCallCount,
        primitives: app.stats.primitiveCount,
        frameMs: app.stats.frameTime,
      },
    };
    (window as unknown as { __Q2_HARNESS__: unknown }).__Q2_HARNESS__ = { ok: true, probe: probeResult };
    say(`PROBE ${JSON.stringify(probeResult).slice(0, 240)}`);
    return;
  }

  const camera = new pc.Entity('q2-harness-camera');
  camera.addComponent('camera', { clearColor: new pc.Color(0.06, 0.07, 0.1), nearClip: 0.1, farClip: 100000 });
  app.root.addChild(camera);
  const light = new pc.Entity('q2-harness-light');
  light.addComponent('light', { type: 'directional', intensity: 1.2, castShadows: false });
  app.root.addChild(light);

  const results: HarnessEvidence[] = [];
  for (let i = 0; i < glbUrls.length; i += 1) {
    say(`loading ${labels[i] ?? glbUrls[i]} (${i + 1}/${glbUrls.length})…`);
    try {
      const ev = await runOne(app, camera, { glbUrl: glbUrls[i]!, label: labels[i] ?? `asset-${i}` });
      results.push(ev);
      say(`${ev.label}: draws=${ev.warm.draws} tris=${ev.warm.triangles} cold=${ev.warm.coldFirstFrameCpuMs?.toFixed(2)}ms renderer=${ev.device.renderer}`);
    } catch (err) {
      results.push({
        label: labels[i] ?? `asset-${i}`, glbUrl: glbUrls[i]!, startedAt: new Date().toISOString(),
        device: detectPcCapabilities(devicePort(app.graphicsDevice)),
        load: { fetchParseMs: null, instantiateMs: null, bytes: null, error: String(err) },
        warm: { status: 'failed', coldFirstFrameCpuMs: null, draws: null, triangles: null, frameMs: null, error: String(err) },
        shaderPort: { backend: 'unknown', parallelAvailable: false, evidenceSource: null, linkStatus: null, error: String(err) },
        screenshotDataUrl: null, note: 'load/render failed; see error',
      });
    }
  }
  app.destroy();
  (window as unknown as { __Q2_HARNESS__: unknown }).__Q2_HARNESS__ = { ok: true, results };
  say(`DONE (${results.length} assets). See window.__Q2_HARNESS__.`);
}

main().catch((err) => {
  say(`FATAL: ${String(err)}`);
  (window as unknown as { __Q2_HARNESS__: unknown }).__Q2_HARNESS__ = { ok: false, error: String(err) };
});
