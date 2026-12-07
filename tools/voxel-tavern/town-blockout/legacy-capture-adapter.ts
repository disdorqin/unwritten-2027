/* B-R02/B-R03: loopback-only, opt-in, read-only capture adapter for legacy world migration.
   Installed by viewer.ts only when ?bCapture=1 on localhost. No production behavior.
   It never mutates the scene, presence, authority state or input. */
import { Group, Vector3, type Material, type Object3D, type Texture } from 'three';

type BlockedProbe = (east: number, north: number, radius?: number) => boolean;

export type LegacyCaptureContext = {
  scene: Object3D;
  scenes?: Record<string, Object3D>;
  camera: Object3D;
  renderer: { info: { render: { calls: number; triangles: number } }; domElement: HTMLCanvasElement };
  grid: { heightAt: (east: number, north: number) => number };
  presence: Record<string, (...args: unknown[]) => unknown>;
  supportAt: (east: number, north: number) => unknown;
  canEnter: (east: number, north: number) => boolean;
  scenery: { blocked: BlockedProbe };
  districts: { blocked: BlockedProbe };
  forest: { blocked: BlockedProbe };
  streetscape: { blocked: BlockedProbe };
  foot: () => { east: number; north: number; height: number; yaw: number };
  worldDomains: () => unknown;
  diagnostics?: () => unknown;
  domainSupport?: (east: number, north: number) => unknown;
  terrainAt?: (east: number, north: number) => { height: number; walkable: boolean; ready: boolean };
  obstructedAt?: (east: number, north: number) => { supported: boolean; obstructed: boolean; ground?: number };
};

export type CaptureSelector = {
  uuid?: string;
  name?: string;
  path?: string;
  tag?: string;
  limit?: number;
};

type NodeInfo = {
  uuid: string;
  name: string;
  type: string;
  path: string;
  visible: boolean;
  userDataKeys: string[];
  tags: string[];
  meshes: number;
  instances: number;
  materials: number;
  canvasTextures: number;
  worldPosition: number[];
};

function nodePath(node: Object3D): string {
  const parts: string[] = [];
  let cursor: Object3D | null = node;
  while (cursor) {
    parts.unshift(cursor.name || cursor.type);
    cursor = cursor.parent;
  }
  return parts.join('/');
}

function materialsOf(node: Object3D): Material[] {
  const found: Material[] = [];
  node.traverse(child => {
    const material = (child as { material?: Material | Material[] }).material;
    if (!material) return;
    if (Array.isArray(material)) found.push(...material);
    else found.push(material);
  });
  return found;
}

function texturesOf(node: Object3D): Texture[] {
  const found: Texture[] = [];
  for (const material of materialsOf(node)) {
    for (const value of Object.values(material as unknown as Record<string, unknown>)) {
      if (value && typeof value === 'object' && (value as Texture).isTexture) found.push(value as Texture);
    }
  }
  return found;
}

function isCanvasTexture(texture: Texture): boolean {
  const image = texture.image as { tagName?: string } | undefined;
  return image?.tagName === 'CANVAS';
}

function matches(node: Object3D, selector: CaptureSelector): boolean {
  if (selector.uuid && node.uuid !== selector.uuid) return false;
  if (selector.name && node.name !== selector.name) return false;
  const path = nodePath(node);
  if (selector.path && !path.toLowerCase().includes(selector.path.toLowerCase())) return false;
  if (selector.tag) {
    const data = node.userData as Record<string, unknown>;
    const tags = Array.isArray(data?.bTags) ? data.bTags : [];
    if (!tags.includes(selector.tag) && !path.toLowerCase().includes(selector.tag.toLowerCase())) return false;
  }
  return true;
}

