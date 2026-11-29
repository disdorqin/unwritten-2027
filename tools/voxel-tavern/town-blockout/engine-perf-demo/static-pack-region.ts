/// <reference types="vite/client" />

/**
 * PF05 runtime page: loads a derived pack exported from the *live town scene*
 * around one landing point and draws it with no static compiler and no scene
 * graph rebuild. The pack was produced offline by
 * `tools/verify-engine-perf-profile.mjs --export-pack` and is served as bytes.
 */

import {DirectionalLight, HemisphereLight, PerspectiveCamera, Scene, WebGLRenderer} from 'three';
import {loadStaticPack} from '../engine-perf/adapters/static-pack-loader.ts';
import packUrl from '../../../../assets-source/static-packs/station-40m.pack?url';
import manifest from '../../../../assets-source/static-packs/station-40m.manifest.json';

interface RegionPackStats {
  readonly loadedChunks: number;
  readonly draws: number;
  readonly triangles: number;
  readonly vertices: number;
  readonly bytes: number;
  readonly revision: string;
  readonly materialKeys: number;
  readonly loadMs: number;
  readonly glError: number;
  readonly anchor: [number, number];
}

const ANCHOR: [number, number] = [526, 305];
const WORLD_X = ANCHOR[0];
const WORLD_Z = -ANCHOR[1];

const status = document.querySelector<HTMLElement>('#status')!;
const renderer = new WebGLRenderer({antialias: true});
renderer.setPixelRatio(1);
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = 'srgb';
document.body.appendChild(renderer.domElement);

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
  const response = await fetch(packUrl);
  if (!response.ok) throw new Error(`pack fetch failed: ${response.status}`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  const loaded = loadStaticPack(bytes);
  scene.add(loaded.group);
  renderer.render(scene, camera);
  renderer.render(scene, camera);
  renderer.info.reset();
  renderer.render(scene, camera);
  const loadMs = performance.now() - startedAt;
  const glError = renderer.getContext().getError();
  const stats: RegionPackStats = {
    loadedChunks: loaded.meshes.length,
    draws: renderer.info.render.calls,
    triangles: renderer.info.render.triangles,
    vertices: loaded.stats.vertices,
    bytes: loaded.stats.bytes,
    revision: loaded.stats.revision,
    materialKeys: loaded.materials.length,
    loadMs,
    glError,
    anchor: ANCHOR,
  };
  status.textContent = `region chunks=${stats.loadedChunks} draws=${stats.draws} tris=${stats.triangles} load=${loadMs.toFixed(1)}ms`;
  window.__regionPack = {ready: true, stats, error: null};
  window.__regionPackExpected = {revision: manifest.revision, chunks: manifest.stats.chunks};
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.stack ?? error.message : String(error);
  status.textContent = `error: ${message}`;
  window.__regionPack = {ready: false, stats: null, error: message};
});

declare global {
  interface Window {
    __regionPack?: {ready: boolean; stats: RegionPackStats | null; error: string | null};
    __regionPackExpected?: {revision: string; chunks: number};
  }
}
