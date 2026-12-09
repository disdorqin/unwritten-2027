/**
 * Q2 first-turn prewarm, part 2: budgeted draw-readiness.
 *
 * Why this exists. PlayCanvas 2.24.3 creates a WebGPU render pipeline inside `draw()`
 * (`WebgpuRenderPipeline.get` -> `wgpu.createRenderPipeline`) and uploads vertex/index
 * buffers and textures on the first draw that needs them. There is no async variant on
 * that path. So a single "warm" frame issues every pipeline creation and every upload at
 * once, the GPU process spends 266-600 ms executing that backlog, and the stall lands on
 * the player's first interactive turn instead of on the loading screen.
 *
 * What this does. It splits that one frame into budgeted steps. Each step makes exactly
 * one pipeline-signature group draw-ready by drawing it on its own, so the pipeline
 * creations and uploads are spread across frames instead of concentrated in one.
 *
 * Pipeline identity is preserved. The step never changes material, blend/depth/cull state,
 * vertex layout or render target: it only toggles `MeshInstance.visible` and
 * `MeshInstance.cull`. `MeshInstance.cull` is frustum culling only; the pipeline's cullMode
 * comes from `WebgpuGraphicsDevice.setCullMode`, which reads the material. So the pipeline
 * created here is the same object the interactive frame would create.
 *
 * Ordering. Plan after static clustering, HLOD and any other staging is installed, because
 * instancing changes the vertex layout and therefore the pipeline signature.
 */

import { Texture, type Entity, type MeshInstance, type RenderComponent } from 'playcanvas';

export interface PrewarmGroup {
  key: string;
  instances: MeshInstance[];
  /** Exact: vertex + index bytes the first draw of this group pushes to the GPU. */
  geometryBytes: number;
  /** Best effort: bytes of textures reachable through the materials' parameter maps. */
  textureBytes: number;
  /** True when any instance draws through an instancing vertex buffer. */
  instanced: boolean;
}

export interface PrewarmPlan {
  groups: PrewarmGroup[];
  totalInstances: number;
  skipped: { reason: string; count: number }[];
  geometryBytes: number;
  textureBytes: number;
  /**
   * Unique textures that still need uploading, largest first. Uploading these separately
   * takes the texture cost out of the first draw of their group, so a draw step is left with
   * pipeline creation plus geometry only.
   */
  textures: Texture[];
}

export interface TextureUploadBudget {
  /** Upper bound on textures uploaded in one step. Always at least one. */
  maxTextures?: number;
  /** Upper bound on estimated texture bytes per step. Always at least one texture. */
  maxBytes?: number;
}

export interface TextureUploadStepResult {
  uploaded: number;
  /** Textures already uploaded according to the engine, so no upload was issued. */
  alreadyUploaded: number;
  bytes: number;
  /** Wall time of the upload calls. Not the GPU-process cost; drain separately. */
  uploadMs: number;
  done: boolean;
  remaining: number;
}

export interface PrewarmBudget {
  /** Upper bound on pipeline-signature groups drawn in one step. Always at least one. */
  maxGroups?: number;
  /** Upper bound on estimated upload bytes per step. Always at least one group. */
  maxBytes?: number;
}

export interface PrewarmStepResult {
  /** Groups made draw-ready by this step. */
  groups: number;
  instances: number;
  geometryBytes: number;
  textureBytes: number;
  /** Wall time of the step's own render call. Not the GPU-process cost; drain separately. */
  renderMs: number;
  done: boolean;
  /** Groups still waiting. */
  remaining: number;
}

export interface PrewarmSession {
  plan: PrewarmPlan;
  /** Index of the next group to warm. */
  nextIndex: number;
  steps: number;
  done: boolean;
  /** Index of the next texture to upload. */
  nextTextureIndex: number;
  /** True once every planned texture has been uploaded. */
  texturesDone: boolean;
}

const DEFAULT_MAX_GROUPS = 2;

/** Every texture this instance can cause to be uploaded, deduplicated within the instance. */
function texturesOf(instance: MeshInstance): Texture[] {
  const material = instance.material as unknown as Record<string, unknown> | null;
  if (!material) return [];
  const found = new Set<Texture>();
  const consider = (value: unknown) => { if (value instanceof Texture) found.add(value); };
  // StandardMaterial keeps maps as own properties (`_diffuseMap`, `_normalMap`, ...).
  for (const value of Object.values(material)) consider(value);
  // Other material types expose them through the parameter map instead.
  const parameters = material.parameters;
  if (parameters instanceof Map) for (const value of parameters.values()) consider(value);
  return Array.from(found);
}

