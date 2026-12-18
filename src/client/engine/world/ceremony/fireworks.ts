import {
  BLEND_ADDITIVEALPHA, CULLFACE_NONE, Color, Entity, Mesh, MeshInstance,
  PRIMITIVE_TRIANGLES, SEMANTIC_ATTR1, SEMANTIC_ATTR2, SEMANTIC_COLOR, SEMANTIC_POSITION, ShaderMaterial,
  type Application, type Entity as PcEntity,
} from 'playcanvas';
import {
  burstEchoes, burstLifetime, burstSparks, ceremonyCueOffsets, makeCeremonyScores,
  showFlightSeconds, showPointLimit,
  type CelebrationBurst, type CelebrationScore, type CeremonyFireworksCue,
} from '../../../../../tools/voxel-tavern/town-blockout/celebration-fireworks-score';
import { createCeremonyFireworksDispatch } from '../../../../../tools/voxel-tavern/town-blockout/ceremony-fireworks-clock';
import { createFireworksAudio, fireworksBed, type FireworksSoundEvent } from '../../../../../tools/voxel-tavern/town-blockout/celebration-fireworks-audio';
import { ceremonyEveYear, ceremonyMidnight, type CeremonyCue } from '../../../../../tools/voxel-tavern/town-blockout/town-ceremony';
import {
  estimateFinalePeak, finaleBurstEchoes, finaleBurstLifetime, finaleBurstSparks, makeFinaleLayerBursts,
  type CeremonyScores, type FinaleBurst,
} from './finale-layers';
import { createFinaleAudio, type SpatialFirecracker } from './finale-audio';

