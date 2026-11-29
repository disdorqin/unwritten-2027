/// <reference types="vite/client" />

/**
 * PF05 runtime page: loads a derived pack exported from the *live town scene*
 * around one landing point and draws it with no static compiler and no scene
 * graph rebuild. The pack was produced offline by
 * `tools/verify-engine-perf-profile.mjs --export-pack` and is served as bytes.
 *
 * `?pack=station-40m|station-80m|station-120m` selects the radius the offline
 * export used. The page records fetch / decode / first-render phases so the
 * evidence can answer "pack load vs compiler run" with measured numbers instead
 * of an assumption.
 */

import {DirectionalLight, HemisphereLight, PerspectiveCamera, Scene, WebGLRenderer} from 'three';
import {loadStaticPack} from '../engine-perf/adapters/static-pack-loader.ts';
import station40Manifest from '../../../../assets-source/static-packs/station-40m.manifest.json';
import station40Url from '../../../../assets-source/static-packs/station-40m.pack?url';
import station80Url from '../../../../assets-source/static-packs/station-80m.pack?url';
import station120Url from '../../../../assets-source/static-packs/station-120m.pack?url';
import station80Manifest from '../../../../assets-source/static-packs/station-80m.manifest.json';
import station120Manifest from '../../../../assets-source/static-packs/station-120m.manifest.json';

type PackKey = 'station-40m' | 'station-80m' | 'station-120m';

const PACKS: Record<PackKey, {url: () => Promise<string>; revision: string; chunks: number}> = {
  'station-40m': {
    url: () => Promise.resolve(station40Url),
    revision: station40Manifest.revision,
    chunks: station40Manifest.stats.chunks,
  },
  'station-80m': {
    url: () => Promise.resolve(station80Url),
    revision: station80Manifest.revision,
    chunks: station80Manifest.stats.chunks,
  },
  'station-120m': {
    url: () => Promise.resolve(station120Url),
    revision: station120Manifest.revision,
    chunks: station120Manifest.stats.chunks,
  },
};

interface RegionPackStats {
  readonly pack: string;
  readonly loadedChunks: number;
  readonly draws: number;
  readonly triangles: number;
  readonly vertices: number;
  readonly bytes: number;
  readonly revision: string;
  readonly materialKeys: number;
  readonly fetchMs: number;
  readonly decodeMs: number;
  readonly warm: boolean;
  readonly warmMs: number;
  readonly firstFrameMs: number;
  readonly loadMs: number;
  readonly glError: number;
}

declare global {
  interface Window {
    __regionPack?: {
      ready: boolean;
      stats: RegionPackStats | null;
      expected?: {pack: string; revision: string; chunks: number};
      error?: string | null;
    };
  }
}

const requested = new URLSearchParams(location.search).get('pack');
const packKey: PackKey = requested !== null && requested in PACKS ? (requested as PackKey) : 'station-40m';
const pack = PACKS[packKey];

const status = document.querySelector<HTMLElement>('#status')!;
const renderer = new WebGLRenderer({antialias: true});
renderer.setPixelRatio(1);
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = 'srgb';
document.body.appendChild(renderer.domElement);

// The station anchors the export; all three radii share this camera so the
// screenshots can be compared without moving the viewer.
const ANCHOR: [number, number] = [526, 305];
const WORLD_X = ANCHOR[0];
const WORLD_Z = -ANCHOR[1];

const scene = new Scene();
scene.background = null;
const camera = new PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 800);
camera.position.set(WORLD_X + 48, 38, WORLD_Z + 52);
camera.lookAt(WORLD_X, 6, WORLD_Z);
scene.add(new HemisphereLight(0xbfd8ff, 0x3a3328, 1.5));
const sun = new DirectionalLight(0xfff2df, 2.4);
sun.position.set(WORLD_X + 40, 70, WORLD_Z + 45);
scene.add(sun);

async function main(): Promise<void> {
  const startedAt = performance.now();
  const response = await fetch(await pack.url());
  if (!response.ok) throw new Error(`pack fetch failed: ${response.status}`);
  const buffer = await response.arrayBuffer();
  const fetchedAt = performance.now();
  const bytes = new Uint8Array(buffer);
  const loaded = loadStaticPack(bytes);
  const decodedAt = performance.now();
  scene.add(loaded.group);
  // `?warm=1` moves program compilation ahead of the first visible frame, the
  // way PF03-B plans to do it during idle time. `?warm=0` is the cold control.
  const warm = new URLSearchParams(location.search).get('warm') === '1';
  const warmStartedAt = performance.now();
  if (warm) await renderer.compileAsync(scene, camera);
  const warmMs = warm ? performance.now() - warmStartedAt : 0;
  // First render is where derived geometries and their programs reach the GPU;
  // separating it is the point of "bytes instead of a compiler run".
  renderer.render(scene, camera);
  const firstFrameAt = performance.now();
  renderer.render(scene, camera);
  renderer.info.reset();
  renderer.render(scene, camera);
  const loadMs = performance.now() - startedAt;
  const glError = renderer.getContext().getError();
  const stats: RegionPackStats = {
    pack: packKey,
    loadedChunks: loaded.meshes.length,
    draws: renderer.info.render.calls,
    triangles: renderer.info.render.triangles,
    vertices: loaded.stats.vertices,
    bytes: loaded.stats.bytes,
    revision: loaded.stats.revision,
    materialKeys: Object.keys(loaded.materials).length,
    fetchMs: fetchedAt - startedAt,
    decodeMs: decodedAt - fetchedAt,
    warm,
    warmMs,
    firstFrameMs: firstFrameAt - decodedAt - warmMs,
    loadMs,
    glError,
  };
  status.textContent =
    `pack=${packKey} warm=${warm ? 'yes' : 'no'} chunks=${stats.loadedChunks} draws=${stats.draws} tris=${stats.triangles} ` +
    `rev=${stats.revision} fetch=${stats.fetchMs.toFixed(1)}ms decode=${stats.decodeMs.toFixed(1)}ms ` +
    `warm=${stats.warmMs.toFixed(1)}ms firstFrame=${stats.firstFrameMs.toFixed(1)}ms`;
  window.__regionPack = {
    ready: true,
    stats,
    expected: {pack: packKey, revision: pack.revision, chunks: pack.chunks},
  };
}

window.__regionPack = {ready: false, stats: null, error: null};
main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  status.textContent = `pack load failed: ${message}`;
  window.__regionPack = {ready: false, stats: null, error: message};
});