function textureBytes(texture: Texture): number {
  // A mip chain adds ~1/3 on top of the base level.
  return Math.round(texture.width * texture.height * 4 * (texture.mipmaps ? 4 / 3 : 1));
}

/**
 * Signature of everything the engine folds into the render-pipeline lookup that is knowable
 * before drawing. Over-grouping only costs an extra step; under-grouping only repeats work.
 * The render target is deliberately absent: it is the host's, and every step uses the same one.
 */
function signatureOf(instance: MeshInstance, discriminate?: (instance: MeshInstance) => string | null): string | null {
  const mesh = instance.mesh;
  if (!mesh) return null;
  const primitive = mesh.primitive?.[0];
  const vertexBuffer = mesh.vertexBuffer;
  if (!primitive || !vertexBuffer) return null;
  const instancing = instance.instancingData?.vertexBuffer ?? null;
  return JSON.stringify([
    instance.material?.id ?? null,
    primitive.type,
    vertexBuffer.format?.renderingHash ?? null,
    instancing ? instancing.format?.renderingHash ?? null : null,
    mesh.indexBuffer?.[0]?.format ?? null,
    instance.flipFacesFactor,
    instance.stencilFront ? instance.stencilFront.key ?? 'front' : null,
    instance.stencilBack ? instance.stencilBack.key ?? 'back' : null,
    instance.castShadows,
    discriminate?.(instance) ?? null,
  ]);
}

export interface PrewarmPlanOptions {
  /**
   * Extra discriminator for state this module cannot read from a MeshInstance, such as the
   * owning RenderComponent's layers. Returning the same value merges the instances.
   */
  discriminate?: (instance: MeshInstance) => string | null;
}

/**
 * Collect the instances the next frame will actually draw, by walking the live hierarchy.
 *
 * This is NOT complete on its own. The PlayCanvas static batcher adds its baked MeshInstance
 * straight to the scene layers (`Batch.addToLayers`), never to an entity, so a hierarchy walk
 * misses every batched instance. Use {@link collectSceneDrawInstances} unless the subtree is
 * known to hold no batch groups.
 */
export function collectDrawInstances(root: Entity): MeshInstance[] {
  const instances: MeshInstance[] = [];
  for (const component of root.findComponents('render') as RenderComponent[]) {
    if (!component.enabled || !component.entity.enabled) continue;
    for (const instance of component.meshInstances) instances.push(instance);
  }
  return instances;
}

interface LayerLike { enabled: boolean; meshInstancesSet?: Set<MeshInstance> }
interface SceneLike { layers?: { layerList?: readonly LayerLike[] } }

/**
 * The authoritative draw set: every MeshInstance registered on an enabled scene layer,
 * including the ones the static batcher owns. Plan from this after all staging is installed.
 */
export function collectSceneDrawInstances(app: { scene?: SceneLike }): MeshInstance[] {
  const seen = new Set<MeshInstance>();
  for (const layer of app.scene?.layers?.layerList ?? []) {
    if (!layer.enabled || !layer.meshInstancesSet) continue;
    for (const instance of layer.meshInstancesSet) seen.add(instance);
  }
  return Array.from(seen);
}

/**
 * Group the instances that the interactive frame is going to draw. Instances that are
 * already hidden, non-culled or not renderable are reported, never silently warmed.
 */
export function planFirstTurnPrewarm(
  instances: readonly MeshInstance[],
  options: PrewarmPlanOptions = {},
): PrewarmPlan {
  const groups = new Map<string, PrewarmGroup>();
  const skippedReasons = new Map<string, number>();
  // A shared texture is uploaded once, by whichever group draws it first, so charge it once.
  const chargedTextures = new Set<Texture>();
  const uniqueTextures = new Set<Texture>();
  let totalInstances = 0;
  for (const instance of instances) {
    const skip = (reason: string) => skippedReasons.set(reason, (skippedReasons.get(reason) ?? 0) + 1);
    if (!instance.visible) { skip('already hidden; not part of the interactive draw set'); continue; }
    // An instance with culling already disabled is still drawn every frame, so it still needs
    // its pipeline and uploads. It is planned like any other; the step restores cull to false.
    const key = signatureOf(instance, options.discriminate);
    const mesh = instance.mesh;
    if (key === null || !mesh) { skip('no mesh, primitive or vertex buffer to draw'); continue; }
    totalInstances += 1;
    const geometryBytes = (mesh.vertexBuffer?.numBytes ?? 0) + (mesh.indexBuffer?.[0]?.numBytes ?? 0);
    let chargedTextureBytes = 0;
    for (const texture of texturesOf(instance)) {
      uniqueTextures.add(texture);
      if (chargedTextures.has(texture)) continue;
      chargedTextures.add(texture);
      chargedTextureBytes += textureBytes(texture);
    }
    const instanced = Boolean(instance.instancingData);
    const existing = groups.get(key);
    if (existing) {
      existing.instances.push(instance);
      existing.geometryBytes += geometryBytes;
      existing.textureBytes += chargedTextureBytes;
      existing.instanced ||= instanced;
    } else {
      groups.set(key, { key, instances: [instance], geometryBytes, textureBytes: chargedTextureBytes, instanced });
    }
  }
  const list = Array.from(groups.values());
  return {
    groups: list,
    totalInstances,
    skipped: Array.from(skippedReasons, ([reason, count]) => ({ reason, count })),
    geometryBytes: list.reduce((sum, group) => sum + group.geometryBytes, 0),
    textureBytes: list.reduce((sum, group) => sum + group.textureBytes, 0),
    // Largest first: the expensive uploads get their own steps instead of landing in a draw.
    textures: Array.from(uniqueTextures).sort((a, b) => textureBytes(b) - textureBytes(a)),
  };
}