type VisualBurst = CelebrationBurst | FinaleBurst;
type VisualScore = CelebrationScore & { bursts: readonly VisualBurst[] };
type Track = { cue: CeremonyFireworksCue; at: number; score: VisualScore; previousAge: number };
type Lines = { outer: Float32Array; inner: Float32Array; rocket: Float32Array; capacity: number };
const palette = { outer: new Color(), inner: new Color(), rocket: new Color(1, .94, .78) };
const lineBuffer = (vertices: number) => new Float32Array(vertices * 3);
// The original Three.js Color(hex) converts authored sRGB hex values to linear
// channels before its tone-mapped shader. PlayCanvas Color.fromString keeps
// them sRGB, so convert at this adapter boundary before uploading vertex data.
export function linearizeThreeSrgbChannels(color: Color) {
  const channel = (value: number) => value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4;
  color.r = channel(color.r); color.g = channel(color.g); color.b = channel(color.b);
}
// Layer-specific bursts carry jewel-toned companion sparks, so each flower
// reads as colored firework rather than a white particle cloud.
const finaleChromas = ['#ff3157', '#ffb126', '#12d9ae', '#287dff', '#b443ff', '#ff3db9'].map(hex => {
  const color = new Color(); color.fromString(hex); linearizeThreeSrgbChannels(color); return color;
});
const spriteShader = {
  uniqueName: 'luna-original-ceremony-point-sprites-v1',
  attributes: { vertex_position: SEMANTIC_POSITION, vertex_color: SEMANTIC_COLOR,
    vertex_attrib1: SEMANTIC_ATTR1, vertex_attrib2: SEMANTIC_ATTR2 },
  vertexGLSL: `
    attribute vec3 vertex_position; attribute vec4 vertex_color; attribute vec4 vertex_attrib1; attribute vec3 vertex_attrib2;
    uniform mat4 matrix_model; uniform mat4 matrix_viewProjection; uniform vec2 viewportSize;
    varying vec4 vColor; varying vec2 vCorner;
    void main() {
      vec4 clipPosition = matrix_viewProjection * matrix_model * vec4(vertex_position, 1.0);
      float size = clamp(vertex_attrib1.x * sqrt(105.0 / max(14.0, clipPosition.w)), 1.8, 15.0);
      vec4 tailClip = matrix_viewProjection * matrix_model * vec4(vertex_attrib2, 1.0);
      vec2 axis = normalize(clipPosition.xy / clipPosition.w - tailClip.xy / tailClip.w + vec2(0.0, 0.00001));
      vec2 corner = vertex_attrib1.yz; vCorner = corner; vColor = vertex_color;
      vec2 offset = vec2(-axis.y, axis.x) * corner.x + axis * corner.y * vertex_attrib1.w;
      clipPosition.xy += offset * (2.0 * size / viewportSize) * clipPosition.w;
      gl_Position = clipPosition;
    }`,
  vertexWGSL: `
    attribute vertex_position: vec3f; attribute vertex_color: vec4f; attribute vertex_attrib1: vec4f; attribute vertex_attrib2: vec3f;
    uniform matrix_model: mat4x4f; uniform matrix_viewProjection: mat4x4f; uniform viewportSize: vec2f;
    varying vColor: vec4f; varying vCorner: vec2f;
    @vertex fn vertexMain(input: VertexInput) -> VertexOutput {
      var output: VertexOutput;
      var clipPosition = uniform.matrix_viewProjection * uniform.matrix_model * vec4f(input.vertex_position, 1.0);
      let size = clamp(input.vertex_attrib1.x * sqrt(105.0 / max(14.0, clipPosition.w)), 1.8, 15.0);
      let tailClip = uniform.matrix_viewProjection * uniform.matrix_model * vec4f(input.vertex_attrib2, 1.0);
      let axis = normalize(clipPosition.xy / clipPosition.w - tailClip.xy / tailClip.w + vec2f(0.0, 0.00001));
      let corner = input.vertex_attrib1.yz;
      let offset = vec2f(-axis.y, axis.x) * corner.x + axis * corner.y * input.vertex_attrib1.w;
      output.vCorner = corner; output.vColor = input.vertex_color;
      clipPosition = vec4f(clipPosition.xy + offset * (2.0 * size / uniform.viewportSize) * clipPosition.w, clipPosition.zw);
      output.position = clipPosition;
      return output;
    }`,
  fragmentGLSL: `
    #include "gammaPS"
    varying vec4 vColor; varying vec2 vCorner;
    void main() {
      float d = length(vCorner) * 2.0;
      float halo = 1.0 - smoothstep(0.2, 1.0, d);
      float core = 1.0 - smoothstep(0.08, 0.43, d);
      // Keep the heart warm, but let each shell's authored hue survive the
      // tone-map. The previous 58% white mix erased the four-layer palette.
      vec3 rgb = mix(vColor.rgb, vec3(1.0, 0.96, 0.84), core * 0.08);
      // Fireworks are emissive, not lit scene materials: retain jewel-channel
      // energy and let SRC_ALPHA+ONE handle opacity instead of crushing hues.
      gl_FragColor = vec4(gammaCorrectOutput(rgb), vColor.a * (halo * 0.41 + core * 0.59));
    }`,
  fragmentWGSL: `
    #include "gammaPS"
    varying vColor: vec4f; varying vCorner: vec2f;
    @fragment fn fragmentMain(input: FragmentInput) -> FragmentOutput {
      let d = length(input.vCorner) * 2.0;
      let halo = 1.0 - smoothstep(0.2, 1.0, d);
      let core = 1.0 - smoothstep(0.08, 0.43, d);
      let rgb = mix(input.vColor.rgb, vec3f(1.0, 0.96, 0.84), core * 0.08);
      var output: FragmentOutput;
      output.color = vec4f(gammaCorrectOutput(rgb), input.vColor.a * (halo * 0.41 + core * 0.59));
      return output;
    }`,
};

