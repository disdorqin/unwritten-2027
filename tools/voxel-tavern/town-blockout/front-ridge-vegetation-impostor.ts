import {TextureLoader} from 'three';
import type {AmbientLight, DirectionalLight, InstancedMesh, Object3D, PerspectiveCamera, Texture} from 'three';
import manifestJson from '../../../assets-source/impostor/front-ridge/manifest.json';
import flagPineAtlasUrl from '../../../assets-source/impostor/front-ridge/front-ridge-flagpine.png';
import pineAtlasUrl from '../../../assets-source/impostor/front-ridge/front-ridge-pine.png';
import type {ImpostorManifest, ImpostorPrototype} from './engine-perf/assets/impostor-manifest';
import {validateImpostorManifest} from './engine-perf/assets/impostor-manifest';
import {VegetationImpostorSwitch} from './engine-perf/adapters/vegetation-impostor-switch';
import type {VegetationImpostorSwitchStats} from './engine-perf/adapters/vegetation-impostor-switch';
import {createFrontRidgeVegetation} from './front-ridge-vegetation';
import type {FrontRidgeVegetationImpostorMode} from './front-ridge-vegetation-impostor-mode';

/**
 * F-F04: mounts the shipped front-ridge vegetation and (in the `impostor` mode)
 * wires its pine / flag-pine instances into the near 3D + far atlas billboard
 * switch.
 *
 * The module is intentionally narrow because the host wiring is a few lines:
 *
 * ```ts
 * const frontRidgeVegetationImpostor = startFrontRidgeVegetationImpostor({
 *   mode: parseFrontRidgeVegetationImpostorMode(previewOptions.get('vegImpostor')),
 *   parent: scene,
 *   maxTextureSize: renderer.capabilities.maxTextureSize,
 * });
 * ```
 *
 * then per frame `update(camera, innerHeight)`, in `setNight` call
 * `setNight(night)`, and after `applySouthWeatherPresentation` call
 * `setLights(ambient, sun)`. In `off` mode it returns null and the scene is
 * unchanged.
 *
 * Reuse (no second tree model):
 * - real 3D prototypes, placement, materials and `setNight` come from
 *   `front-ridge-vegetation.ts`;
 * - the far view is the already-baked `assets-source/impostor/front-ridge/`
 *   atlas + manifest (8 azimuth columns, `elevations: [0]`), produced from the
 *   same file (`sourceRevision` pins the sha1 of `front-ridge-vegetation.ts`);
 * - LOD thresholds, hysteresis and tile layout come from
 *   `engine-perf/assets/impostor-manifest.ts` (`32px` in / `38.4px` out).
 *
 * Out of scope for this candidate: shrub/rock/snow kinds (they keep the real 3D
 * path), walkable terrain and enterable buildings (never switched), and any
 * extra elevation rows (the switch falls back to 3D outside the baked band, so
 * cable-car and overhead views do not show flattened side billboards).
 */

/** Authored kind -> source mesh -> baked prototype. One line to add a kind. */
const SWITCHED_KINDS: readonly {kind: string; meshName: string; prototypeKey: string}[] = [
  {kind: 'pine', meshName: 'vegetation-pines', prototypeKey: 'front-ridge-pine'},
  {kind: 'flagpine', meshName: 'vegetation-flag-pines', prototypeKey: 'front-ridge-flagpine'},
];

const ATLAS_URL: Readonly<Record<string, string>> = {
  'front-ridge-pine': pineAtlasUrl,
  'front-ridge-flagpine': flagPineAtlasUrl,
};

const frontRidgeManifest = manifestJson as unknown as ImpostorManifest;