export function createPrewarmSession(plan: PrewarmPlan): PrewarmSession {
  return {
    plan,
    nextIndex: 0,
    steps: 0,
    done: plan.groups.length === 0,
    nextTextureIndex: 0,
    texturesDone: plan.textures.length === 0,
  };
}

/**
 * Append groups that appeared after the plan was made, keeping all finished work.
 *
 * A streamed scene mounts chunks while the prewarm runs, so the draw set grows rather than
 * staying the set captured at entry. Throwing on that — which is what a strict "same scene"
 * guard does — fails the whole prewarm and warms nothing. Restarting from scratch would throw
 * away every group already warmed. Appending covers the growth incrementally: the group list
 * grows, `nextIndex` keeps pointing at the first unfinished group, and new textures go after
 * the ones already uploaded so `nextTextureIndex` stays valid.
 */
export function extendPrewarmSession(session: PrewarmSession, extra: PrewarmPlan): PrewarmStepResult {
  const knownTextures = new Set(session.plan.textures);
  const addedTextures = extra.textures.filter(texture => !knownTextures.has(texture));
  if (extra.groups.length > 0 || addedTextures.length > 0) {
    session.plan = {
      groups: [...session.plan.groups, ...extra.groups],
      totalInstances: session.plan.totalInstances + extra.totalInstances,
      skipped: [...session.plan.skipped, ...extra.skipped],
      geometryBytes: session.plan.geometryBytes + extra.geometryBytes,
      textureBytes: session.plan.textureBytes + extra.textureBytes,
      textures: [...session.plan.textures, ...addedTextures],
    };
    if (addedTextures.length > 0) session.texturesDone = false;
    if (extra.groups.length > 0) session.done = false;
  }
  return {
    groups: extra.groups.length,
    instances: extra.totalInstances,
    geometryBytes: extra.geometryBytes,
    textureBytes: extra.textureBytes,
    renderMs: 0,
    done: session.done,
    remaining: session.plan.groups.length - session.nextIndex,
  };
}

/**
 * Upload the next budgeted slice of textures without drawing anything.
 *
 * `Texture.upload()` calls the device's immediate upload path, so this moves the texture cost
 * out of the first draw of the group that uses it. A draw step is then left with pipeline
 * creation and geometry only, which is what keeps a single loading frame bounded.
 *
 * Only textures the engine still marks as needing an upload are touched: calling `upload()`
 * on an already-uploaded texture would re-upload it for nothing.
 */
