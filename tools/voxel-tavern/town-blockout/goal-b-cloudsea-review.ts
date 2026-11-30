import { AmbientLight, Color, DirectionalLight, Fog, HemisphereLight, PerspectiveCamera, Scene, WebGLRenderer } from 'three';
import { createFlightThrust } from '../../../src/shared/flight-thrust.js';
import { createGoalBStarportFlight } from './goal-b-cloudsea-flight.js';
import { createGoalBCloudSeaScene } from './goal-b-cloudsea-scene.js';
import { createDesktopLook } from './desktop-look.js';
import {createLocalFlightPractice,buildLocalActivityMarkers,cloudScenicGates} from './goal-b-local-exploration';

// Deliberately isolated review fixture. Production must inject canonical terrain and collision.
const center = { east: 320, north: 670 };
const supportAt = (east: number, north: number) => 500 + east * .015 + north * .01;
const contains = (point: { east: number; north: number }) => Math.hypot(point.east - center.east, point.north - center.north) <= 180;
const scene = new Scene();
scene.background = new Color('#a8c8cb'); scene.fog = new Fog('#a8c8cb', 180, 650);
const candidate = createGoalBCloudSeaScene({ center, supportAt, seed: 20270102 }); scene.add(candidate.group);
scene.add(new AmbientLight('#dce8e7', 1.25), new HemisphereLight('#e5f1ed', '#51636a', .9));
const sun = new DirectionalLight('#fff0d0', 2.1); sun.position.set(-80, 150, 35); scene.add(sun);
const renderer = new WebGLRenderer({ antialias: true }); renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.domElement.tabIndex = 0; renderer.domElement.setAttribute('aria-label', '云海星港第一人称审查');
document.querySelector('#scene')!.append(renderer.domElement);
const camera = new PerspectiveCamera(66, 1, .08, 900);
const output = document.querySelector<HTMLOutputElement>('#status')!;
const keys = new Set<string>(); let foot = { east: center.east + 21, north: center.north + 19, height: supportAt(center.east + 21, center.north + 19) };
let yaw = -Math.PI / 2, pitch = 0, assembled = false, airborne = false, walked = 0, rejected = 0, last = performance.now();
const thrust = createFlightThrust(600);
const flight = createGoalBStarportFlight(candidate.starport, {
  thrust,
  world: {
    surfaceAt(east, north) { return contains({ east, north }) ? { height: supportAt(east, north), kind: 'snow' as const, slopeDegrees: 2, obstacleAhead: 0 } : undefined; },
    sweep: () => undefined, contains,
    recoveryAt: () => ({ east: center.east, north: center.north, height: supportAt(center.east, center.north) }),
  },
});
const runwaySurvey = flight.survey();
const practice=createLocalFlightPractice(cloudScenicGates(flight.runway),false);
const markers=buildLocalActivityMarkers([],practice.gates);scene.add(markers.group);
const look = createDesktopLook(renderer.domElement, () => true, (dyaw, dpitch) => {
  yaw += dyaw; pitch = Math.max(-1.2, Math.min(1.2, pitch + dpitch));
});
const parts = ['snow-wing', 'booster', 'navigation-core'] as const;
let partIndex = 0,launchArmed=false;
const atRunway=()=>Math.hypot(foot.east-flight.runway.start.east,foot.north-flight.runway.start.north)<.7&&Math.abs(foot.height-flight.runway.start.height)<.08;
let lastAction = 'idle';
function handleKey(code: string, input: 'keyboard' | 'touch' = 'keyboard') {
  if (code === 'KeyE' && !airborne) {
    if (assembled && atRunway()) {
      launchArmed=true;lastAction='已就位，按住 Shift/加力启动滑跑';return;
    }
    const focused = candidate.assemblyActivity.focus(foot);
    lastAction = `E:${focused.accepted ? 'focused' : focused.reason}`;
    if (candidate.assemblyActivity.snapshot().state !== 'active') {
      const started = candidate.assemblyActivity.start(input, performance.now());
      lastAction += `/${started.accepted ? 'started' : started.reason}`;
    }
  }
  if (code === 'Digit1' || code === 'Digit2' || code === 'Digit3') {
    const requestedIndex = Number(code.at(-1)) - 1;
    if (requestedIndex === partIndex && partIndex < parts.length) {
      const result = candidate.assemblyActivity.install(parts[requestedIndex]!, input, performance.now());
      if (result.accepted) partIndex++;
      assembled = partIndex === parts.length;
      lastAction = `${code}:${result.accepted ? result.stage : result.reason}`;
    }
  }
  if(code==='KeyR'&&launchArmed){launchArmed=false;lastAction='取消起飞预备';return;}
  if (code === 'KeyR' && flight.snapshot()?.phase === 'recovering') { flight.skipRecovery(); airborne = false;practice.reset(); }
}
addEventListener('keydown', event => {
  if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft', 'ShiftRight'].includes(event.code)) { keys.add(event.code); event.preventDefault(); }
  if (!event.repeat && ['KeyE', 'KeyR', 'Digit1', 'Digit2', 'Digit3'].includes(event.code)) handleKey(event.code);
});
addEventListener('keyup', event => keys.delete(event.code)); addEventListener('blur', () => keys.clear());
document.querySelectorAll<HTMLButtonElement>('[data-hold]').forEach(button => {
  const code = button.dataset.hold!;
  button.addEventListener('pointerdown', event => { event.preventDefault(); button.setPointerCapture(event.pointerId); keys.add(code); });
  const release = (event: PointerEvent) => { event.preventDefault(); keys.delete(code); };
  button.addEventListener('pointerup', release); button.addEventListener('pointercancel', release);
  button.addEventListener('lostpointercapture', () => keys.delete(code));
});
document.querySelectorAll<HTMLButtonElement>('[data-action]').forEach(button => {
  button.addEventListener('click', () => handleKey(button.dataset.action!, 'touch'));
});
function resize() { renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }
resize(); addEventListener('resize', resize);
function walk(east: number, north: number) {
  const dx = east - foot.east, dn = north - foot.north, distance = Math.hypot(dx, dn);
  const steps = Math.max(1, Math.ceil(distance / .08));
  for (let i = 1; i <= steps; i++) {
    const t = i / steps, e = foot.east + dx * t, n = foot.north + dn * t, height = supportAt(e, n);
    if (!candidate.isWalkable(e, n, .28) || !contains({ east: e, north: n })) { rejected++; return; }
    foot = { east: e, north: n, height }; 
  }
  walked += distance;
}
let disposed=false,raf=0;
function frame(now: number) {
  const dt = Math.min(.05, Math.max(0, (now - last) / 1000)); last = now;
  const flightInput = { throttle: keys.has('ShiftLeft') || keys.has('ShiftRight') ? 'full' as const : 'off' as const,
    turn: Number(keys.has('KeyD')) - Number(keys.has('KeyA')), pitch: Number(keys.has('KeyW')) - Number(keys.has('KeyS')) };
  if(launchArmed&&!atRunway())launchArmed=false;
  if(launchArmed&&flightInput.throttle==='full'){
    launchArmed=false;
    if(flight.launchRunway(true,flight.runway.start)){airborne=true;practice.start(flight.runway.start);lastAction='主动加力起飞';}
  }
  if (airborne) {
    const state = flight.advance(dt, flightInput);
    if (state) { foot = { east: state.point.east, north: state.point.north, height: state.point.height }; yaw = state.heading; airborne = state.phase !== 'landed';practice.update(foot,dt,airborne,state.phase==='recovering'); }
  } else {
    const f = Number(keys.has('KeyW')) - Number(keys.has('KeyS')), s = Number(keys.has('KeyD')) - Number(keys.has('KeyA'));
    if (f || s) { const speed = keys.has('ShiftLeft') || keys.has('ShiftRight') ? 7 : 3.8, scale = dt * speed / Math.hypot(f, s);
      walk(foot.east + scale * (f * Math.sin(yaw) + s * Math.cos(yaw)), foot.north + scale * (f * Math.cos(yaw) - s * Math.sin(yaw))); }
    if (!assembled) {
      candidate.assemblyActivity.focus(foot, true);
      if (candidate.assemblyActivity.snapshot().state === 'idle' && partIndex > 0) partIndex = 0;
    }
  }
  candidate.update(now, { daylight: .72, goldenHour: .35 });
  camera.position.set(foot.east, foot.height + 1.65, -foot.north);
  camera.lookAt(foot.east + Math.sin(yaw) * Math.cos(pitch), foot.height + 1.65 + Math.sin(pitch), -foot.north - Math.cos(yaw) * Math.cos(pitch));
  renderer.render(scene, camera);
  const status = flight.snapshot();
  output.value = `${airborne ? '飞行' : '步行'} · ${foot.east.toFixed(1)}, ${foot.north.toFixed(1)}, ${foot.height.toFixed(1)}m · 装配${partIndex}/3(${candidate.assemblyActivity.snapshot().state}) · ${status?.phase ?? 'idle'} · 飞行${(status?.metres ?? 0).toFixed(0)}m · 拒步${rejected} · ${lastAction} · 观景飞行环 ${practice.snapshot().count}/3`;
  document.dispatchEvent(new CustomEvent('goal-b-cloudsea-frame', { detail: { foot, yaw, pitch, airborne, assembled,launchArmed, walked, rejected, flight: status,
    practice:practice.snapshot(),runway: flight.runway, survey: runwaySurvey, drawCalls: renderer.info.render.calls, triangles: renderer.info.render.triangles, fixture: true } }));
  if(!disposed)raf=requestAnimationFrame(frame);
}
raf=requestAnimationFrame(frame);
addEventListener('pageshow',event=>{if(event.persisted)location.reload();});
addEventListener('pagehide', () => { if(disposed)return;disposed=true;cancelAnimationFrame(raf);keys.clear();look.release();practice.dispose();markers.dispose(); candidate.dispose(); flight.dispose(); renderer.dispose(); });
