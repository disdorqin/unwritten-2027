import * as pc from 'playcanvas';

/** C-line linear RGB8 irradiance with an explicit physical scale. */
export interface BakedIrradiance {
  texCoord: number;
  encoding: string;
  linearScale: number;
  atlasSize: number;
}

export function decodeIrradiancePixels(sidecar: BakedIrradiance, rgba: Uint8ClampedArray) {
  if (sidecar.texCoord !== 1 || sidecar.encoding !== 'linear RGB8' ||
      !Number.isFinite(sidecar.linearScale) || sidecar.linearScale <= 0 || sidecar.linearScale > 65504 ||
      !Number.isSafeInteger(sidecar.atlasSize) || sidecar.atlasSize <= 0 ||
      rgba.length !== sidecar.atlasSize ** 2 * 4) throw new Error('Unsupported irradiance sidecar');
  const lookup = Uint16Array.from({ length: 256 }, (_, i) => pc.FloatPacking.float2Half(i / 255 * sidecar.linearScale));
  const pixels = new Uint16Array(rgba.length);
  for (let i = 0; i < rgba.length; i += 4) {
    pixels[i] = lookup[rgba[i]]; pixels[i + 1] = lookup[rgba[i + 1]]; pixels[i + 2] = lookup[rgba[i + 2]];
    pixels[i + 3] = 0x3c00;
  }
  return pixels;
}

export function makeIrradianceTexture(device: pc.GraphicsDevice, sidecar: BakedIrradiance, rgba: Uint8ClampedArray) {
  const pixels = decodeIrradiancePixels(sidecar, rgba);
  return new pc.Texture(device, { name: 'Q2 offline irradiance', width: sidecar.atlasSize, height: sidecar.atlasSize,
    format: pc.PIXELFORMAT_RGBA16F, mipmaps: false, addressU: pc.ADDRESS_CLAMP_TO_EDGE, addressV: pc.ADDRESS_CLAMP_TO_EDGE,
    minFilter: pc.FILTER_LINEAR, magFilter: pc.FILTER_LINEAR, levels: [pixels] });
}

interface ReceiverBinding {
  original: pc.StandardMaterial;
  copy: pc.StandardMaterial;
  refs: number;
}
const receivers = new WeakMap<pc.MeshInstance, ReceiverBinding>();
const cloneUsers = new WeakMap<pc.StandardMaterial, number>();

/** Repeated binds to the same receiver and atlas share a lease. A receiver can only
 * display one atlas at a time. Release its active lease before replacing the atlas. */
export function bindStaticIrradiance(meshes: readonly pc.MeshInstance[], texture: pc.Texture) {
  const unique = new Set(meshes);
  for (const mi of unique) {
    const bound = receivers.get(mi);
    if (bound && (mi.material !== bound.copy || bound.copy.lightMap !== texture))
      throw new Error('Irradiance receiver already has a different binding');
    if (!(mi.material instanceof pc.StandardMaterial) || !mi.mesh?.vertexBuffer.format.hasUv(1))
      throw new Error('Irradiance receiver requires StandardMaterial and TEXCOORD_1');
  }
  const leases = new Map<pc.MeshInstance, ReceiverBinding>();
  const copies = new Map<pc.StandardMaterial, pc.StandardMaterial>();
  function release() {
    for (const [mi, binding] of leases) {
      if (--binding.refs > 0) continue;
      receivers.delete(mi);
      if (mi.material === binding.copy) mi.material = binding.original;
      const users = cloneUsers.get(binding.copy)! - 1;
      if (users > 0) cloneUsers.set(binding.copy, users);
      else {
        cloneUsers.delete(binding.copy);
        binding.copy.destroy();
      }
    }
    leases.clear();
  }
  try {
    for (const mi of unique) {
      const bound = receivers.get(mi);
      if (bound) {
        bound.refs++;
        leases.set(mi, bound);
        continue;
      }
      const original = mi.material as pc.StandardMaterial;
      let copy = copies.get(original);
      if (!copy) {
        copy = original.clone() as pc.StandardMaterial;
        try {
          copy.lightMap = texture;
          copy.lightMapUv = 1;
          copy.lightMapChannel = 'rgb';
          copy.update();
        } catch (error) { copy.destroy(); throw error; }
        copies.set(original, copy);
      }
      const binding = { original, copy, refs: 1 };
      cloneUsers.set(copy, (cloneUsers.get(copy) ?? 0) + 1);
      receivers.set(mi, binding);
      leases.set(mi, binding);
      mi.material = copy;
    }
    return release;
  } catch (error) { release(); throw error; }
}

/** One pool per graphics device. Key includes content hash, encoding, sampler and irradiance scale. */
export class Q2ResourcePool<T> {
  private readonly entries = new Map<string, { promise: Promise<T>; refs: number }>();
  constructor(private readonly destroy: (resource: T) => void) {}
  async acquire(key: string, create: () => Promise<T>) {
    let entry = this.entries.get(key);
    if (!entry) {
      entry = { promise: Promise.resolve().then(create), refs: 0 };
      this.entries.set(key, entry);
    }
    entry.refs++;
    let resource: T;
    try { resource = await entry.promise; }
    catch (e) {
      if (this.entries.get(key) === entry) this.entries.delete(key);
      throw e;
    }
    let released = false;
    return { resource, release: () => {
      if (released) return;
      released = true;
      if (--entry.refs === 0) { this.entries.delete(key); this.destroy(resource); }
    } };
  }
}
