import type {Object3D} from 'three';
import type {MeshBuilder, MeshKey, Resource} from '../core/contracts';
import {disposeThreeObject, estimateThreeBytes, type ThreePayload} from './three-render-port';

export type ThreeChunkSource = {
  /**
   * Builds the visual for one chunk + tier. Called off the host's frame loop by
   * the engine's build coordinator; must honor `signal` cooperatively (stop
   * generating and return) so stale work can be dropped instead of uploaded.
   */
  build(request: {key: MeshKey; signal: AbortSignal}): Promise<Object3D> | Object3D;
  /** Optional byte override; defaults to the adapter estimate. */
  bytes?(object: Object3D): number;
};

/**
 * Turns a host build callback into the engine's `MeshBuilder` contract. The
 * returned CPU resource only owns the object until the render port adopts it;
 * after adoption the port is responsible for disposal, which is what keeps a
 * cache eviction from destroying geometry that is still being drawn.
 */
export function createThreeChunkBuilder(source: ThreeChunkSource): MeshBuilder<ThreePayload> {
  return {
    async build(request): Promise<Resource<ThreePayload>> {
      const object = await source.build(request);
      if (request.signal.aborted) {
        disposeThreeObject(object);
        throw abortError();
      }
      const bytes = source.bytes ? source.bytes(object) : estimateThreeBytes(object);
      return {
        value: {object, bytes, owned: true},
        bytes,
        dispose: () => disposeThreeObject(object),
      };
    },
  };
}

function abortError(): Error {
  if (typeof DOMException === 'function') return new DOMException('build aborted', 'AbortError');
  const error = new Error('build aborted');
  error.name = 'AbortError';
  return error;
}
