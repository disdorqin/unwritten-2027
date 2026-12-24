/** Original 3.6 New Year decor, adapted to the PlayCanvas world without
 * importing the Three.js viewer or changing the shared world host. */
import {
  Entity, Mesh, MeshInstance, StandardMaterial, Texture,
  Vec3, PIXELFORMAT_SRGBA8, FILTER_LINEAR, ADDRESS_CLAMP_TO_EDGE,
  type Application,
} from 'playcanvas';
// Read the frozen layout JSON directly; importing terrain.ts here drags its
// entire 3.6 Three.js terrain stack into the PlayCanvas bundle.
import layout from '../../../../../tools/voxel-tavern/town-blockout/layout.json';
import { tavernModelToPlot } from '../../../../../tools/voxel-tavern/town-blockout/tavern-seats';
import type { CeremonyCue, CeremonyState } from '../../../../../tools/voxel-tavern/town-blockout/town-ceremony';
import { createCeremonyTimeline } from './timeline';
import { createCeremonyFireworks } from './fireworks';
import { createTownAudioDriverPrime } from '../../../../../tools/voxel-tavern/town-blockout/town-audio-driver-prime';
import { playTowerBell, type TowerBellVoice } from '../../../../../tools/voxel-tavern/tower-chime';

const DAY_MS = 86_400_000;
const BEIJING_OFFSET_MS = 8 * 3_600_000;
const OPENING_DAY = Date.UTC(2026, 11, 31);
const SCRIPT_FONT = '"KaiTi", "STKaiti", "Noto Serif CJK SC", "Microsoft YaHei", serif';
const LABEL_FONT = '"Microsoft YaHei", "Noto Sans CJK SC", system-ui, sans-serif';

export function daysUntilTownOpening(epochMs: number): number {
  const beijingDay = Math.floor((epochMs + BEIJING_OFFSET_MS) / DAY_MS) * DAY_MS;
  return (OPENING_DAY - beijingDay) / DAY_MS;
}

export function openingBoardText(days: number): string {
  return days > 0 ? `还有 ${days} 天` : days === 0 ? '今日开镇' : '雪镇纪念';
}

export function ceremonyBellCue(cue: CeremonyCue): { voice: TowerBellVoice; strikes: number } | undefined {
  if (cue.type === 'hourly-chime') return { voice: 'small', strikes: cue.strikes };
  if (cue.type === 'countdown-tick') return { voice: 'tick', strikes: 1 };
  if (cue.type === 'grand-strike') return { voice: 'grand', strikes: 1 };
  return undefined;
}

export function paintTownCouplet(canvas: HTMLCanvasElement, text: string): HTMLCanvasElement {
  canvas.width = 144; canvas.height = 660;
  const ink = canvas.getContext('2d');
  if (!ink) throw new Error('ceremony Canvas2D unavailable');
  const paper = ink.createLinearGradient(0, 0, 144, 660);
  paper.addColorStop(0, '#c64a36'); paper.addColorStop(.53, '#ad312c'); paper.addColorStop(1, '#872729');
  ink.fillStyle = paper; ink.fillRect(0, 0, 144, 660);
  ink.strokeStyle = '#f1bc73'; ink.lineWidth = 3; ink.strokeRect(11, 12, 122, 636);
  for (const y of [29, 628]) {
    ink.fillStyle = '#f1bc73';
    for (const x of [25, 113]) ink.fillRect(x, y, 6, 7);
  }
  ink.textAlign = 'center'; ink.textBaseline = 'middle'; ink.font = `bold 103px ${SCRIPT_FONT}`;
  for (const [index, letter] of Array.from(text).entries()) {
    const y = 104 + index * 113;
    ink.fillStyle = '#f9cb80'; ink.fillText(letter, 73, y + 2);
    ink.fillStyle = '#281a24'; ink.fillText(letter, 71, y);
  }
  return canvas;
}

export function paintTownOpeningBoard(canvas: HTMLCanvasElement, days: number): HTMLCanvasElement {
  canvas.width = 512; canvas.height = 166;
  const ink = canvas.getContext('2d');
  if (!ink) throw new Error('ceremony Canvas2D unavailable');
  const paper = ink.createLinearGradient(0, 0, 0, canvas.height);
  paper.addColorStop(0, '#581f2c'); paper.addColorStop(1, '#351622');
  ink.fillStyle = paper; ink.fillRect(0, 0, canvas.width, canvas.height);
  ink.lineWidth = 7; ink.strokeStyle = '#cf955b'; ink.strokeRect(11, 11, canvas.width - 22, canvas.height - 22);
  ink.lineWidth = 2; ink.strokeRect(23, 23, canvas.width - 46, canvas.height - 46);
  for (const x of [35, canvas.width - 35]) {
    ink.fillStyle = '#d16342'; ink.fillRect(x - 6, 30, 12, canvas.height - 60);
  }
  ink.textAlign = 'center'; ink.textBaseline = 'middle'; ink.fillStyle = '#f5ca8a';
  ink.font = `bold 29px ${LABEL_FONT}`; ink.fillText('开镇日 · 2026.12.31', 256, 55);
  ink.fillStyle = '#ffe8ad'; ink.font = `bold 57px ${LABEL_FONT}`;
  ink.fillText(openingBoardText(days), 256, 116, 410);
  return canvas;
}

