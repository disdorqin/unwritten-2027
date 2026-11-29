/// <reference types="vite/client" />

/**
 * PF06 runtime page: loads derived pack bytes and renders them. It never
 * imports the static compiler - rebuilding on scene entry is what this removes.
 */

import {DirectionalLight, HemisphereLight, PerspectiveCamera, Scene, WebGLRenderer} from 'three';
import {loadStaticPack} from '../engine-perf/adapters/static-pack-loader.ts';
import packUrl from '../../../../assets-source/static-packs/town-demo.pack?url';
import manifest from '../../../../assets-source/static-packs/town-demo.manifest.json';

interface StaticPackRuntimeStats {
  readonly loadedChunks: number;
  readonly draws: number;
  readonly triangles: number;
  readonly vertices: number;
  readonly bytes: number;
  readonly revision: string;
  readonly materialKeys: number;
  readonly vertexColorChunks: number;
  readonly loadMs: number;
  readonly glError: number;
}

declare global {
  interface Window {
    __staticPack?: {ready: boolean; stats: StaticPackRuntimeStats | null; error: string | null};
  }
}

const status = document.querySelector<HTMLElement>('#status')!;
const renderer = new WebGLRenderer({antialias: true});
renderer.setPixelRatio(1);
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = 'srgb';
document.body.appendChild(renderer.domElement);
const scene = new Scene();
const camera = new PerspectiveCamera(55, window.innerWidth / window.innerHeight, 0.1, 600);
camera.position.set(32 - 12, 8, 32 + 16);
camera.lookAt(32, 1.2, 32);
scene.add(new HemisphereLight(0xbfd8ff, 0x3a3328, 1.5));
const sun = new DirectionalLight(0xfff2df, 2.2);
sun.position.set(40, 60, 45);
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
  const stats: StaticPackRuntimeStats = {
    loadedChunks: loaded.meshes.length,
    draws: renderer.info.render.calls,
    triangles: renderer.info.render.triangles,
    vertices: loaded.stats.vertices,
    bytes: loaded.stats.bytes,
    revision: loaded.stats.revision,
    materialKeys: loaded.materials.length,
    vertexColorChunks: loaded.meshes.filter((mesh) => mesh.geometry.getAttribute('color') !== undefined).length,
    loadMs,
    glError,
  };
  status.textContent = `ready chunks=${stats.loadedChunks} draws=${stats.draws} tris=${stats.triangles} rev=${stats.revision}`;
  window.__staticPack = {ready: true, stats, error: null};
  // The page is a verification surface: keep the expected revision visible.
  window.__staticPackExpected = {revision: manifest.revision, chunks: manifest.stats.chunks};
}

main().catch((error: unknown) => {
  status.textContent = `error: ${error instanceof Error ? error.message : String(error)}`;
  window.__staticPack = {ready: false, stats: null, error: error instanceof Error ? error.stack ?? error.message : String(error)};
});

declare global {
  interface Window {
    __staticPackExpected?: {revision: string; chunks: number};
  }
}