function createPointSpriteBatch(app: Application, parent: PcEntity) {
  const maxPoints = showPointLimit, maxVertices = maxPoints * 4, maxIndices = maxPoints * 6;
  const positions = new Float32Array(maxVertices * 3), colors = new Float32Array(maxVertices * 4);
  const styles = new Float32Array(maxVertices * 4), tails = new Float32Array(maxVertices * 3);
  const indices = new Uint32Array(maxIndices);
  const corners = [[-.5, -.5], [.5, -.5], [.5, .5], [-.5, .5]] as const;
  for (let point = 0; point < maxPoints; point++) {
    const v = point * 4, i = point * 6;
    indices.set([v, v + 1, v + 2, v, v + 2, v + 3], i);
    for (let c = 0; c < 4; c++) { const offset = (v + c) * 4; styles[offset + 1] = corners[c]![0]; styles[offset + 2] = corners[c]![1]; }
  }
  const mesh = new Mesh(app.graphicsDevice);
  mesh.clear(true, false, maxVertices, maxIndices);
  mesh.setPositions(positions, 3, maxVertices); mesh.setColors(colors, 4, maxVertices);
  mesh.setVertexStream(SEMANTIC_ATTR1, styles, 4, maxVertices);
  mesh.setVertexStream(SEMANTIC_ATTR2, tails, 3, maxVertices); mesh.setIndices(indices, maxIndices);
  mesh.update(PRIMITIVE_TRIANGLES, false);
  const material = new ShaderMaterial(spriteShader);
  // The fragment shader attenuates alpha for the soft halo/core. ONE+ONE
  // ignores that alpha and makes every sprite's transparent corner add full RGB.
  // SRC_ALPHA+ONE honors the authored falloff; do not premultiply RGB as well.
  material.blendType = BLEND_ADDITIVEALPHA; material.depthWrite = false; material.cull = CULLFACE_NONE;
  const viewport = new Float32Array([app.graphicsDevice.width, app.graphicsDevice.height]);
  material.setParameter('viewportSize', viewport); material.update();
  const entity = new Entity('luna-ceremony-fireworks');
  const draw = new MeshInstance(mesh, material, entity); draw.cull = false;
  entity.addComponent('render', { meshInstances: [draw], castShadows: false, receiveShadows: false });
  parent.addChild(entity); entity.enabled = false;
  let count = 0, disposed = false;
  function append(x: number, y: number, z: number, color: Color, strength: number, radius: number,
    tailX = x, tailY = y, tailZ = z, stretch = 1.45) {
    if (count >= maxPoints) throw new Error('Original ceremony fireworks exceed the verified point budget');
    const v = count * 4, colorAlpha = Math.max(0, Math.min(1, strength));
    for (let c = 0; c < 4; c++) {
      const vertex = v + c, p = vertex * 3, rgba = vertex * 4, style = vertex * 4;
      positions[p] = x; positions[p + 1] = y; positions[p + 2] = z;
      tails[p] = tailX; tails[p + 1] = tailY; tails[p + 2] = tailZ;
      colors[rgba] = color.r; colors[rgba + 1] = color.g; colors[rgba + 2] = color.b; colors[rgba + 3] = colorAlpha;
      styles[style] = radius; styles[style + 3] = stretch;
    }
    count++;
  }
  return {
    append,
    begin() { count = 0; },
    flush() {
      const activeVertices = count * 4, activeIndices = count * 6;
      if (!activeVertices) { entity.enabled = false; mesh.primitive[0]!.count = 0; return; }
      viewport[0] = app.graphicsDevice.width; viewport[1] = app.graphicsDevice.height;
      material.setParameter('viewportSize', viewport);
      mesh.setPositions(positions, 3, activeVertices); mesh.setColors(colors, 4, activeVertices);
      mesh.setVertexStream(SEMANTIC_ATTR1, styles, 4, activeVertices);
      mesh.setVertexStream(SEMANTIC_ATTR2, tails, 3, activeVertices);
      // Quad topology is fixed; change the drawn prefix without re-uploading it.
      mesh.update(PRIMITIVE_TRIANGLES, false);
      mesh.primitive[0]!.count = activeIndices; entity.enabled = true;
    },
    destroy() { if (disposed) return; disposed = true; entity.destroy(); material.destroy(); if (mesh.refCount < 1) mesh.destroy(); },
    get count() { return count; },
  };
}

/** PlayCanvas adapter for the authored 3.6 ceremony score. No Presence event is
 * synthesized: this is a deterministic visual cue on each client using the
 * already-authenticated shared environment epoch. */