export type CeremonyHostArgs = {
  app: Application; camera: Entity; root: Entity;
  /** Exact shared terrain sampler; defaults to the authored legacy launch datum when not supplied. */
  groundHeightAt?: (east: number, north: number) => number;
};
export type CeremonyHostFrame = {
  epochMs: number | null | undefined;
  domain: string;
  worldReady: boolean;
  visible: boolean;
  dt: number;
};
export type CeremonyHost = {
  update(frame: CeremonyHostFrame): void;
  /** Read-only phase/state for the renderer; cue subscribers are per host and never persisted. */
  state(): CeremonyState | undefined;
  onCue(listener: (cue: CeremonyCue) => void): () => void;
  destroy(): void;
};

type Decor = { entity: Entity; mesh: Mesh; material: StandardMaterial; texture: Texture; canvas: HTMLCanvasElement };
type Plot = (typeof layout.plots)[number];
export type CeremonyLabelSpec = { plot: Plot; offset: readonly [number, number, number]; width: number; height: number; yaw?: number; source: 'east' | 'west' | 'board' };

function paintCanvas(kind: CeremonyLabelSpec['source']): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  if (kind === 'east') return paintTownCouplet(canvas, '瑞雪迎新岁');
  if (kind === 'west') return paintTownCouplet(canvas, '华灯照福门');
  return paintTownOpeningBoard(canvas, daysUntilTownOpening(0));
}

function plotById(id: string): Plot {
  const plot = layout.plots.find(candidate => candidate.id === id);
  if (!plot) throw new Error(`missing original town plot: ${id}`);
  return plot;
}

/** Frozen 3.6 landmark-tower.ts bell stop: 27 stair risers, then its
 * clocktowerHeight lift and listener point 1.8m above the deck. */
export function originalTowerBellWorldPosition(): readonly [number, number, number] {
  const plot = plotById('clocktower');
  const bellY = .3125 + 27 * 12 * .21875;
  const shaft = Math.max(0, Math.min(bellY, 53.5) - 10.25);
  const bellDeck = bellY + Math.round((shaft * 5 / 16) * 32) / 32;
  return [plot.origin[0] + .65, plot.origin[2] + bellDeck + 1.8, -plot.origin[1] + .65];
}

export function originalCeremonyLabelSpecs(): CeremonyLabelSpec[] {
  const tower = plotById('clocktower'), post = plotById('post-office');
  const tavern = plotById('tavern'), workshop = plotById('lantern-workshop');
  const tavernPoint = tavernModelToPlot(tavern);
  const result: CeremonyLabelSpec[] = [];
  for (const side of [-1, 1]) {
    const source = side > 0 ? 'east' : 'west';
    result.push(
      { plot: tower, offset: [side * 3.25, 4.94, 6.672], width: .49, height: 2.24, source },
      { plot: post, offset: [side * 1.52, 1.76, 7.582], width: .37, height: 1.7, source },
      { plot: tavern, offset: tavernPoint(side * 1.30, 4.55, 6.20), width: .35, height: 1.60, source },
      // The workshop entrance faces west; original timber posts already carry its porch roof.
      { plot: workshop, offset: [-7.56, 2.55, 2.12 * side], width: .40, height: 1.83, yaw: -Math.PI / 2, source },
    );
  }
  result.push({ plot: tower, offset: [0, 7.42, 6.858], width: 4.10, height: 1.33, source: 'board' });
  return result;
}

