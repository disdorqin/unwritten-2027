import { Application, Color, Entity, Vec3, createGraphicsDevice, DEVICETYPE_WEBGL2 } from 'playcanvas';
import { ContainerRegistry } from '../../src/client/engine/assets/registry';
import { createX01MissionScene } from '../../src/client/engine/space/x01-mission-scene';
import { browserAllowsNewSpaceResources } from '../../src/client/engine/player/space-device-admission';
import { createSpaceMissionInput, type SpaceMissionSceneLease } from '../../src/client/engine/player/space-mission-input';
import { x01LandingKitPins } from '../../src/shared/world-v4/space/x01-landing-kit-pins';
import type { SpaceMissionPresentation } from '../../src/client/engine/network/space-mission-bridge';

const assert = (condition: unknown, message: string) => { if (!condition) throw new Error(message); };
const projection: SpaceMissionPresentation = {
  domainId: 'weiyang-hub', domainRevision: 1, missionId: 'x01-gpu-fixture', shipId: 'x01-expedition-01',
  generation: 1, departureEventId: 'x01-gpu-fixture-departure', inputSequence: 1, hostTick: 1, missionTick: 0,
  outcome: 'active', role: 'expedition', fuel: 1000, wave: 1,
  body: { frame: 'uw-system-01', position: { x: 0, y: 0, z: 0 }, velocity: { x: 0, y: 0, z: 0 },
    orientation: { x: 0, y: 0, z: 0, w: 1 }, angularVelocity: { x: 0, y: 0, z: 0 } },
  actors: [
    { id: 'player', role: 'expedition', team: 'allied', position: { x: 0, y: 0, z: 0 },
      orientation: { x: 0, y: 0, z: 0, w: 1 }, shield: 100, hull: 100 },
    { id: 'interceptor-fixture', role: 'interceptor', team: 'hostile', position: { x: 15, y: 2, z: -5 },
      orientation: { x: 0, y: 0, z: 0, w: 1 }, shield: 60, hull: 80 },
    { id: 'escort-fixture', role: 'escort', team: 'allied', position: { x: -12, y: -2, z: -8 },
      orientation: { x: 0, y: 0, z: 0, w: 1 }, shield: 80, hull: 100 },
    { id: 'engineering-fixture', role: 'transport-engineering', team: 'allied', position: { x: 0, y: 12, z: -25 },
      orientation: { x: 0, y: 0, z: 0, w: 1 }, shield: 80, hull: 100 },
  ],
  bolts: [{ id: 11, team: 'allied', position: { x: 3, y: 0, z: -18 }, velocity: { x: 0, y: 0, z: -1 } }],
};

async function sha256(bytes: ArrayBuffer) {
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map(value => value.toString(16).padStart(2, '0')).join('');
}

