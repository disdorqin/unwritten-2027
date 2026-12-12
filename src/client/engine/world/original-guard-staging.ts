/** Restore only the permanent crate and stove at the two 3.6 ZA-29 posts.
 * One lit draw, no new S or duty state. The rear gate's south approach is
 * still in mountain (N664.85), before the authenticated N668 handoff. */
import {
  Entity, Mesh, MeshInstance, StandardMaterial, Texture, PIXELFORMAT_RGBA8,
  FILTER_NEAREST, ADDRESS_CLAMP_TO_EDGE, type Application,
} from 'playcanvas';
import { decodeBase64Bytes } from '../assets/decode-base64-bytes';
import type { DomainLoader } from './domain-loader';
import source from './original-guard-staging.json';

export const guardStageOwners = {
  west: {
    id: 'original-west/q1-crater/0:0',
    sha256: '2d06f953ec82485f4c79911d6fcd73698fa1b7607b7ac2cb2e0cfee451565da7',
  },
  mountain: {
    id: 'front-r2/mountain/d-r30-ridge-256-654',
    sha256: 'd56da0c351fab6aa4267234185c99c3a0054dfdfa9b0ad141283f71c3ce74129',
  },
} as const;
type Domain = keyof typeof guardStageOwners;

export function guardStageMesh(domain: Domain) {
  const site = source[domain];
  const positions: number[] = [], normals: number[] = [], uv: number[] = [], colors: number[] = [], indices: number[] = [];
  for (let i = 0; i < site.matrices.length; i += 16) {
    const offset = positions.length / 3, tint = i / 16 * 3;
    // Original stage boxes are axis-aligned. Their face normals, UVs and
    // linear colours carry through unchanged, including the lid and clasp.
    for (let j = 0; j < source.positions.length; j += 3) {
      for (let k = 0; k < 3; k++) positions.push(site.matrices[i + 12 + k] + source.positions[j + k] * site.matrices[i + k * 5]);
      colors.push(site.colors[tint], site.colors[tint + 1], site.colors[tint + 2], 1);
    }
    uv.push(...source.uv);
    normals.push(...source.normals);
    for (const index of source.indices) indices.push(index + offset);
  }
  return { positions, normals, uv, colors, indices };
}

function mount(app: Application, domain: Domain) {
  const site = source[domain], data = guardStageMesh(domain);
  const entity = new Entity(site.name);
  const texture = new Texture(app.graphicsDevice, {
    name: 'za29-voxel-grain', width: 16, height: 16, format: PIXELFORMAT_RGBA8,
    minFilter: FILTER_NEAREST, magFilter: FILTER_NEAREST, mipmaps: false, flipY: false,
    addressU: ADDRESS_CLAMP_TO_EDGE, addressV: ADDRESS_CLAMP_TO_EDGE,
    levels: [decodeBase64Bytes(source.grainRGBA)],
  });
  const material = new StandardMaterial(), mesh = new Mesh(app.graphicsDevice);
  let draw: MeshInstance | undefined;
  const remove = () => {
    entity.destroy();
    if (!draw) mesh.destroy();
    material.destroy();
    texture.destroy();
  };
  try {
    material.diffuse.set(1, 1, 1);
    material.diffuseVertexColor = true;
    material.vertexColorGamma = false;
    material.diffuseMap = texture;
    material.useMetalness = true;
    material.metalness = 0;
    material.gloss = 0;
    material.update();
    mesh.setPositions(data.positions);
    mesh.setNormals(data.normals);
    mesh.setUvs(0, data.uv);
    mesh.setColors(data.colors);
    mesh.setIndices(data.indices);
    mesh.update();
    draw = new MeshInstance(mesh, material, entity);
    entity.addComponent('render', { meshInstances: [draw], castShadows: false, receiveShadows: false });
    entity.setLocalPosition(site.east, site.height, -site.north);
    app.root.addChild(entity);
    return remove;
  } catch (error) {
    if (draw && !entity.render) draw.destroy();
    remove();
    throw error;
  }
}

export function createGuardStaging(app: Application, loader: Pick<DomainLoader, 'getSlot' | 'trackScopedCompanion'>,
  report: (error: unknown) => void) {
  const rejected = new WeakSet<Entity>();
  let current: Entity | undefined, release: (() => void) | undefined, disposed = false;
  function sync(active: boolean, domain: string) {
    if (disposed) return;
    if (!active || (domain !== 'west' && domain !== 'mountain')) { release?.(); return; }
    const owner = guardStageOwners[domain], slot = loader.getSlot(owner.id);
    const visual = slot?.state === 'mounted' && slot.chunk.domainId === domain && slot.mounted?.lod === 0
      ? slot.mounted.loads.find(l => l.key.contentHash === owner.sha256 && l.key.level === 0)?.visual
      : undefined;
    if (visual === current) return;
    release?.();
    if (!visual || rejected.has(visual)) return;
    let remove: (() => void) | undefined;
    try {
      remove = mount(app, domain);
      const untrack = loader.trackScopedCompanion(owner.id, () => retire());
      function retire() {
        if (release !== retire) return;
        current = undefined;
        release = undefined;
        untrack();
        remove?.();
      }
      current = visual;
      release = retire;
    } catch (error) {
      remove?.();
      rejected.add(visual);
      report(error);
    }
  }
  return { sync, dispose() { disposed = true; release?.(); } };
}