function createLabel(app: Application, parent: Entity, spec: CeremonyLabelSpec): Decor {
  const canvas = paintCanvas(spec.source);
  const texture = new Texture(app.graphicsDevice, {
    name: `luna-ceremony:${spec.source}`, width: canvas.width, height: canvas.height,
    format: PIXELFORMAT_SRGBA8, mipmaps: false, minFilter: FILTER_LINEAR, magFilter: FILTER_LINEAR,
    addressU: ADDRESS_CLAMP_TO_EDGE, addressV: ADDRESS_CLAMP_TO_EDGE,
  });
  const mesh = new Mesh(app.graphicsDevice);
  const material = new StandardMaterial();
  try {
  texture.setSource(canvas);
  material.name = `original 3.6 ceremony ${spec.source}`;
  material.useLighting = false; material.useSkybox = false;
  material.diffuse.set(0, 0, 0); material.emissive.set(1, 1, 1); material.emissiveMap = texture; material.update();
  const width = spec.width / 2, height = spec.height / 2;
  const east = Math.cos(spec.yaw ?? 0) * width, north = -Math.sin(spec.yaw ?? 0) * width;
  const x = spec.plot.origin[0] + spec.offset[0], y = spec.plot.origin[2] + spec.offset[1];
  const z = -spec.plot.origin[1] + spec.offset[2];
  mesh.setPositions(new Float32Array([
    x - east, y + height, z - north, x + east, y + height, z + north,
    x - east, y - height, z - north, x + east, y - height, z + north,
  ]));
  mesh.setNormals(new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]));
  // Canvas uploads use top-left row order in both PlayCanvas backends.
  // Match the existing original post plaques; top vertices read v=0.
  mesh.setUvs(0, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]));
  mesh.setIndices(new Uint16Array([0, 2, 1, 2, 3, 1])); mesh.update();
  const entity = new Entity(`original-3.6-ceremony:${spec.source}:${spec.plot.id}`);
  entity.addComponent('render', { meshInstances: [new MeshInstance(mesh, material, entity)], castShadows: false, receiveShadows: false });
  parent.addChild(entity);
  return { entity, mesh, material, texture, canvas };
  } catch (error) {
    mesh.destroy(); material.destroy(); texture.destroy();
    throw error;
  }
}

/** Luna-owned ceremony module. The shared host supplies the one authoritative
 * environment epoch; this module never reads wall-clock or modifies host state. */
