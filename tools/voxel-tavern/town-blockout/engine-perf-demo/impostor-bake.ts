import {
  AmbientLight, Box3, DirectionalLight, DoubleSide, Mesh, MeshLambertMaterial, Object3D,
  PerspectiveCamera, Scene, SRGBColorSpace, Vector3, WebGLRenderer,
} from 'three';
import {createFrontRidgeVegetation} from '../front-ridge-vegetation';

/**
 * Offline bake page for PF02-C.
 *
 * Served by the existing Vite dev server and driven by
 * `tools/build-impostor-atlas.mjs` through Playwright. It renders the real
 * front-ridge vegetation prototypes (no re-modelling) from N azimuths with a
 * camera-aligned neutral light, packs the tiles into an atlas and returns the
 * PNG plus the measured bounds so the manifest can be written next to it.
 *
 * This page is bake-only: nothing here is part of the runtime viewer.
 */

const PROTOTYPES: {key: string; meshName: string}[] = [
  {key: 'front-ridge-pine', meshName: 'vegetation-pines'},
  {key: 'front-ridge-flagpine', meshName: 'vegetation-flag-pines'},
  {key: 'front-ridge-shrub', meshName: 'vegetation-shrubs'},
];

interface BakeOptions {
  tileSize?: number;
  columns?: number;
  elevations?: number[];
  kinds?: string[];
  paddingPx?: number;
}

interface BakedPrototype {
  key: string;
  atlasDataURL: string;
  columns: number;
  rows: number;
  tileSize: number;
  elevations: number[];
  coverage: number[];
  bounds: {minX: number; minY: number; minZ: number; maxX: number; maxY: number; maxZ: number};
  pivot: {x: number; y: number; z: number};
  triangles: number;
  bakeMs: number;
}

const FOV = 26;

function fitDistance(bounds: Box3, fovDegrees: number): number {
  const center = bounds.getCenter(new Vector3());
  const radius = bounds.getSize(new Vector3()).length() / 2;
  const half = (fovDegrees * Math.PI) / 360;
  return Math.max(1, (radius / Math.sin(half)) * 1.06);
}

