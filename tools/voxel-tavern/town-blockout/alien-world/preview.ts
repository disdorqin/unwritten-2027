import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GOAL_A_DOMAINS } from './core/goal-a-domains';
import { isBodyBlocked } from './geometry/collision';
import { createGoalARegionScene, supportAtRegion, type GoalARegionScene } from './geometry/goal-a-region';

const $ = <T extends HTMLElement>(id: string): T => {
  const node = document.getElementById(id);
  if (!node) throw new Error(`missing preview control #${id}`);
  return node as T;
};

const canvas = $('world') as HTMLCanvasElement;
const domainSelect = $('domain') as HTMLSelectElement;
const lodSelect = $('lod') as HTMLSelectElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
renderer.setSize(window.innerWidth, window.innerHeight, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.background = new THREE.Color('#14191d');
scene.fog = new THREE.FogExp2('#323538', 0.00125);
const camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.1, 1400);
const ambient = new THREE.HemisphereLight('#c2d1d1', '#342c27', 1.75);
scene.add(ambient);
const key = new THREE.DirectionalLight('#ffd7aa', 3.2);
key.position.set(-180, 260, 130);
key.castShadow = true;
key.shadow.mapSize.set(1024, 1024);
key.shadow.camera.left = -280;
key.shadow.camera.right = 280;
key.shadow.camera.top = 280;
key.shadow.camera.bottom = -280;
scene.add(key);
const fill = new THREE.DirectionalLight('#81b6c8', 0.7);
fill.position.set(240, 120, -220);
scene.add(fill);

const orbit = new OrbitControls(camera, renderer.domElement);
orbit.enableDamping = true;
orbit.dampingFactor = 0.06;
orbit.target.set(256, 25, -256);
orbit.minDistance = 12;
orbit.maxDistance = 850;
orbit.maxPolarAngle = Math.PI * 0.49;
camera.position.set(430, 255, 150);
orbit.update();

let active: GoalARegionScene | undefined;
let activeDomain = GOAL_A_DOMAINS[0];
let walking = false;
let yaw = 0, pitch = -0.1;
let lastTime = performance.now();
let lastStats = lastTime;
let frameCount = 0;
let fps = 0;
let buildMs = 0;
const keys = new Set<string>();
const terrainTextureByPath = new Map<string, Promise<THREE.Texture>>();

const titleMap: Record<string, [string, string]> = {
  'alien-red-landing': ['赤砾星 · 降落区', '暖赭岩层、降落站、分段运输线与安全回程门。'],
  'alien-red-quarry': ['赤砾星 · 露天矿坑', '四级真实地形采坑、动力材料站与边界悬崖。'],
  'alien-signal-relay': ['静默星 · 撞击坑中继区', '低频月壤、环坑支撑、六角岩柱和中继设备。'],
  'alien-signal-observatory': ['静默星 · 观测区', '玄武岩地貌、观测阵列、仪器坪与星图平台。'],
};

const terrainTexturePath: Record<string, { ground: string; route: string }> = {
  'red-gravel': {
    ground: '/images/goal-world/alien-world/polyhaven-ground-textures/rock_ground_diff_64.png',
    route: '/images/goal-world/alien-world/polyhaven-ground-textures/sand_01_diff_64.png',
  },
  'silent-signal': {
    ground: '/images/goal-world/alien-world/polyhaven-ground-textures/rocks_ground_06_diff_64.png',
    route: '/images/goal-world/alien-world/polyhaven-ground-textures/aerial_grass_rock_diff_64.png',
  },
};

function loadTerrainTexture(path: string): Promise<THREE.Texture> {
  const cached = terrainTextureByPath.get(path);
  if (cached) return cached;
  const loaded = new Promise<THREE.Texture>((resolve, reject) => {
    new THREE.TextureLoader().load(path, resolve, undefined, reject);
  }).then((texture) => {
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.magFilter = THREE.NearestFilter;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.generateMipmaps = true;
    texture.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
    texture.needsUpdate = true;
    return texture;
  });
  terrainTextureByPath.set(path, loaded);
  return loaded;
}

