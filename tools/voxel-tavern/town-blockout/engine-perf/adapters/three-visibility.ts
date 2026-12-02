import {Box3, Frustum, Matrix4, PerspectiveCamera, Vector3, type Camera} from 'three';
import {findOccluder} from '../rendering/occlusion';
import type {Aabb, OcclusionCamera} from '../rendering/occlusion';
import {shouldDraw} from '../rendering/visibility';
import type {Visibility} from '../rendering/visibility';

/**
 * Three.js adapter for the engine's conservative visibility rules.
 *
 * The adapter turns a real camera plus a list of world-space occluder boxes
 * into proofs the engine may trust for one revision. Everything uncertain is
 * fail-open: an orthographic/rolled camera, an empty box, a stale revision or
 * an occluder that does not fully cover the target leaves the object drawable.
 * That keeps host rendering correct even when the visibility data is poor.
 */

export type ThreeVisibilityEntry = Readonly<{id: string; box: Box3}>;

export type ThreeVisibilityOptions = Readonly<{
  /** World-space padding applied before the frustum test. */
  frustumMargin?: number;
  /** Forwarded to the conservative occluder test. */
  screenMargin?: number;
  depthMargin?: number;
}>;

export type VisibilityResult = Readonly<{
  inFrustum: boolean;
  occlusion: Visibility;
  occluderId?: string;
  /** shouldDraw result using this revision; false only with a current proof. */
  draw: boolean;
  revision: string;
}>;

type OccluderEntry = Readonly<{id: string; aabb: Aabb}>;

const DEG_TO_RAD = Math.PI / 180;

export class ThreeVisibility {
  private readonly options: Required<ThreeVisibilityOptions>;
  private readonly frustum = new Frustum();
  private readonly matrix = new Matrix4();
  private readonly expanded = new Box3();
  private readonly position = new Vector3();
  private readonly forward = new Vector3();
  private readonly up = new Vector3();
  private readonly center = new Vector3();
  private readonly half = new Vector3();
  private camera: Camera | undefined;
  private occluders: readonly OccluderEntry[] = [];
  private revision = '0';
  private frame = 0;

  readonly stats = {frames: 0, tests: 0, occluderTests: 0, hidden: 0};

  constructor(options: ThreeVisibilityOptions = {}) {
    this.options = {
      frustumMargin: Math.max(0, options.frustumMargin ?? 0),
      screenMargin: Math.max(0, options.screenMargin ?? 0),
      depthMargin: Math.max(0, options.depthMargin ?? 0),
    };
  }

  /** Rebuild the frustum (and optionally occluders) for a new frame. */
  update(camera: Camera, occluders?: readonly ThreeVisibilityEntry[]): string {
    this.camera = camera;
    camera.updateMatrixWorld();
    this.matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.matrix);
    this.stats.frames += 1;
    this.frame += 1;
    this.revision = String(this.frame);
    if (occluders) this.setOccluders(occluders);
    return this.revision;
  }

  /** Replace the occluder set. Empty/invalid boxes are ignored. */
  setOccluders(entries: readonly ThreeVisibilityEntry[]): void {
    const next: OccluderEntry[] = [];
    for (const entry of entries) {
      if (typeof entry.id !== 'string' || entry.id.length === 0) continue;
      const box = entry.box;
      if (!box || typeof box.isEmpty !== 'function' || box.isEmpty()) continue;
      box.getCenter(this.center);
      box.getSize(this.half);
      const aabb: Aabb = {
        center: [this.center.x, this.center.y, this.center.z],
        half: [this.half.x / 2, this.half.y / 2, this.half.z / 2],
      };
      next.push({id: entry.id, aabb});
    }
    this.occluders = next;
  }

  get currentRevision(): string {
    return this.revision;
  }

  /** Test one world-space box against the current camera and occluders. */
  test(id: string, box: Box3): VisibilityResult {
    const revision = this.revision;
    this.stats.tests += 1;
    if (!this.camera || !box || typeof box.isEmpty !== 'function' || box.isEmpty()) {
      return {inFrustum: true, occlusion: 'unknown', draw: true, revision};
    }
    const margin = this.options.frustumMargin;
    if (margin > 0) {
      this.expanded.copy(box).expandByScalar(margin);
    } else {
      this.expanded.copy(box);
    }
    const inFrustum = this.frustum.intersectsBox(this.expanded);
    if (!inFrustum) {
      return {inFrustum: false, occlusion: 'unknown', draw: false, revision};
    }
    const camera = this.occlusionCamera();
    if (!camera) {
      return {inFrustum: true, occlusion: 'unknown', draw: true, revision};
    }
    box.getCenter(this.center);
    box.getSize(this.half);
    const target: Aabb = {
      center: [this.center.x, this.center.y, this.center.z],
      half: [this.half.x / 2, this.half.y / 2, this.half.z / 2],
    };
    const candidates: Aabb[] = [];
    for (const entry of this.occluders) {
      if (entry.id !== id) candidates.push(entry.aabb);
    }
    if (candidates.length === 0) {
      return {inFrustum: true, occlusion: 'unknown', draw: true, revision};
    }
    this.stats.occluderTests += 1;
    const hit = findOccluder(target, candidates, camera, {
      screenMargin: this.options.screenMargin,
      depthMargin: this.options.depthMargin,
    });
    if (!hit) {
      return {inFrustum: true, occlusion: 'unknown', draw: true, revision};
    }
    const occluder = this.occluders.find((entry) => entry.aabb === hit && entry.id !== id);
    const draw = shouldDraw(true, 'occluded', revision, revision);
    if (!draw) this.stats.hidden += 1;
    return {inFrustum: true, occlusion: 'occluded', occluderId: occluder?.id, draw, revision};
  }

  /** Whether the engine may hide this box this revision. */
  isVisible(id: string, box: Box3): boolean {
    return this.test(id, box).draw;
  }

  /**
   * Orthographic cameras (and any camera whose projection is not a perspective
   * frustum) fall back to fail-open occlusion: the frustum test still applies.
   */
  private occlusionCamera(): OcclusionCamera | undefined {
    const camera = this.camera;
    if (!(camera instanceof PerspectiveCamera)) return undefined;
    camera.getWorldPosition(this.position);
    camera.getWorldDirection(this.forward);
    if (this.forward.lengthSq() === 0) return undefined;
    this.up.set(0, 1, 0).applyQuaternion(camera.quaternion);
    if (this.up.lengthSq() === 0) return undefined;
    return {
      position: [this.position.x, this.position.y, this.position.z],
      forward: [this.forward.x, this.forward.y, this.forward.z],
      up: [this.up.x, this.up.y, this.up.z],
      fovYRadians: camera.fov * DEG_TO_RAD,
      aspect: camera.aspect,
      near: camera.near,
    };
  }
}