function bake(options: BakeOptions = {}): BakedPrototype[] {
  const tileSize = options.tileSize ?? 128;
  const columns = options.columns ?? 8;
  const elevations = options.elevations ?? [0];
  const padding = options.paddingPx ?? 2;
  const wanted = new Set(options.kinds ?? PROTOTYPES.map((entry) => entry.key));
  const startedAt = performance.now();

  const canvas = document.createElement('canvas');
  const renderer = new WebGLRenderer({canvas, antialias: true, alpha: true, preserveDrawingBuffer: true});
  renderer.setPixelRatio(1);
  renderer.setSize(tileSize, tileSize, false);
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.setClearColor(0x000000, 0);

  const scene = new Scene();
  const camera = new PerspectiveCamera(FOV, 1, 0.05, 2000);
  scene.add(camera);
  scene.add(new AmbientLight(0xffffff, 0.9));
  const light = new DirectionalLight(0xffffff, 1.35);
  const target = new Object3D();
  scene.add(light);
  scene.add(target);
  light.target = target;

  const vegetation = createFrontRidgeVegetation();
  const results: BakedPrototype[] = [];
  try {
    for (const descriptor of PROTOTYPES) {
      if (!wanted.has(descriptor.key)) continue;
      const source = vegetation.group.getObjectByName(descriptor.meshName) as Mesh | undefined;
      if (!source) throw new Error(`vegetation prototype ${descriptor.meshName} not found`);
      source.geometry.computeBoundingBox();
      const bounds = source.geometry.boundingBox!.clone();
      const sourceMaterial = source.material as MeshLambertMaterial;
      const material = sourceMaterial.clone();
      material.side = DoubleSide;
      material.transparent = false;
      material.alphaTest = 0;
      const proto = new Mesh(source.geometry, material);
      proto.matrixAutoUpdate = false;
      proto.updateMatrix();
      scene.add(proto);

      const atlas = document.createElement('canvas');
      atlas.width = columns * tileSize;
      atlas.height = Math.max(1, elevations.length) * tileSize;
      const context = atlas.getContext('2d')!;
      context.clearRect(0, 0, atlas.width, atlas.height);

      const center = bounds.getCenter(new Vector3());
      const distance = fitDistance(bounds, FOV);
      target.position.copy(center);
      light.target = target;
      for (let row = 0; row < elevations.length; row++) {
        const elevation = (elevations[row]! * Math.PI) / 180;
        for (let column = 0; column < columns; column++) {
          const azimuth = (column / columns) * Math.PI * 2;
          camera.position.set(
            center.x + Math.sin(azimuth) * Math.cos(elevation) * distance,
            center.y + Math.sin(elevation) * distance,
            center.z + Math.cos(azimuth) * Math.cos(elevation) * distance,
          );
          camera.lookAt(center);
          light.position.copy(camera.position);
          renderer.render(scene, camera);
          context.drawImage(
            renderer.domElement,
            column * tileSize + padding,
            row * tileSize + padding,
            tileSize - padding * 2,
            tileSize - padding * 2,
          );
        }
      }

      const coverage: number[] = [];
      const atlasImage = context.getImageData(0, 0, atlas.width, atlas.height);
      const atlasData = atlasImage.data;
      const opaque: boolean[] = new Array(atlas.width * atlas.height).fill(false);
      for (let i = 0, p = 0; i < atlasData.length; i += 4, p++) opaque[p] = atlasData[i + 3]! >= 128;
      for (let row = 0; row < elevations.length; row++) {
        for (let column = 0; column < columns; column++) {
          let covered = 0;
          for (let y = row * tileSize; y < (row + 1) * tileSize; y++) {
            for (let x = column * tileSize; x < (column + 1) * tileSize; x++) {
              if (opaque[y * atlas.width + x]) covered++;
            }
          }
          coverage.push(covered / (tileSize * tileSize));
        }
      }

      // Alpha dilation: mip minification averages transparent padding into the
      // canopy, so a distant tree can fall below alphaTest and vanish. Grow the
      // silhouette by two pixels with colour bleed; the 128px tile only widens
      // slightly while every mip level keeps its coverage.
      for (let pass = 0; pass < 2; pass++) {
        const grow: number[] = [];
        for (let y = 0; y < atlas.height; y++) {
          for (let x = 0; x < atlas.width; x++) {
            const p = y * atlas.width + x;
            if (opaque[p]) continue;
            const neighbours = [
              [x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1],
              [x - 1, y - 1], [x + 1, y - 1], [x - 1, y + 1], [x + 1, y + 1],
            ];
            for (const [nx, ny] of neighbours) {
              if (nx! < 0 || ny! < 0 || nx! >= atlas.width || ny! >= atlas.height) continue;
              if (!opaque[ny! * atlas.width + nx!]) continue;
              grow.push(p, ny! * atlas.width + nx!);
              break;
            }
          }
        }
        for (let i = 0; i < grow.length; i += 2) {
          const target = grow[i]!;
          const source = grow[i + 1]!;
          atlasData[target * 4] = atlasData[source * 4]!;
          atlasData[target * 4 + 1] = atlasData[source * 4 + 1]!;
          atlasData[target * 4 + 2] = atlasData[source * 4 + 2]!;
          atlasData[target * 4 + 3] = 255;
          opaque[target] = true;
        }
      }
      context.putImageData(atlasImage, 0, 0);

      const positions = source.geometry.getAttribute('position');
      const indices = source.geometry.getIndex();
      results.push({
        key: descriptor.key,
        atlasDataURL: atlas.toDataURL('image/png'),
        columns,
        rows: Math.max(1, elevations.length),
        tileSize,
        elevations: [...elevations],
        coverage,
        bounds: {
          minX: bounds.min.x, minY: bounds.min.y, minZ: bounds.min.z,
          maxX: bounds.max.x, maxY: bounds.max.y, maxZ: bounds.max.z,
        },
        pivot: {x: 0, y: 0, z: 0},
        triangles: indices ? indices.count / 3 : positions.count / 3,
        bakeMs: Math.round(performance.now() - startedAt),
      });
      scene.remove(proto);
      material.dispose();
    }
  } finally {
    scene.clear();
    renderer.dispose();
    vegetation.dispose();
  }
  return results;
}

interface BakeWindow {
  __impostorBake?: (options?: BakeOptions) => BakedPrototype[];
  __impostorReady?: boolean;
  __impostorError?: string;
}

const scope = window as unknown as BakeWindow;
try {
  if (document.getElementById('bake-canvas')) {
    const webgl = (() => {
      try {
        const probe = document.createElement('canvas');
        return Boolean(probe.getContext('webgl2') ?? probe.getContext('webgl'));
      } catch {
        return false;
      }
    })();
    if (!webgl) throw new Error('no WebGL context in the bake browser');
    scope.__impostorBake = bake;
    scope.__impostorReady = true;
    document.getElementById('status')!.textContent = 'bake ready';
  }
} catch (error) {
  scope.__impostorError = error instanceof Error ? error.message : String(error);
  document.getElementById('status')!.textContent = `bake failed: ${scope.__impostorError}`;
}