export function createCeremonyFireworks(
  app: Application,
  groundHeightAt: (east: number, north: number) => number = () => 15,
  getAudioContext: () => AudioContext | undefined = () => undefined,
  parent?: PcEntity,
) {
  const authored = makeCeremonyScores(groundHeightAt);
  const accompaniment = makeFinaleLayerBursts(groundHeightAt);
  const scores: CeremonyScores = {
    ...authored.scores,
    'fireworks-main': {
      ...authored.scores['fireworks-main'], duration: 35,
      launchPoints: [...authored.scores['fireworks-main'].launchPoints, ...accompaniment.launchPoints],
      bursts: [...authored.scores['fireworks-main'].bursts, ...accompaniment.bursts],
    },
  };
  const peak = estimateFinalePeak(scores);
  if (peak.points > showPointLimit) throw new Error('Ceremony score exceeds its verified show point budget');
  // ImmediateBatch copies input vertices synchronously. Reuse one bounded pair
  // of vectors instead of caching per-burst Vec3 objects across the whole show.
  const maxBurstSparks = Math.max(...Object.values(scores).flatMap(score => score.bursts.map(burst =>
    finaleBurstSparks(burst) * finaleBurstEchoes(burst))));
  const capacity = maxBurstSparks * 2;
  const lines: Lines = { outer: lineBuffer(capacity), inner: lineBuffer(capacity), rocket: lineBuffer(12), capacity };
  const pointSprites = parent && app.graphicsDevice.isWebGL2 ? createPointSpriteBatch(app, parent) : undefined;
  const dispatch = createCeremonyFireworksDispatch(showFlightSeconds);
  const audio = createFireworksAudio(getAudioContext, false);
  const tracks: Track[] = [];
  let bedThrough: number | undefined;
  let disposed = false;

  function accept(cue: CeremonyCue, now: number, observedFrom: number): boolean {
    if (disposed || !Number.isFinite(now) || !Number.isFinite(observedFrom)) return false;
    if (cue.type !== 'fireworks-main' && cue.type !== 'fireworks-far' && cue.type !== 'fireworks-finale') return false;
    const key: CeremonyFireworksCue = cue.type;
    const table = scores[key];
    const started = dispatch(table, cue.at, observedFrom, () => now, (score, playback) => {
      if (tracks.some(track => track.cue === key && track.at === cue.at)) return false;
      tracks.push({ cue: key, at: playback.startAt, score, previousAge: playback.ageSeconds });
      return true;
    });
    return started;
  }

  function drawRocket(burst: CelebrationBurst, age: number, score: VisualScore) {
    const launch = score.launchPoints.find(point => point.id === burst.launchId);
    const x = launch?.x ?? burst.x, y = launch?.y ?? 15, z = launch?.z ?? burst.z + 5;
    const points = lines.rocket;
    for (let i = 0; i < 6; i++) {
      const u = Math.max(0, (age + showFlightSeconds - i * .025) / showFlightSeconds);
      const tailU = Math.max(0, (age + showFlightSeconds - .045 - i * .025) / showFlightSeconds);
      const offset = i * 6;
      const px = x + (burst.x - x) * u * u, py = y + (burst.y - y) * u, pz = z + (burst.z - z) * u;
      const tx = x + (burst.x - x) * tailU * tailU, ty = y + (burst.y - y) * tailU, tz = z + (burst.z - z) * tailU;
      if (pointSprites) { pointSprites.append(px, py, pz, palette.rocket, (6 - i) / 6, 8 - i * .65, tx, ty, tz, 1.1); continue; }
      points[offset] = px; points[offset + 1] = py; points[offset + 2] = pz;
      points[offset + 3] = px; points[offset + 4] = py - .7; points[offset + 5] = pz;
    }
    app.drawLineArrays(points as unknown as number[], palette.rocket);
  }

  function drawFinaleBurst(burst: FinaleBurst, age: number, reducedMotion: boolean) {
    const count = reducedMotion ? Math.min(28, burst.sparks) : burst.sparks;
    const echoCount = reducedMotion ? 1 : burst.echoes;
    let outerLength = 0, innerLength = 0;
    const life = finaleBurstLifetime(burst);
    palette.outer.fromString(burst.outer); palette.inner.fromString(burst.inner);
    linearizeThreeSrgbChannels(palette.outer); linearizeThreeSrgbChannels(palette.inner);
    const fade = Math.pow(Math.max(0, 1 - age / life), burst.layer === 'mountain-willow' ? .92 : 1.18);
    for (let i = 0; i < count; i++) {
      const u = (i + .5) / count;
      let state = (burst.seed + Math.imul(i + 1, 0x9e3779b9)) >>> 0;
      state = (Math.imul(state ^ (state >>> 16), 0x7feb352d) + 0x846ca68b) >>> 0;
      const jitter = (state >>> 8) / 0x1000000;
      const shimmer = ((Math.imul(state, 1664525) + 1013904223) >>> 8) / 0x1000000;
      const ring = burst.layer === 'sky-flower' && (burst.shape === 'ring' || burst.shape === 'double-ring');
      const secondRing = ring && burst.shape === 'double-ring' && i >= count * .52;
      const phi = ring
        ? burst.facing + Math.PI * 2 * u + burst.seed * .000001
        : burst.layer === 'sky-flower' || burst.layer === 'mountain-willow'
        ? burst.facing + i * 2.399963 + burst.seed * .000001
        : burst.facing + (u - .5) * burst.spread + (jitter - .5) * .12;
      let lift: number;
      if (burst.layer === 'fountain') lift = .40 + .55 * jitter;
      else if (burst.layer === 'roof-fan') lift = .10 + .55 * jitter;
      else if (burst.layer === 'mountain-willow') lift = .18 + .82 * jitter;
      else if (ring) lift = secondRing ? .31 + (jitter - .5) * .055 : burst.shape === 'double-ring'
        ? -.23 + (jitter - .5) * .045 : (jitter - .5) * .06;
      else lift = 1 - 2 * u;
      const horizontal = Math.sqrt(Math.max(0, 1 - lift * lift));
      const dx = Math.sin(phi) * horizontal, dy = lift, dz = -Math.cos(phi) * horizontal;
      const speed = burst.radius * (.76 + .24 * shimmer) * (secondRing ? .67 : 1);
      const gravity = burst.layer === 'fountain' ? 1.0 : burst.layer === 'roof-fan' ? 1.55 : burst.layer === 'mountain-willow' ? 3.35 : 1.15;
      for (let trail = 0; trail < echoCount; trail++) {
        const t = age - trail * burst.echoSpacing;
        if (t < 0 || t > life) continue;
        const radius = speed * (1 - Math.exp(-t * (burst.layer === 'fountain' ? 1.85 : 1.52)));
        const tailT = Math.max(0, t - .075);
        const tailRadius = speed * (1 - Math.exp(-tailT * (burst.layer === 'fountain' ? 1.85 : 1.52)));
        const px = burst.x + dx * radius, py = burst.y + dy * radius - t * t * gravity, pz = burst.z + dz * radius;
        const tx = burst.x + dx * tailRadius, ty = burst.y + dy * tailRadius - tailT * tailT * gravity;
        const tz = burst.z + dz * tailRadius;
        // Reserve warm white for the fine inner filament; coloring every shell
        // independently makes additive overdraw wash the whole canopy to white.
        const inner = i % (burst.layer === 'fountain' ? 9 : 11) === 0;
        if (pointSprites) {
          const pulse = burst.layer === 'fountain' && (i % 5 === 0) ? .72 + .28 * Math.abs(Math.sin(t * 18 + jitter * 8)) : 1;
          const accent = finaleChromas[(burst.seed >>> 3) % finaleChromas.length]!;
          const sparkColor = inner ? palette.inner : i % 7 === 0 ? accent : palette.outer;
          pointSprites.append(px, py, pz, sparkColor,
            fade * (1 - trail * .19) * pulse * (trail ? .25 : .39), trail ? 6.4
              : burst.layer === 'fountain' ? 10.2 : burst.layer === 'sky-flower' ? 12.4 : 9.1,
            tx, ty, tz, trail ? 1.3 : burst.layer === 'sky-flower' ? 2.15 : 1.85);
          continue;
        }
        const points = inner ? lines.inner : lines.outer;
        const index = (inner ? innerLength : outerLength) * 3;
        points[index] = px; points[index + 1] = py; points[index + 2] = pz;
        points[index + 3] = px - dx * .14; points[index + 4] = py - dy * .14; points[index + 5] = pz - dz * .14;
        if (inner) innerLength += 2; else outerLength += 2;
      }
    }
    if (pointSprites) return;
    palette.outer.r *= fade; palette.outer.g *= fade; palette.outer.b *= fade;
    palette.inner.r *= fade; palette.inner.g *= fade; palette.inner.b *= fade;
    if (outerLength) app.drawLineArrays(lines.outer.subarray(0, outerLength * 3) as unknown as number[], palette.outer);
    if (innerLength) app.drawLineArrays(lines.inner.subarray(0, innerLength * 3) as unknown as number[], palette.inner);
  }

  function drawBurst(burst: VisualBurst, age: number, reducedMotion: boolean) {
    if ('layer' in burst) { drawFinaleBurst(burst, age, reducedMotion); return; }
    const sparks = burstSparks(burst), echoes = burstEchoes(burst);
    const count = reducedMotion ? Math.min(32, sparks) : sparks;
    const echoCount = reducedMotion ? 1 : echoes;
    let outerLength = 0, innerLength = 0;
    const life = burstLifetime(burst), brocade = burst.shape === 'brocade';
    const willow = burst.shape === 'willow' || brocade;
    const ring = burst.shape === 'ring' || burst.shape === 'double-ring';
    const trailSpacing = willow ? .105 : burst.shape === 'chrysanthemum' ? .03 : .055;
    palette.outer.fromString(burst.outer); palette.inner.fromString(burst.inner);
    linearizeThreeSrgbChannels(palette.outer); linearizeThreeSrgbChannels(palette.inner);
    const fade = Math.pow(Math.max(0, 1 - age / life), 1.28);
    for (let i = 0; i < count; i++) {
      const angle = i * 2.399963 + burst.x;
      const height = 1 - 2 * (i + .5) / count;
      const circle = Math.sqrt(1 - height * height);
      const dx = Math.cos(angle) * (ring ? 1 : circle);
      const dy = ring ? Math.sin(angle) : height;
      const dz = ring ? Math.sin(angle) * .25 : Math.sin(angle) * circle;
      const innerRing = burst.shape === 'double-ring' && i >= count / 1.6;
      const speed = (.76 + ((i * 17) % 31) / 86) * burst.radius * (innerRing ? .6 : 1);
      const inner = i % 5 === 0;
      for (let trail = 0; trail < echoCount; trail++) {
        const t = age - trail * trailSpacing;
        if (t < 0 || t > life) continue;
        const spread = speed * (1 - Math.exp(-t * 1.52));
        const tailT = Math.max(0, t - .075);
        const tailSpread = speed * (1 - Math.exp(-tailT * 1.52));
        const gravity = t * t * (brocade ? 2.6 : willow ? 2.1 : 1.15);
        const px = burst.x + dx * spread, py = burst.y + dy * spread - gravity, pz = burst.z + dz * spread;
        const tailGravity = tailT * tailT * (brocade ? 2.6 : willow ? 2.1 : 1.15);
        const tx = burst.x + dx * tailSpread, ty = burst.y + dy * tailSpread - tailGravity;
        const tz = burst.z + dz * tailSpread;
        if (pointSprites) {
          const intensity = Math.pow(1 - age / life, 1.28) * (1 - trail * .23);
          const flicker = age < .35 || i % 4 !== 0 || Math.sin(i * 8 + age * 24) > -.43 ? 1 : .3;
          pointSprites.append(px, py, pz, inner ? palette.inner : palette.outer, intensity * flicker,
            trail ? 4.7 : 7.8, tx, ty, tz, trail ? 1.15 : 1.85);
          continue;
        }
        const points = inner ? lines.inner : lines.outer;
        const index = (inner ? innerLength : outerLength) * 3;
        points[index] = px; points[index + 1] = py; points[index + 2] = pz;
        points[index + 3] = px - dx * .10; points[index + 4] = py - dy * .10; points[index + 5] = pz - dz * .10;
        if (inner) innerLength += 2; else outerLength += 2;
      }
    }
    if (pointSprites) return;
    palette.outer.r *= fade; palette.outer.g *= fade; palette.outer.b *= fade;
    palette.inner.r *= fade; palette.inner.g *= fade; palette.inner.b *= fade;
    if (outerLength) app.drawLineArrays(lines.outer.subarray(0, outerLength * 3) as unknown as number[], palette.outer);
    if (innerLength) app.drawLineArrays(lines.inner.subarray(0, innerLength * 3) as unknown as number[], palette.inner);
  }

  const spatialAudio = createFinaleAudio(getAudioContext);
  function draw(now: number, visible: boolean, reducedMotion = false,
    listener: { x: number; y: number; z: number; rightX?: number; rightZ?: number } = { x: 224, y: 13.7, z: -188 }) {
    if (disposed || !Number.isFinite(now)) return;
    pointSprites?.begin();
    const sounds: FireworksSoundEvent[] = [];
    const firecrackers: SpatialFirecracker[] = [];
    const eveYear = ceremonyEveYear(now, 480);
    const ceremonyTime = (now - ceremonyMidnight(eveYear, 480)) / 1000;
    for (let i = tracks.length - 1; i >= 0; i--) {
      const track = tracks[i]!;
      const elapsed = (now - track.at) / 1000;
      if (elapsed >= track.score.duration) { tracks.splice(i, 1); continue; }
      if (visible && elapsed > track.previousAge) {
        const previous = Math.max(track.previousAge, elapsed - .20);
        const distanceTo = (x: number, y: number, z: number) => Math.hypot(listener.x - x, listener.y - y, listener.z - z);
        for (const burst of track.score.bursts) {
          const launchTime = burst.time - showFlightSeconds;
          const launch = track.score.launchPoints.find(point => point.id === burst.launchId);
          const seed = Math.round(burst.x * 997 + burst.z * 37 + burst.time * 1000);
          if (launchTime >= previous && launchTime < elapsed && launch) {
            sounds.push({ kind: 'whoosh', offset: launchTime - elapsed, distance: distanceTo(launch.x, launch.y, launch.z), seed });
          }
          if (burst.time >= previous && burst.time < elapsed) {
            sounds.push({ kind: 'boom', offset: burst.time - elapsed,
              distance: distanceTo(burst.x, burst.y, burst.z), grade: burst.grade, seed });
            if ('layer' in burst) {
              const dx = burst.x - listener.x, dz = burst.z - listener.z;
              const horizontal = Math.hypot(dx, dz) || 1;
              firecrackers.push({ at: burst.time - elapsed, distance: distanceTo(burst.x, burst.y, burst.z),
                pan: (dx * (listener.rightX ?? 1) + dz * (listener.rightZ ?? 0)) / horizontal,
                seed: burst.seed, layer: burst.layer });
            }
          }
        }
      }
      track.previousAge = Math.max(track.previousAge, elapsed);
      if (!visible || elapsed < 0) continue;
      for (const burst of track.score.bursts) {
        const age = elapsed - burst.time;
        if (age < -showFlightSeconds || age > finaleBurstLifetime(burst) + .22) continue;
        if (age < 0) drawRocket(burst, age, track.score); else drawBurst(burst, age, reducedMotion);
      }
    }
    if (visible && ceremonyTime >= 8 && ceremonyTime < 24 && !reducedMotion) {
      sounds.push(...fireworksBed(Math.max(bedThrough ?? ceremonyTime, ceremonyTime - .15), ceremonyTime, 8, 24, listener));
      bedThrough = ceremonyTime;
    } else bedThrough = undefined;
    audio.play(visible ? sounds : []);
    spatialAudio.setAudible(visible);
    if (visible) spatialAudio.play(firecrackers);
    const musicLevel = ceremonyTime >= -10 && ceremonyTime < 30 ? .3 : 1;
    audio.music(visible ? ceremonyTime : undefined, musicLevel);
    pointSprites?.flush();
  }

  return {
    accept, draw,
    mountSettings(parent: HTMLElement) { audio.mountSettings(parent, spatialAudio.setSettings); },
    suspendSpatialAudio() { spatialAudio.setAudible(false); },
    destroy() { if (disposed) return; disposed = true; tracks.length = 0; pointSprites?.destroy(); spatialAudio.destroy(); },
    activeTracks() { return tracks.length; },
    activeAudioVoices() { return spatialAudio.activeVoices; },
    cueOffsets: ceremonyCueOffsets,
  };
}
