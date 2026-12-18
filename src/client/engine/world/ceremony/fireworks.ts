import { Color, type AppBase } from 'playcanvas';
import {
  burstEchoes, burstEnd, burstLifetime, burstSparks, ceremonyCueOffsets, makeCeremonyScores,
  scorePeak, showFlightSeconds, showPointLimit,
  type CelebrationBurst, type CelebrationScore, type CeremonyFireworksCue,
} from '../../../../../tools/voxel-tavern/town-blockout/celebration-fireworks-score';
import { createCeremonyFireworksDispatch } from '../../../../../tools/voxel-tavern/town-blockout/ceremony-fireworks-clock';
import { createFireworksAudio, fireworksBed, type FireworksSoundEvent } from '../../../../../tools/voxel-tavern/town-blockout/celebration-fireworks-audio';
import { ceremonyEveYear, ceremonyMidnight, type CeremonyCue } from '../../../../../tools/voxel-tavern/town-blockout/town-ceremony';

type VisualScore = CelebrationScore & { bursts: readonly CelebrationBurst[] };
type Track = { cue: CeremonyFireworksCue; at: number; score: VisualScore; previousAge: number };
type Lines = { outer: Float32Array; inner: Float32Array; rocket: Float32Array; capacity: number };
const palette = { outer: new Color(), inner: new Color(), rocket: new Color(1, .94, .78) };
const lineBuffer = (vertices: number) => new Float32Array(vertices * 3);

/** PlayCanvas adapter for the authored 3.6 ceremony score. No Presence event is
 * synthesized: this is a deterministic visual cue on each client using the
 * already-authenticated shared environment epoch. */
export function createCeremonyFireworks(
  app: Pick<AppBase, 'drawLineArrays'>,
  groundHeightAt: (east: number, north: number) => number = () => 15,
  getAudioContext: () => AudioContext | undefined = () => undefined,
) {
  const { scores } = makeCeremonyScores(groundHeightAt);
  const peak = scorePeak(Object.entries(scores).flatMap(([key, score]) => score.bursts.map(burst =>
    ({ ...burst, time: burst.time + ceremonyCueOffsets[key as CeremonyFireworksCue] }))));
  if (peak.points > showPointLimit || peak.blooms > 20) throw new Error('Original ceremony fireworks score exceeds its authored budget');
  // ImmediateBatch copies input vertices synchronously. Reuse one bounded pair
  // of vectors instead of caching per-burst Vec3 objects across the whole show.
  const maxBurstSparks = Math.max(...Object.values(scores).flatMap(score => score.bursts.map(burst =>
    burstSparks(burst) * burstEchoes(burst))));
  const capacity = maxBurstSparks * 2;
  const lines: Lines = { outer: lineBuffer(capacity), inner: lineBuffer(capacity), rocket: lineBuffer(12), capacity };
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
      const offset = i * 6;
      const px = x + (burst.x - x) * u * u, py = y + (burst.y - y) * u, pz = z + (burst.z - z) * u;
      points[offset] = px; points[offset + 1] = py; points[offset + 2] = pz;
      points[offset + 3] = px; points[offset + 4] = py - .7; points[offset + 5] = pz;
    }
    app.drawLineArrays(points as unknown as number[], palette.rocket);
  }

  function drawBurst(burst: CelebrationBurst, age: number, reducedMotion: boolean) {
    const sparks = burstSparks(burst), echoes = burstEchoes(burst);
    const count = reducedMotion ? Math.min(32, sparks) : sparks;
    const echoCount = reducedMotion ? 1 : echoes;
    let outerLength = 0, innerLength = 0;
    const life = burstLifetime(burst), brocade = burst.shape === 'brocade';
    const willow = burst.shape === 'willow' || brocade;
    const ring = burst.shape === 'ring' || burst.shape === 'double-ring';
    const trailSpacing = willow ? .105 : burst.shape === 'chrysanthemum' ? .03 : .055;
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
        const gravity = t * t * (brocade ? 2.6 : willow ? 2.1 : 1.15);
        const points = inner ? lines.inner : lines.outer;
        const index = (inner ? innerLength : outerLength) * 3;
        const px = burst.x + dx * spread, py = burst.y + dy * spread - gravity, pz = burst.z + dz * spread;
        points[index] = px; points[index + 1] = py; points[index + 2] = pz;
        points[index + 3] = px - dx * .10; points[index + 4] = py - dy * .10; points[index + 5] = pz - dz * .10;
        if (inner) innerLength += 2; else outerLength += 2;
      }
    }
    palette.outer.fromString(burst.outer); palette.inner.fromString(burst.inner);
    const fade = Math.pow(Math.max(0, 1 - age / life), 1.28);
    palette.outer.r *= fade; palette.outer.g *= fade; palette.outer.b *= fade;
    palette.inner.r *= fade; palette.inner.g *= fade; palette.inner.b *= fade;
    if (outerLength) app.drawLineArrays(lines.outer.subarray(0, outerLength * 3) as unknown as number[], palette.outer);
    if (innerLength) app.drawLineArrays(lines.inner.subarray(0, innerLength * 3) as unknown as number[], palette.inner);
  }

  function draw(now: number, visible: boolean, reducedMotion = false, listener = { x: 224, y: 13.7, z: -188 }) {
    if (disposed || !Number.isFinite(now)) return;
    const sounds: FireworksSoundEvent[] = [];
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
          }
        }
      }
      track.previousAge = Math.max(track.previousAge, elapsed);
      if (!visible || elapsed < 0) continue;
      for (const burst of track.score.bursts) {
        const age = elapsed - burst.time;
        if (age < -showFlightSeconds || age > burstEnd(burst) - burst.time) continue;
        if (age < 0) drawRocket(burst, age, track.score); else drawBurst(burst, age, reducedMotion);
      }
    }
    if (visible && ceremonyTime >= 8 && ceremonyTime < 24 && !reducedMotion) {
      sounds.push(...fireworksBed(Math.max(bedThrough ?? ceremonyTime, ceremonyTime - .15), ceremonyTime, 8, 24, listener));
      bedThrough = ceremonyTime;
    } else bedThrough = undefined;
    audio.play(visible ? sounds : []);
    const musicLevel = ceremonyTime >= -10 && ceremonyTime < 30 ? .3 : 1;
    audio.music(visible ? ceremonyTime : undefined, musicLevel);
  }

  return {
    accept, draw,
    mountSettings(parent: HTMLElement) { audio.mountSettings(parent); },
    destroy() { disposed = true; tracks.length = 0; },
    activeTracks() { return tracks.length; },
    cueOffsets: ceremonyCueOffsets,
  };
}