export function createCeremonyHost({ app, camera, root, groundHeightAt }: CeremonyHostArgs): CeremonyHost {
  const mount = new Entity('luna-ceremony-host');
  root.addChild(mount);
  const owned: Decor[] = [];
  try {
    for (const spec of originalCeremonyLabelSpecs()) owned.push(createLabel(app, mount, spec));
  } catch (error) {
    mount.destroy();
    for (const item of owned) { item.mesh.destroy(); item.material.destroy(); item.texture.destroy(); }
    throw error;
  }
  const board = owned.find(item => item.canvas.width === 512)!;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const cueListeners = new Set<(cue: CeremonyCue) => void>();
  const overlay = document.createElement('div');
  overlay.setAttribute('aria-live', 'polite'); overlay.setAttribute('aria-atomic', 'true');
  overlay.dataset.lunaCeremony = 'true';
  overlay.style.cssText = 'position:fixed;inset:0;z-index:40;pointer-events:none;display:none;font-family:"Microsoft YaHei","Noto Sans CJK SC",system-ui,sans-serif;color:#ffe8ad;text-shadow:0 2px 8px #24111ddd;text-align:center;';
  const countdown = document.createElement('div');countdown.dataset.lunaCue='countdown';
  countdown.style.cssText = 'position:absolute;left:50%;bottom:calc(14vh + env(safe-area-inset-bottom));transform:translateX(-50%);font-size:clamp(3rem,12vw,8rem);font-weight:800;line-height:1;';
  const banner = document.createElement('div');banner.dataset.lunaCue='new-year';banner.hidden=true;
  banner.style.cssText = 'position:absolute;left:50%;top:calc(18vh + env(safe-area-inset-top));transform:translateX(-50%);max-width:min(92vw,42rem);padding:.7em 1.2em;border:2px solid #cf955b;border-radius:.35em;background:linear-gradient(180deg,#581f2cf2,#351622ee);font-size:clamp(1.25rem,5vw,3rem);font-weight:700;white-space:nowrap;';
  const audioSettings = document.createElement('details');
  audioSettings.dataset.lunaAudio = 'true';
  audioSettings.style.cssText = 'position:absolute;right:var(--luna-audio-right,calc(10px + env(safe-area-inset-right)));bottom:var(--luna-audio-bottom,calc(10px + env(safe-area-inset-bottom)));left:var(--luna-audio-left,auto);top:var(--luna-audio-top,auto);pointer-events:auto;border:1px solid #d8cfb6;border-radius:12px;background:#fff9ebed;color:#35473e;font:12px system-ui;box-shadow:0 2px 8px #263a291a;';
  const audioToggle = document.createElement('summary');
  audioToggle.textContent = '♫ 音效';
  audioToggle.setAttribute('aria-label', '烟花音效设置');
  audioSettings.append(audioToggle);
  const closeAudioSettings = () => { audioSettings.open = false; };
  app.graphicsDevice.canvas.addEventListener('pointerdown', closeAudioSettings);
  overlay.append(countdown, banner, audioSettings);
  app.graphicsDevice.canvas.parentElement?.appendChild(overlay);
  let bannerUntil = -Infinity;
  const audioDriver = createTownAudioDriverPrime(() => new AudioContext());
  let audio: AudioContext | undefined;
  const fireworks = createCeremonyFireworks(app, groundHeightAt, () => audio, mount);
  fireworks.mountSettings(audioSettings);
  const controls = audioSettings.querySelector<HTMLElement>('.town-bgm-controls');
  if (controls) controls.style.cssText = 'display:flex;align-items:center;flex-wrap:wrap;gap:5px 8px;';
  const slider = controls?.querySelector('input[type="range"]') as HTMLInputElement | null;
  if (slider) slider.style.cssText = 'width:min(86px,25vw);accent-color:#e6bf82;min-height:32px;';
  let audioEnabled = false;
  const enableAudio = () => {
    if (audioEnabled) return;
    audioEnabled = true;
    window.removeEventListener('pointerdown', enableAudio);
    window.removeEventListener('keydown', enableAudio);
    try {
      audio = audioDriver.get();
      if (audio.state !== 'running') void audio.resume().catch(() => {});
    } catch { /* Audio availability never gates the world or ceremony clock. */ }
  };
  window.addEventListener('pointerdown', enableAudio, { once: true, passive: true });
  window.addEventListener('keydown', enableAudio, { once: true });
  const bellPoint = new Vec3(...originalTowerBellWorldPosition());
  let previousEpoch: number | undefined;
  const timeline = createCeremonyTimeline(cue => {
    if (cue.type === 'new-year') { bannerUntil = cue.at + 9_000; banner.textContent = '新年快乐 · 雪镇开镇'; banner.hidden = false; }
    fireworks.accept(cue, authoritativeEpoch ?? cue.at, previousEpoch ?? cue.at);
    const bell = ceremonyBellCue(cue);
    if (bell && audio?.state === 'running') {
      const distance = camera.getPosition().distance(bellPoint);
      playTowerBell(audio, bell.voice, distance, bell.strikes, Math.max(0, authoritativeEpoch! - cue.at));
    }
    for (const listener of [...cueListeners]) listener(cue);
  });
  let authoritativeEpoch: number | undefined;
  let lastBoardDay: number | undefined;
  let epochDiscontinuity = false;
  let destroyed = false;
  function update({ epochMs, domain, worldReady, visible }: CeremonyHostFrame): void {
    if (destroyed) return;
    const hasEpoch = epochMs !== null && epochMs !== undefined && Number.isFinite(epochMs);
    const active = domain === 'town' && worldReady && visible && hasEpoch;
    mount.enabled = active;
    overlay.style.display = active ? 'block' : 'none';
    if (!active && audioSettings.open) closeAudioSettings();
    if (!hasEpoch) { epochDiscontinuity = true; fireworks.suspendSpatialAudio(); countdown.textContent = ''; return; }
    previousEpoch = authoritativeEpoch;
    authoritativeEpoch = epochMs!;
    const beijingDay = Math.floor((epochMs! + BEIJING_OFFSET_MS) / DAY_MS);
    if (beijingDay !== lastBoardDay) {
      lastBoardDay = beijingDay;
      paintTownOpeningBoard(board.canvas, daysUntilTownOpening(epochMs!));
      board.texture.setSource(board.canvas);
    }
    // Advance even while hidden/out-of-domain so reconnect/re-entry never replays a cue.
    timeline.advance(epochMs!, active, epochDiscontinuity);
    epochDiscontinuity = false;
    const position = camera.getPosition();
    const right = camera.right;
    fireworks.draw(epochMs!, active, reducedMotion.matches, {
      x: position.x, y: position.y, z: position.z, rightX: right.x, rightZ: right.z,
    });
    const seconds = timeline.state()?.secondsToMidnight;
    const shown = seconds !== null && seconds !== undefined && seconds <= 60 && seconds > 0 ? String(Math.ceil(seconds)) : '';
    if (countdown.textContent !== shown) countdown.textContent = shown;
    if (epochMs! >= bannerUntil && !banner.hidden) { banner.hidden = true; banner.textContent = ''; }
  }
  return {
    update,
    state: () => timeline.state(),
    onCue(listener) {
      if (destroyed) return () => {};
      cueListeners.add(listener);
      return () => cueListeners.delete(listener);
    },
    destroy() {
      if (destroyed) return;
      destroyed = true; fireworks.destroy(); mount.destroy(); overlay.remove();
      app.graphicsDevice.canvas.removeEventListener('pointerdown', closeAudioSettings);
      window.removeEventListener('pointerdown', enableAudio);
      window.removeEventListener('keydown', enableAudio);
      cueListeners.clear();
      for (const item of owned) { item.mesh.destroy(); item.material.destroy(); item.texture.destroy(); }
      if (audio && audio.state !== 'closed') void audio.close().catch(() => {});
    },
  };
}