async function runX01MissionSceneGpu() {
  const canvas = document.querySelector<HTMLCanvasElement>('#x01-canvas')!;
  const device = await createGraphicsDevice(canvas, { deviceTypes: [DEVICETYPE_WEBGL2], antialias: false, alpha: false });
  const gl = (device as unknown as { gl: WebGL2RenderingContext }).gl;
  assert(device.isWebGL2, 'expected a real PlayCanvas WebGL2 graphics device');
  const rendererInfo = gl.getExtension('WEBGL_debug_renderer_info');
  const renderer = rendererInfo ? String(gl.getParameter(rendererInfo.UNMASKED_RENDERER_WEBGL)) : String(gl.getParameter(gl.RENDERER));
  const app = new Application(canvas, { graphicsDevice: device });
  app.autoRender = false;
  app.scene.ambientLight = new Color(.65, .65, .68);
  const camera = new Entity('x01-harness-camera');
  camera.addComponent('camera', { clearColor: new Color(.018, .025, .04), nearClip: .05, farClip: 900, fov: 62 });
  camera.setPosition(0, 5, 24); camera.lookAt(new Vec3(0, 0, -8)); app.root.addChild(camera);
  const sun = new Entity('x01-harness-light');
  sun.addComponent('light', { type: 'directional', intensity: 1.25, castShadows: false }); sun.setEulerAngles(38, 28, 0); app.root.addChild(sun);
  const containers = new ContainerRegistry(app, 0, 0);
  const errors: string[] = [];
  const admitted = browserAllowsNewSpaceResources();
  const scene = createX01MissionScene(app, containers, error => errors.push(String(error)), admitted);
  if (!admitted) {
    try {
      scene.update(projection, 1 / 60);
      await new Promise(resolve => setTimeout(resolve, 150));
      return { admitted, scene: scene.diagnostics(), lease: !!scene.lease(projection), errors,
        scope: 'isolated active projection fixture, Chromium mobile emulation; not a handset or campaign verdict' };
    } finally { scene.dispose(); containers.clear(); app.destroy(); }
  }
  let current: SpaceMissionPresentation | undefined = projection;
  const sent: unknown[] = [];
  let lease: SpaceMissionSceneLease | undefined;
  const input = createSpaceMissionInput({
    owner: () => current,
    scene: () => lease,
    allowed: () => !document.hidden,
    send: pilot => { sent.push(pilot); return true; },
    release: () => true,
  });
  let blurDisarmed = false;
  const onBlur = () => { input.disarm(); blurDisarmed = !input.armed(); };
  window.addEventListener('blur', onBlur);
  const frame = () => {
    scene.update(current, 1 / 60);
    lease = current ? scene.lease(current) : undefined;
    if (lease) scene.applyCamera(camera);
  };
  app.on('update', frame);
  app.start();

  const draw = (readPixels = false) => new Promise<{ draws: number; pixels?: Uint8Array }>(resolve => {
    app.once('frameend', () => {
      const pixels = readPixels ? new Uint8Array(gl.drawingBufferWidth * gl.drawingBufferHeight * 4) : undefined;
      if (pixels) gl.readPixels(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      resolve({ draws: (device as unknown as { _drawCallsPerFrame: number })._drawCallsPerFrame, pixels });
    });
    app.renderNextFrame = true;
  });
  const changedPixels = (a: Uint8Array, b: Uint8Array) => {
    let changed = 0, difference = 0;
    for (let i = 0; i < a.length; i += 4) {
      const delta = Math.abs(a[i]! - b[i]!) + Math.abs(a[i + 1]! - b[i + 1]!) + Math.abs(a[i + 2]! - b[i + 2]!);
      if (delta > 6) changed++;
      difference += delta;
    }
    return { changed, meanRgbDelta: difference / (a.length / 4 * 3) };
  };
  const resources = x01LandingKitPins.map(async pin => {
    const response = await fetch(pin.uri, { cache: 'no-store' });
    assert(response.ok, `HTTP ${response.status} ${pin.uri}`);
    const bytes = await response.arrayBuffer();
    assert(bytes.byteLength === pin.bytes, `byte count mismatch: ${pin.uri}`);
    const actual = await sha256(bytes);
    assert(actual === pin.sha256, `SHA-256 mismatch: ${pin.uri}`);
    return { uri: pin.uri, status: response.status, bytes: bytes.byteLength, sha256: actual };
  });
  try {
    const empty = await draw(true);
    const started = performance.now();
    for (let i = 0; i < 600 && scene.diagnostics().ready !== true; i++) await draw();
    const mountMs = performance.now() - started;
    assert(scene.diagnostics().ready, `GLB scene did not become ready: ${JSON.stringify(scene.diagnostics())}`);
    const loaded = await Promise.all(resources);
    await draw();
    const rendered = await draw(true);
    const pixel = changedPixels(empty.pixels!, rendered.pixels!);
    assert(rendered.draws > 0, 'mission scene produced zero WebGL draw calls');
    assert(pixel.changed > 250, `mission scene framebuffer did not change: ${JSON.stringify(pixel)}`);
    const screenshotDataUrl = canvas.toDataURL('image/png');
    assert(lease?.ready() === true, 'scene did not produce a live matching lease');
    assert(scene.diagnostics().actors === projection.actors.length + projection.bolts.length, 'not every actor and bolt was instantiated');

    assert(input.keyDown('KeyW'), 'real mission input rejected W after scene lease');
    assert(input.update(), 'mission input did not emit a control frame');
    const beforeBlur = input.armed();
    window.dispatchEvent(new Event('blur'));
    assert(beforeBlur && blurDisarmed && !input.armed(), 'blur did not disarm mission control');

    const cameraPosition = camera.getPosition();
    const active = scene.diagnostics();
    current = undefined; input.disarm(); scene.clear(); await draw();
    const retired = scene.diagnostics();
    assert(retired.active === false && retired.actors === 0, 'scene clear left actor instances mounted: ' + JSON.stringify(retired));
    scene.dispose(); containers.clear(); await draw();
    assert(containers.residencyDiagnostics.liveInstances === 0, 'scene clear leaked loaded container instances');
    const summary = { renderer, backend: 'webgl2', resolution: [gl.drawingBufferWidth, gl.drawingBufferHeight], loaded,
      mountMs, draws: rendered.draws, pixels: pixel, actors: active.actors, leaseReady: true, camera: { x: cameraPosition.x, y: cameraPosition.y, z: cameraPosition.z },
      inputSent: sent, blurDisarmed, retired, registry: containers.residencyDiagnostics, errors, screenshotDataUrl,
      scope: 'isolated fixture projection; no Presence or campaign authority' };
    assert(errors.length === 0, 'scene mount error: ' + errors.join('; '));
    return summary;
  } finally {
    current = undefined; input.disarm(); window.removeEventListener('blur', onBlur); app.off('update', frame);
    scene.dispose(); containers.clear(); app.destroy();
  }
}

(window as unknown as { runX01MissionSceneGpu: typeof runX01MissionSceneGpu }).runX01MissionSceneGpu = runX01MissionSceneGpu;