function applyTerrainTexture(region: GoalARegionScene): void {
  const paths = terrainTexturePath[region.domain.planetId];
  if (!paths) return;
  void loadTerrainTexture(paths.ground).then((texture) => {
    if (active !== region || region.isDisposed()) return;
    const firstTerrain = region.root.children.find(({ name }) => name.includes(':terrain:'));
    if (!(firstTerrain instanceof THREE.Mesh) || !(firstTerrain.material instanceof THREE.MeshStandardMaterial)) return;
    firstTerrain.material.map = texture;
    firstTerrain.material.needsUpdate = true;
  }).catch((error: unknown) => console.error('Goal-A terrain texture failed to load', error));
  void loadTerrainTexture(paths.route).then((texture) => {
    if (active !== region || region.isDisposed()) return;
    const route = region.root.children.find(({ name }) => name === 'protected-walkable-route');
    if (!(route instanceof THREE.Mesh) || !(route.material instanceof THREE.MeshStandardMaterial)) return;
    route.material.map = texture;
    route.material.needsUpdate = true;
  }).catch((error: unknown) => console.error('Goal-A route texture failed to load', error));
}

function loadDomain(id: string, lod: 2 | 8 | 32): void {
  const domain = GOAL_A_DOMAINS.find((item) => item.id === id);
  if (!domain) return;
  if (document.pointerLockElement) document.exitPointerLock();
  walking = false;
  orbit.enabled = true;
  if (active) {
    scene.remove(active.root);
    active.dispose();
  }
  const started = performance.now();
  active = createGoalARegionScene(domain, lod);
  buildMs = performance.now() - started;
  activeDomain = domain;
  scene.add(active.root);
  applyTerrainTexture(active);
  orbit.target.set(256, 24, -256);
  camera.position.set(430, 255, 150);
  orbit.update();
  const [title, description] = titleMap[id];
  $('title').textContent = title;
  $('description').textContent = description;
  $('chunks').textContent = `${active.terrain.length} / 64`;
}

function setWalking(next: boolean): void {
  if (!active) return;
  walking = next;
  orbit.enabled = !next;
  if (next) {
    const support = supportAtRegion(active, activeDomain.entry.east, activeDomain.entry.north);
    if (!support) { walking = false; orbit.enabled = true; return; }
    const focus = activeDomain.route[1] ?? activeDomain.pois[0];
    yaw = -Math.atan2(focus.east - activeDomain.entry.east, focus.north - activeDomain.entry.north);
    pitch = -0.05;
    syncEye();
    const next = activeDomain.route[1] ?? activeDomain.pois[0];
    const routeEast = next.east - activeDomain.entry.east;
    const routeNorth = next.north - activeDomain.entry.north;
    const routeLength = Math.hypot(routeEast, routeNorth) || 1;
    const spawnEast = activeDomain.entry.east + routeEast / routeLength * 6;
    const spawnNorth = activeDomain.entry.north + routeNorth / routeLength * 6;
    const spawnSupport = supportAtRegion(active, spawnEast, spawnNorth) ?? support;
    camera.position.set(spawnEast, spawnSupport.height + 1.65, -spawnNorth);
    canvas.requestPointerLock?.();
  }
  $('walk').classList.toggle('active', walking);
}

function syncEye(): void {
  camera.rotation.order = 'YXZ';
  camera.rotation.y = yaw;
  camera.rotation.x = pitch;
}