export function stepTextureUpload(
  session: PrewarmSession,
  options: { budget?: TextureUploadBudget; now?: () => number } = {},
): TextureUploadStepResult {
  const now = options.now ?? (() => performance.now());
  const { plan } = session;
  if (session.nextTextureIndex >= plan.textures.length) {
    session.texturesDone = true;
    return { uploaded: 0, alreadyUploaded: 0, bytes: 0, uploadMs: 0, done: true, remaining: 0 };
  }
  const maxTextures = Math.max(1, Math.floor(options.budget?.maxTextures ?? 4));
  const maxBytes = options.budget?.maxBytes;
  let uploaded = 0;
  let alreadyUploaded = 0;
  let bytes = 0;
  const started = now();
  let uploadMs = 0;
  while (session.nextTextureIndex < plan.textures.length && uploaded + alreadyUploaded < maxTextures) {
    const texture = plan.textures[session.nextTextureIndex];
    const cost = textureBytes(texture);
    // Always take at least one texture so a huge texture cannot stall the loop.
    if (uploaded + alreadyUploaded > 0 && maxBytes !== undefined && bytes + cost > maxBytes) break;
    session.nextTextureIndex += 1;
    const pending = (texture as unknown as { _needsUpload?: boolean })._needsUpload;
    const pendingMips = (texture as unknown as { _needsMipmapsUpload?: boolean })._needsMipmapsUpload;
    if (pending === false && pendingMips === false) { alreadyUploaded += 1; continue; }
    const call = now();
    texture.upload();
    uploadMs += now() - call;
    uploaded += 1;
    bytes += cost;
  }
  session.texturesDone = session.nextTextureIndex >= plan.textures.length;
  return {
    uploaded,
    alreadyUploaded,
    bytes,
    uploadMs: uploadMs || now() - started,
    done: session.texturesDone,
    remaining: plan.textures.length - session.nextTextureIndex,
  };
}

/**
 * Instances added since an earlier plan, for re-warming a newly mounted region.
 *
 * A container mounted after the first prewarm still pays its own first-draw cost on the next
 * turn. Plan the delta and run the same texture + draw steps over it before input is opened,
 * otherwise "arriving in a new area" reproduces the stall the first prewarm removed.
 */
export function planMountedDelta(
  instances: readonly MeshInstance[],
  alreadyPlanned: Pick<ReadonlySet<MeshInstance>, 'has'>,
  options: PrewarmPlanOptions = {},
): PrewarmPlan {
  return planFirstTurnPrewarm(instances.filter(instance => !alreadyPlanned.has(instance)), options);
}

/** Every instance a plan covers, for building the `alreadyPlanned` set of a later delta. */
export function plannedInstances(plan: PrewarmPlan): Set<MeshInstance> {
  const set = new Set<MeshInstance>();
  for (const group of plan.groups) for (const instance of group.instances) set.add(instance);
  return set;
}

/**
 * Draw the next budgeted slice of groups on their own. `render` must be the host's own
 * frame render, so the render target, camera layers and pass setup are identical to the
 * interactive frame. Visibility and culling are always restored, including on a throw.
 */
export function stepPrewarm(
  session: PrewarmSession,
  options: { render(): void; budget?: PrewarmBudget; now?: () => number },
): PrewarmStepResult {
  const state = session;
  const now = options.now ?? (() => performance.now());
  const { plan } = state;
  if (state.nextIndex >= plan.groups.length) {
    state.done = true;
    return { groups: 0, instances: 0, geometryBytes: 0, textureBytes: 0, renderMs: 0, done: true, remaining: 0 };
  }
  const maxGroups = Math.max(1, Math.floor(options.budget?.maxGroups ?? DEFAULT_MAX_GROUPS));
  const maxBytes = options.budget?.maxBytes;
  const selected: PrewarmGroup[] = [];
  let bytes = 0;
  for (let i = state.nextIndex; i < plan.groups.length && selected.length < maxGroups; i += 1) {
    const group = plan.groups[i];
    const cost = group.geometryBytes + group.textureBytes;
    // Always take at least one group so a single huge group cannot stall the loop forever.
    if (selected.length > 0 && maxBytes !== undefined && bytes + cost > maxBytes) break;
    selected.push(group);
    bytes += cost;
  }
  const selectedInstances = new Set<MeshInstance>();
  for (const group of selected) for (const instance of group.instances) selectedInstances.add(instance);

  const restore: (() => void)[] = [];
  for (const group of plan.groups) {
    for (const instance of group.instances) {
      const visible = instance.visible;
      const cull = instance.cull;
      restore.push(() => { instance.visible = visible; instance.cull = cull; });
      instance.visible = selectedInstances.has(instance);
      // Frustum culling only; the pipeline cullMode still comes from the material.
      instance.cull = false;
    }
  }
  const started = now();
  let renderMs = 0;
  try {
    options.render();
  } finally {
    renderMs = now() - started;
    for (const undo of restore.reverse()) undo();
  }
  state.nextIndex += selected.length;
  state.steps += 1;
  state.done = state.nextIndex >= plan.groups.length;
  return {
    groups: selected.length,
    instances: selectedInstances.size,
    geometryBytes: selected.reduce((sum, group) => sum + group.geometryBytes, 0),
    textureBytes: selected.reduce((sum, group) => sum + group.textureBytes, 0),
    renderMs,
    done: state.done,
    remaining: plan.groups.length - state.nextIndex,
  };
}