function describe(node: Object3D): NodeInfo {
  let meshes = 0;
  let instances = 0;
  node.traverse(child => {
    const typed = child as { isMesh?: boolean; count?: number };
    if (!typed.isMesh) return;
    meshes++;
    if (typeof typed.count === 'number') instances += typed.count;
  });
  const materials = materialsOf(node);
  return {
    uuid: node.uuid,
    name: node.name,
    type: node.type,
    path: nodePath(node),
    visible: node.visible,
    userDataKeys: Object.keys(node.userData ?? {}),
    tags: Array.isArray((node.userData as { bTags?: unknown })?.bTags)
      ? ((node.userData as { bTags: unknown[] }).bTags as string[]) : [],
    meshes,
    instances,
    materials: materials.length,
    canvasTextures: texturesOf(node).filter(isCanvasTexture).length,
    worldPosition: node.getWorldPosition(new Vector3()).toArray(),
  };
}

function toBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  }
  return btoa(binary);
}

export function installLegacyCapture(context: LegacyCaptureContext): void {
  const host = globalThis as unknown as { __bLegacyCapture?: unknown };

  function select(selector: CaptureSelector): Object3D[] {
    const roots = [context.scene, ...Object.values(context.scenes ?? {})];
    for (const root of roots) root.updateMatrixWorld(true);
    const found: Object3D[] = [];
    for (const root of roots) {
      root.traverse(node => {
        if (found.length >= (selector.limit ?? 400)) return;
        if (matches(node, selector)) found.push(node);
      });
    }
    return found;
  }

  const api = Object.freeze({
    version: 1,
    scope: 'loopback-only-read-only-legacy-capture',
    catalog(selector: CaptureSelector = {}) {
      return select(selector).map(describe);
    },
    async exportGLB(selector: CaptureSelector) {
      const found = select(selector);
      if (!found.length) throw new Error('legacy-capture: selector matched no scene node');
      const { GLTFExporter } = await import('three/addons/exporters/GLTFExporter.js');
      const root = new Group();
      root.name = 'b-legacy-capture';
      for (const source of found) {
        const clone = source.clone(true);
        clone.matrixAutoUpdate = false;
        clone.matrix.copy(source.matrixWorld);
        clone.updateMatrix();
        root.add(clone);
      }
      const exporter = new GLTFExporter();
      const result = await exporter.parseAsync(root, { binary: true, onlyVisible: false, trs: true });
      if (!(result instanceof ArrayBuffer)) throw new Error('legacy-capture: exporter did not return GLB');
      return { glb: toBase64(result), bytes: result.byteLength, nodes: found.map(describe) };
    },
    textures(selector: CaptureSelector = {}, max = 64) {
      const byUuid = new Map<string, {
        uuid: string; name: string; colorSpace: string; width: number; height: number;
        canvas: boolean; dataURL: string | null; usedBy: string[];
      }>();
      for (const node of select(selector)) {
        for (const texture of texturesOf(node)) {
          let entry = byUuid.get(texture.uuid);
          if (!entry) {
            const image = texture.image as { width?: number; height?: number; toDataURL?: (type: string) => string } | undefined;
            entry = {
              uuid: texture.uuid,
              name: texture.name,
              colorSpace: String(texture.colorSpace ?? ''),
              width: Number(image?.width ?? 0),
              height: Number(image?.height ?? 0),
              canvas: isCanvasTexture(texture),
              dataURL: typeof image?.toDataURL === 'function' ? image.toDataURL('image/png') : null,
              usedBy: [],
            };
            byUuid.set(texture.uuid, entry);
          }
          if (entry.usedBy.length < 8) entry.usedBy.push(nodePath(node));
        }
      }
      return Array.from(byUuid.values()).slice(0, max);
    },
    runtime() {
      const presence = context.presence;
      const call = (name: string): unknown => {
        const fn = presence?.[name];
        return typeof fn === 'function' ? fn.call(presence) : undefined;
      };
      return {
        foot: context.foot(),
        room: call('currentRoom'),
        acceptedSnapshot: call('acceptedWorldDomainSnapshot'),
        cableRide: call('cableRideSnapshot'),
        serverNow: call('serverNow'),
        worldDomains: context.worldDomains(),
        diagnostics: context.diagnostics?.() ?? null,
        renderCalls: context.renderer.info.render.calls,
        triangles: context.renderer.info.render.triangles,
      };
    },
    support(east: number, north: number, radius = 0.27) {
      const result: Record<string, unknown> = {
        east, north, radius,
        terrain: context.grid.heightAt(east, north),
        canEnter: context.canEnter(east, north),
      };
      for (const key of ['scenery', 'districts', 'forest', 'streetscape'] as const) {
        result[key + 'Blocked'] = context[key].blocked(east, north, radius);
      }
      result.supportAt = context.supportAt(east, north);
      result.domain = context.domainSupport?.(east, north) ?? null;
      return result;
    },
    terrainAt(east: number, north: number) {
      return context.terrainAt?.(east, north) ?? null;
    },
    obstructedAt(east: number, north: number) {
      return context.obstructedAt?.(east, north) ?? null;
    },
    supportData(selector: CaptureSelector = {}) {
      type Box = { min: number[]; max: number[] };
      const out: Array<{
        uuid: string; path: string; floors: Box[]; colliders: Box[];
        anchors: unknown[]; captureKeys: string[];
      }> = [];
      for (const node of select(selector)) {
        const data = node.userData as Record<string, unknown>;
        // Q1 capture-only projection: legacy source builders publish their real
        // authored collision envelopes on userData under explicit keys. Every
        // key below is group-LOCAL (same space as that group's instanceMatrix),
        // so exactly one matrixWorld transform yields world AABBs. Unknown or
        // malformed shapes are skipped rather than guessed.
        const readBoxes = (keys: readonly string[]): { boxes: Box[]; used: string[] } => {
          const boxes: Box[] = [];
          const used: string[] = [];
          for (const key of keys) {
            const value = data?.[key];
            if (!Array.isArray(value)) continue;
            let added = 0;
            for (const item of value) {
              const box = item as Partial<Box>;
              if (!Array.isArray(box?.min) || !Array.isArray(box?.max)) continue;
              if (box.min.length < 3 || box.max.length < 3) continue;
              if (![...box.min, ...box.max].every(Number.isFinite)) continue;
              boxes.push({ min: box.min.slice(0, 3), max: box.max.slice(0, 3) });
              added++;
            }
            if (added) used.push(key);
          }
          return { boxes, used };
        };
        const floorRead = readBoxes(['floors', 'bQ1CaptureFloors']);
        const solidRead = readBoxes(['colliders', 'bR30PhysicalSolids', 'bQ1CaptureColliders']);
        const floors = floorRead.boxes;
        const colliders = solidRead.boxes;
        const anchors = Array.isArray(data?.anchors) ? data.anchors : [];
        if (!floors.length && !colliders.length && !anchors.length) continue;
        const worldBox = (box: Box): Box => {
          const min = [Infinity, Infinity, Infinity];
          const max = [-Infinity, -Infinity, -Infinity];
          for (const x of [box.min[0], box.max[0]]) {
            for (const y of [box.min[1], box.max[1]]) {
              for (const z of [box.min[2], box.max[2]]) {
                const point = new Vector3(x, y, z).applyMatrix4(node.matrixWorld);
                for (let i = 0; i < 3; i++) {
                  const value = point.getComponent(i);
                  if (!Number.isFinite(value)) continue;
                  min[i] = Math.min(min[i], value);
                  max[i] = Math.max(max[i], value);
                }
              }
            }
          }
          return { min, max };
        };
        out.push({
          uuid: node.uuid,
          path: nodePath(node),
          floors: floors.map(worldBox),
          colliders: colliders.map(worldBox),
          anchors,
          captureKeys: [...floorRead.used, ...solidRead.used],
        });
      }
      return out;
    },
    matrix(uuid: string): number[] | null {
      let found: Object3D | undefined;
      context.scene.traverse(node => { if (node.uuid === uuid) found = node; });
      if (!found) return null;
      context.scene.updateMatrixWorld(true);
      return Array.from((found as Object3D).matrixWorld.elements as unknown as number[]);
    },
  });
  host.__bLegacyCapture = api;
  document.dispatchEvent(new CustomEvent('b-legacy-capture-ready'));
}
