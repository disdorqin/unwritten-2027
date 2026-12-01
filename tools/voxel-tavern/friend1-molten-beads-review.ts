import * as THREE from 'three';
import {
  c2CraterMoltenBeadsPlan,
  mountC2CraterMoltenBeads,
} from './town-blockout/town-c2-crater-molten-beads';

type Vec3 = readonly [number, number, number];
type MoltenState = {
  readonly view: 'near' | 'far';
  readonly distance: number;
  readonly beads: number;
  readonly instances: number;
  readonly colors: number;
  readonly cacheKey: string;
  readonly visible: boolean;
  readonly programs: number;
  readonly calls: number;
  readonly triangles: number;
  readonly samples: { readonly center: Vec3; readonly warmRatio: number; readonly coldRatio: number };
  readonly errors: readonly string[];
};

const errors: string[] = [];
window.addEventListener('error', event => errors.push(String(event.message)));
const originalError = console.error.bind(console);
console.error = (...args: unknown[]) => {
  errors.push(args.map(String).join(' '));
  originalError(...args);
};

const WIDTH = 1280;
const HEIGHT = 720;
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.setSize(WIDTH, HEIGHT);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NoToneMapping;
renderer.debug.checkShaderErrors = true;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0b0d10);
scene.add(new THREE.HemisphereLight(0xbcd6e8, 0x1a1410, 1.1));
const key = new THREE.DirectionalLight(0xffd9a8, 1.4);
key.position.set(6, 12, 8);
scene.add(key);

const ground = {
  anchor: Object.freeze({ east: c2CraterMoltenBeadsPlan.east - 20, north: c2CraterMoltenBeadsPlan.north, yaw: 0 }),
  heightAt: (): number => 0,
};
const beads = mountC2CraterMoltenBeads(ground);
scene.add(beads.group);

const camera = new THREE.PerspectiveCamera(68, WIDTH / HEIGHT, 0.05, 260);
const center = new THREE.Vector3(c2CraterMoltenBeadsPlan.east, 0.7, -c2CraterMoltenBeadsPlan.north);
const viewDistance = { near: 5.5, far: 24 } as const;
let view: 'near' | 'far' = 'near';

const hud = document.getElementById('hud');
const beadMesh = beads.group.getObjectByProperty('isInstancedMesh', true) as THREE.InstancedMesh;
const cacheKey = String((beadMesh.material as THREE.MeshLambertMaterial).customProgramCacheKey?.() ?? '');

function frameCamera(): void {
  const distance = viewDistance[view];
  const angle = view === 'near' ? 0.58 : 0.28;
  camera.position.set(
    center.x + Math.sin(angle) * distance,
    view === 'near' ? 1.65 : 3.1,
    center.z + Math.cos(angle) * distance,
  );
  camera.lookAt(center);
}

function sample(): { center: Vec3; warmRatio: number; coldRatio: number } {
  renderer.render(scene, camera);
  const gl = renderer.getContext();
  const px = new Uint8Array(WIDTH * HEIGHT * 4);
  gl.readPixels(0, 0, WIDTH, HEIGHT, gl.RGBA, gl.UNSIGNED_BYTE, px);
  const at = (x: number, y: number): Vec3 => {
    const i = (y * WIDTH + x) * 4;
    return [px[i], px[i + 1], px[i + 2]] as Vec3;
  };
  let warm = 0;
  let cold = 0;
  let lit = 0;
  for (let y = 0; y < HEIGHT; y += 4) {
    for (let x = 0; x < WIDTH; x += 4) {
      const [r, g, b] = at(x, y);
      if (r + g + b > 120) lit += 1;
      if (r > g + 18 && r > b + 40) warm += 1;
      else if (b > r + 24 && g > r + 8) cold += 1;
    }
  }
  return {
    center: at(Math.floor(WIDTH / 2), Math.floor(HEIGHT * 0.52)),
    warmRatio: lit === 0 ? 0 : warm / lit,
    coldRatio: lit === 0 ? 0 : cold / lit,
  };
}

