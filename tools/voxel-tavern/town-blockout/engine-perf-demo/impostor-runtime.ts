/// <reference types="vite/client" />
import {
  PerspectiveCamera, Scene, SRGBColorSpace, TextureLoader, WebGLRenderer,
} from 'three';
import {ImpostorField} from '../engine-perf/adapters/impostor-render';
import type {ImpostorCandidate, ImpostorManifest, ImpostorPrototype} from '../engine-perf/assets/impostor-manifest';
import pineAtlasUrl from '../../../../assets-source/impostor/front-ridge/front-ridge-pine.png';
import flagpineAtlasUrl from '../../../../assets-source/impostor/front-ridge/front-ridge-flagpine.png';
import shrubAtlasUrl from '../../../../assets-source/impostor/front-ridge/front-ridge-shrub.png';

/**
 * Real-WebGL functional check for PF02-C (not an FPS benchmark).
 *
 * Loads the baked manifest + PNG atlases from `assets-source/impostor/front-ridge`,
 * renders three far pine impostors through the real adapter and exposes pixel
 * coverage, draw/program counts and per-frame upload deltas. The Playwright
 * driver in `tools/verify-impostor-runtime.mjs` asserts the shader compiled,
 * pixels were drawn and a repeated frame wrote/uploaded nothing.
 */

import manifest from '../../../../assets-source/impostor/front-ridge/manifest.json';

const MANIFEST = manifest as unknown as ImpostorManifest;
const ATLAS_URLS: Record<string, string> = {
  'front-ridge-pine': pineAtlasUrl,
  'front-ridge-flagpine': flagpineAtlasUrl,
  'front-ridge-shrub': shrubAtlasUrl,
};
const loadErrors: string[] = [];
const consoleErrors: string[] = [];

interface RuntimeStats {
  loadedPrototypes: number;
  failedPrototypes: string[];
  instances: number;
  draws: number;
  uploads: number;
  matrixWrites: number;
  tileWrites: number;
  renderCalls: number;
  renderTriangles: number;
  programs: number;
  glError: number;
  alphaPixels: number;
  litPixels: number;
  secondFrameUploads: number;
  secondFrameWrites: number;
  loadErrors: string[];
  consoleErrors: string[];
}

const loader = new TextureLoader();

async function loadTexture(prototype: ImpostorPrototype) {
  const url = ATLAS_URLS[prototype.key];
  if (!url) {
    loadErrors.push(`${prototype.key}: no bundled atlas URL`);
    throw new Error(`no bundled atlas URL for ${prototype.key}`);
  }
  return new Promise<ReturnType<TextureLoader['load']>>((resolve, reject) => {
    loader.load(
      url,
      resolve,
      undefined,
      (error) => {
        const message = error instanceof Error ? error.message : String((error as {message?: unknown})?.message ?? error);
        loadErrors.push(`${prototype.key}: ${url} -> ${message}`);
        reject(error);
      },
    );
  });
}

function countPixels(pixels: Uint8Array): {alpha: number; lit: number} {
  let alpha = 0;
  let lit = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    if (pixels[i + 3]! > 32) alpha++;
    if (pixels[i]! + pixels[i + 1]! + pixels[i + 2]! > 24) lit++;
  }
  return {alpha, lit};
}

async function main(): Promise<RuntimeStats> {
  const originalError = console.error.bind(console);
  console.error = (...parts: unknown[]) => {
    consoleErrors.push(parts.map((part) => String(part)).join(' ').slice(0, 300));
    originalError(...parts);
  };

  const canvas = document.getElementById('runtime-canvas') as HTMLCanvasElement;
  const renderer = new WebGLRenderer({canvas, antialias: false, alpha: true, preserveDrawingBuffer: true});
  renderer.setPixelRatio(1);
  renderer.setSize(640, 360, false);
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.setClearColor(0x000000, 0);
  const scene = new Scene();
  const camera = new PerspectiveCamera(60, 640 / 360, 0.1, 4000);
  camera.position.set(0, 3, 0);
  camera.lookAt(120, 3, 0);

  const field = new ImpostorField({
    prototypes: MANIFEST.prototypes,
    loadTexture: loadTexture as never,
    parent: scene,
    maxInstances: 32,
  });
  await field.ready();
  const candidates: ImpostorCandidate[] = [-18, 0, 18].map((offset) => ({
    key: `pine-${offset}`,
    prototypeKey: 'front-ridge-pine',
    x: 120,
    y: 0,
    z: offset,
    scale: 1,
    height: 9.2,
  }));
  const cameraState = {position: camera.position, fov: camera.fov, viewportHeightPx: 360};
  field.update(cameraState as never, candidates);
  renderer.render(scene, camera);
  const first = field.getStats();
  field.update(cameraState as never, candidates);
  renderer.render(scene, camera);
  const second = field.getStats();

  const gl = renderer.getContext();
  const pixels = new Uint8Array(640 * 360 * 4);
  gl.readPixels(0, 0, 640, 360, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
  const counted = countPixels(pixels);

  return {
    loadedPrototypes: first.loadedPrototypes,
    failedPrototypes: first.failedPrototypes,
    instances: first.instances,
    draws: first.draws,
    uploads: first.uploads,
    matrixWrites: first.matrixWrites,
    tileWrites: first.tileWrites,
    renderCalls: renderer.info.render.calls,
    renderTriangles: renderer.info.render.triangles,
    programs: renderer.info.programs?.length ?? 0,
    glError: gl.getError(),
    alphaPixels: counted.alpha,
    litPixels: counted.lit,
    secondFrameUploads: second.uploads - first.uploads,
    secondFrameWrites: (second.matrixWrites + second.tileWrites),
    loadErrors,
    consoleErrors,
  };
}

interface RuntimeWindow {
  __impostorRuntime?: {
    ready: boolean;
    stats: RuntimeStats | null;
    error: string | null;
  };
}

const scope = window as unknown as RuntimeWindow;
scope.__impostorRuntime = {ready: false, stats: null, error: null};
main()
  .then((stats) => {
    scope.__impostorRuntime!.stats = stats;
    scope.__impostorRuntime!.ready = true;
    document.getElementById('status')!.textContent = `ready draws=${stats.draws} lit=${stats.litPixels}`;
  })
  .catch((error) => {
    scope.__impostorRuntime!.error = error instanceof Error ? error.message : String(error);
    document.getElementById('status')!.textContent = `failed: ${scope.__impostorRuntime!.error}`;
  });