window.addEventListener('keydown', (event) => {
  if (event.code === 'KeyF') { setWalking(!walking); return; }
  keys.add(event.code);
});
window.addEventListener('keyup', (event) => keys.delete(event.code));
document.addEventListener('pointerlockchange', () => {
  if (!document.pointerLockElement && walking) setWalking(false);
});
document.addEventListener('mousemove', (event) => {
  if (!walking || document.pointerLockElement !== canvas) return;
  yaw -= event.movementX * 0.0022;
  pitch = Math.max(-1.25, Math.min(1.25, pitch - event.movementY * 0.0019));
});
canvas.addEventListener('click', () => { if (walking && !document.pointerLockElement) canvas.requestPointerLock?.(); });

function walk(delta: number): void {
  if (!walking || !active) return;
  const speed = (keys.has('ShiftLeft') ? 7 : 4.1) * delta;
  const forward = Number(keys.has('KeyW')) - Number(keys.has('KeyS'));
  const side = Number(keys.has('KeyD')) - Number(keys.has('KeyA'));
  if (!forward && !side) return;
  const length = Math.hypot(forward, side) || 1;
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
  const sx = Math.cos(yaw), sz = -Math.sin(yaw);
  const dx = (fx * forward + sx * side) / length * speed;
  const dz = (fz * forward + sz * side) / length * speed;
  const oldFoot = camera.position.y - 1.65;
  const candidates = [
    [camera.position.x + dx, camera.position.z + dz],
    [camera.position.x + dx, camera.position.z],
    [camera.position.x, camera.position.z + dz],
  ];
  for (const [x, z] of candidates) {
    const support = supportAtRegion(active, x, -z);
    if (!support || Math.abs(support.height - oldFoot) > 0.82 || isBodyBlocked(active.colliders, x, oldFoot, z)) continue;
    camera.position.set(x, support.height + 1.65, z);
    syncEye();
    break;
  }
}

domainSelect.addEventListener('change', () => loadDomain(domainSelect.value, Number(lodSelect.value) as 2 | 8 | 32));
lodSelect.addEventListener('change', () => loadDomain(domainSelect.value, Number(lodSelect.value) as 2 | 8 | 32));
$('walk').addEventListener('click', () => setWalking(!walking));
$('hud-toggle').addEventListener('click', () => {
  document.body.classList.toggle('hud-hidden');
  $('hud-toggle').textContent = document.body.classList.contains('hud-hidden') ? '显示信息' : '隐藏信息';
});
$('reset').addEventListener('click', () => loadDomain(domainSelect.value, Number(lodSelect.value) as 2 | 8 | 32));
loadDomain(domainSelect.value, Number(lodSelect.value) as 2 | 8 | 32);

function resize(): void {
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);

function animate(now: number): void {
  requestAnimationFrame(animate);
  const delta = Math.min((now - lastTime) / 1000, 0.05);
  lastTime = now;
  walk(delta);
  if (!walking) orbit.update();
  renderer.render(scene, camera);
  frameCount++;
  if (now - lastStats > 500) {
    fps = Math.round(frameCount * 1000 / (now - lastStats));
    frameCount = 0;
    lastStats = now;
    $('fps').textContent = `${fps} · ${buildMs.toFixed(0)}ms build`;
    $('draws').textContent = `${renderer.info.render.calls} / ${(renderer.info.render.triangles / 1000).toFixed(0)}k`;
    if (active && walking) {
      const east = camera.position.x, north = -camera.position.z;
      const support = supportAtRegion(active, east, north);
      $('position').textContent = `${east.toFixed(1)} / ${north.toFixed(1)} / ${(camera.position.y - 1.65).toFixed(1)}`;
      $('support').textContent = support ? `READY · Δ${Math.abs(support.height - (camera.position.y - 1.65)).toFixed(2)}m` : 'NO SUPPORT';
    } else $('support').textContent = 'ORBIT PREVIEW';
  }
}
requestAnimationFrame(animate);

window.addEventListener('beforeunload', () => {
  active?.dispose();
  for (const texture of terrainTextureByPath.values()) void texture.then((item) => item.dispose()).catch(() => undefined);
  orbit.dispose();
  renderer.dispose();
});