function state(): MoltenState {
  beads.update({ cameraPosition: camera.position, night: false } as never);
  const rendered = sample();
  return {
    view,
    distance: camera.position.distanceTo(center),
    beads: 640,
    instances: beadMesh?.count ?? 0,
    colors: beadMesh?.instanceColor?.count ?? 0,
    cacheKey,
    visible: beadMesh?.visible ?? false,
    programs: renderer.info.programs?.length ?? 0,
    calls: renderer.info.render.calls,
    triangles: renderer.info.render.triangles,
    samples: rendered,
    errors: errors.slice(),
  };
}

let probe: Record<string, unknown> | null = null;
function probeRGBA(): Record<string, unknown> {
  if (probe) return probe;
  const source = beadMesh.material as THREE.MeshLambertMaterial;
  const material = source.clone();
  material.onBeforeCompile = source.onBeforeCompile;
  material.customProgramCacheKey = source.customProgramCacheKey;
  material.vertexColors = true;
  const geometry = new THREE.BoxGeometry(0.16, 0.16, 0.16);
  const rgba = new Float32Array(8 * 4).fill(0.85);
  geometry.setAttribute('color', new THREE.InstancedBufferAttribute(rgba, 4));
  const mesh = new THREE.InstancedMesh(geometry, material, 8);
  const matrix = new THREE.Matrix4();
  const warm = new THREE.Color('#ffb066');
  for (let i = 0; i < 8; i += 1) {
    matrix.makeTranslation((i % 4 - 1.5) * 0.5, Math.floor(i / 4) * 0.5, 0);
    mesh.setMatrixAt(i, matrix);
    mesh.setColorAt(i, warm.clone().multiplyScalar(1.4));
  }
  const probeScene = new THREE.Scene();
  probeScene.background = new THREE.Color(0x000000);
  probeScene.add(new THREE.AmbientLight(0xffffff, 3));
  probeScene.add(mesh);
  const probeCamera = new THREE.PerspectiveCamera(60, 1.5, 0.05, 20);
  probeCamera.position.set(0, 0.3, 2.2);
  probeCamera.lookAt(0, 0.2, 0);
  const before = renderer.info.programs?.length ?? 0;
  const beforeErrors = errors.length;
  renderer.render(probeScene, probeCamera);
  const gl = renderer.getContext();
  const px = new Uint8Array(WIDTH * HEIGHT * 4);
  gl.readPixels(0, 0, WIDTH, HEIGHT, gl.RGBA, gl.UNSIGNED_BYTE, px);
  let brightest: number[] = [0, 0, 0];
  for (let i = 0; i < px.length; i += 4) {
    if (px[i] + px[i + 1] + px[i + 2] > brightest[0] + brightest[1] + brightest[2]) {
      brightest = [px[i], px[i + 1], px[i + 2]];
    }
  }
  probe = {
    compiledPrograms: (renderer.info.programs?.length ?? 0) - before,
    pixel: brightest,
    errors: errors.slice(beforeErrors),
    rgbaAttributeSize: 4,
  };
  probeScene.clear();
  geometry.dispose();
  material.dispose();
  return probe;
}

function apply(): void {
  frameCamera();
  const snapshot = state();
  if (hud) {
    hud.textContent =
      `F-J01 熔岩珠 WebGL2 | ${snapshot.view} d=${snapshot.distance.toFixed(1)}m | ` +
      `beads=${snapshot.instances}/${snapshot.colors} draws=${snapshot.calls} programs=${snapshot.programs} | ` +
      `cache=${snapshot.cacheKey}`;
  }
}

Object.assign(window as unknown as Record<string, unknown>, {
  __moltenWebgl: {
    ready: false,
    state,
    setView(next: 'near' | 'far') { view = next; apply(); return state(); },
    probeRGBA,
    rendererInfo() {
      const gl = renderer.getContext();
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      return {
        renderer: ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'unknown',
        vendor: ext ? gl.getParameter(ext.UNMASKED_VENDOR_WEBGL) : 'unknown',
        version: gl.getParameter(gl.VERSION),
      };
    },
  },
});

apply();
(window as unknown as { __moltenWebgl: { ready: boolean } }).__moltenWebgl.ready = true;