export interface FrontRidgeVegetationImpostorOptions {
  /** Parsed `?vegImpostor` mode. `off` returns null and mounts nothing. */
  mode: FrontRidgeVegetationImpostorMode;
  /** Scene root; the vegetation group and the billboard group are added here. */
  parent: Object3D;
  /** `renderer.capabilities.maxTextureSize`; refuses larger atlases. */
  maxTextureSize?: number;
  /** Billboard instance budget. Default 2048 (the band is ~212 switched trees). */
  maxInstances?: number;
  /** Mount the switch in this candidate. Default true; false = A/B 3D baseline. */
  enabled?: boolean;
}

export interface FrontRidgeVegetationImpostor {
  readonly mode: Exclude<FrontRidgeVegetationImpostorMode, 'off'>;
  /** The shipped vegetation instance (group already parented). */
  readonly vegetation: ReturnType<typeof createFrontRidgeVegetation>;
  /** The atlas switch, or undefined in `3d` mode. */
  readonly switch: VegetationImpostorSwitch | undefined;
  update(camera: PerspectiveCamera, viewportHeightPx: number): void;
  setNight(night: boolean): void;
  setLights(ambient: AmbientLight, sun: DirectionalLight): void;
  getStats(): VegetationImpostorSwitchStats | null;
  dispose(): void;
}

/**
 * Mounts the vegetation and, for the `impostor` mode, the atlas switch.
 * Returns null for `off` (the shipped default).
 */
export function startFrontRidgeVegetationImpostor(
  options: FrontRidgeVegetationImpostorOptions,
): FrontRidgeVegetationImpostor | null {
  if (options.mode === 'off') return null;
  const mode = options.mode;
  const vegetation = createFrontRidgeVegetation();
  options.parent.add(vegetation.group);

  let impostor: VegetationImpostorSwitch | undefined;
  if (mode === 'impostor' && options.enabled !== false) {
    const problems = validateImpostorManifest(frontRidgeManifest);
    if (problems.length > 0) {
      // A bad manifest must degrade to real 3D, never to a broken frame.
      console.warn('[front-ridge-vegetation-impostor] manifest rejected, keeping 3D', problems);
    } else {
      const prototypes: ImpostorPrototype[] = frontRidgeManifest.prototypes.filter(
        (prototype) => prototype.key in ATLAS_URL,
      );
      const sources = SWITCHED_KINDS.flatMap((entry) => {
        const mesh = vegetation.group.getObjectByName(entry.meshName);
        if (!mesh || (mesh as InstancedMesh).isInstancedMesh !== true) return [];
        return [{kind: entry.kind, mesh: mesh as InstancedMesh, prototypeKey: entry.prototypeKey}];
      });
      if (sources.length > 0) {
        const loader = new TextureLoader();
        impostor = new VegetationImpostorSwitch({
          sources,
          prototypes,
          parent: options.parent,
          maxTextureSize: options.maxTextureSize,
          maxInstances: options.maxInstances,
          loadTexture: (prototype: ImpostorPrototype): Promise<Texture> => {
            const url = ATLAS_URL[prototype.key];
            if (!url) return Promise.reject(new Error(`no atlas for ${prototype.key}`));
            return loader.loadAsync(url);
          },
          // A Y-billboard is only trustworthy close to the baked elevation row;
          // outside this band the tree stays on the real 3D mesh.
          elevationMarginDegrees: 20,
          maxElevationDegrees: 55,
        });
      }
    }
  }

  return {
    mode,
    vegetation,
    switch: impostor,
    update(camera: PerspectiveCamera, viewportHeightPx: number): void {
      impostor?.update(camera, viewportHeightPx);
    },
    setNight(night: boolean): void {
      vegetation.setNight(night);
      impostor?.setNight(night);
    },
    setLights(ambient: AmbientLight, sun: DirectionalLight): void {
      impostor?.setLights(ambient, sun);
    },
    getStats(): VegetationImpostorSwitchStats | null {
      return impostor?.getStats() ?? null;
    },
    dispose(): void {
      impostor?.dispose();
      vegetation.dispose();
      vegetation.group.removeFromParent();
    },
  };
}
