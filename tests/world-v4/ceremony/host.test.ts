import test from 'node:test';
import assert from 'node:assert/strict';
import { Application, BLENDMODE_ONE, BLENDMODE_SRC_ALPHA, Color as PlayCanvasColor, Entity, NullGraphicsDevice } from 'playcanvas';
import { Color as ThreeColor } from 'three';
import { playTowerBell } from '../../../tools/voxel-tavern/tower-chime';
import { createCeremonyFireworks, linearizeThreeSrgbChannels } from '../../../src/client/engine/world/ceremony/fireworks';
import {
  ceremonyBellCue, daysUntilTownOpening, openingBoardText, originalCeremonyLabelSpecs, originalTowerBellWorldPosition,
} from '../../../src/client/engine/world/ceremony/host';
import { createCeremonyTimeline } from '../../../src/client/engine/world/ceremony/timeline';
import { estimateFinalePeak, makeFinaleLayerBursts } from '../../../src/client/engine/world/ceremony/finale-layers';
import { createFinaleAudio } from '../../../src/client/engine/world/ceremony/finale-audio';
import { ceremonyCueOffsets, makeCeremonyScores, showPointLimit } from '../../../tools/voxel-tavern/town-blockout/celebration-fireworks-score';

const beijing = (year: number, month: number, day: number, hour = 0, minute = 0, second = 0) =>
  Date.UTC(year, month - 1, day, hour - 8, minute, second);

test('PlayCanvas fireworks colors match the original Three.js sRGB-hex linear channels', () => {
  for (const hex of ['#ffc26b', '#fff1c7', '#ff5767', '#f599df', '#7ad9ff', '#76f6db', '#b48cff']) {
    const playcanvas = new PlayCanvasColor(); playcanvas.fromString(hex); linearizeThreeSrgbChannels(playcanvas);
    const three = new ThreeColor(hex);
    assert.ok(Math.abs(playcanvas.r - three.r) < 1e-7, `${hex} red`);
    assert.ok(Math.abs(playcanvas.g - three.g) < 1e-7, `${hex} green`);
    assert.ok(Math.abs(playcanvas.b - three.b) < 1e-7, `${hex} blue`);
  }
});

test('soft sprite shader uses SRC_ALPHA plus ONE so halo/core alpha reaches the framebuffer blend', () => {
  const canvas = { width: 64, height: 64, style: {}, addEventListener() {}, removeEventListener() {},
    getBoundingClientRect() { return { width: 64, height: 64, left: 0, top: 0 }; } } as unknown as HTMLCanvasElement;
  const device = new NullGraphicsDevice(canvas);
  Object.defineProperty(device, 'isWebGL2', { value: true });
  const app = new Application(canvas, { graphicsDevice: device });
  const root = new Entity('ceremony-blend-test'); app.root.addChild(root);
  const fireworks = createCeremonyFireworks(app, () => 15, () => undefined, root);
  try {
    const spriteRoot = root.findByName('luna-ceremony-fireworks') as Entity | null;
    assert(spriteRoot?.render);
    const material = spriteRoot!.render!.meshInstances[0]!.material;
    assert(material);
    const state = material.blendState;
    assert.equal(state.blend, true);
    assert.equal(state.colorSrcFactor, BLENDMODE_SRC_ALPHA);
    assert.equal(state.colorDstFactor, BLENDMODE_ONE);
    assert.equal(state.alphaSrcFactor, BLENDMODE_SRC_ALPHA);
    assert.equal(state.alphaDstFactor, BLENDMODE_ONE);
  } finally { fireworks.destroy(); app.destroy(); }
});

test('opening board follows Beijing calendar boundaries and preserves original wording', () => {
  assert.equal(daysUntilTownOpening(beijing(2026, 12, 30, 23, 59, 59)), 1);
  assert.equal(daysUntilTownOpening(beijing(2026, 12, 31)), 0);
  assert.equal(daysUntilTownOpening(beijing(2027, 1, 1)), -1);
  assert.deepEqual([1, 0, -1].map(openingBoardText), ['还有 1 天', '今日开镇', '雪镇纪念']);
});

test('scheduled chimes reuse original 3.6 bell voices and strike counts', () => {
  assert.deepEqual(ceremonyBellCue({ type: 'hourly-chime', at: 1, hour: 21, strikes: 3 }), { voice: 'small', strikes: 3 });
  assert.deepEqual(ceremonyBellCue({ type: 'countdown-tick', at: 2, secondsLeft: 9 }), { voice: 'tick', strikes: 1 });
  assert.deepEqual(ceremonyBellCue({ type: 'grand-strike', at: 3, index: 12, total: 12 }), { voice: 'grand', strikes: 1 });
  assert.equal(ceremonyBellCue({ type: 'new-year', at: 4 }), undefined);
  assert.deepEqual(originalTowerBellWorldPosition(), [226.65, 98.51875, -222.35]);
});

test('late ceremony audio skips already missed strikes instead of replaying them', () => {
  const scheduled: number[] = [];
  const node = () => ({ connect() { return this; }, disconnect() {}, start(at: number) { scheduled.push(at); },
    stop() {}, frequency: { value: 0 }, onended: null as (() => void) | null,
    gain: { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} } });
  const context = { state: 'running', currentTime: 100, destination: {},
    createBiquadFilter: node, createGain: node, createOscillator: node } as unknown as AudioContext;
  assert.equal(playTowerBell(context, 'small', 0, 3, 2200), true);
  const fundamentals = scheduled.filter((_time, index) => index % 6 === 1);
  assert.equal(fundamentals.length, 1);
  assert.ok(Math.abs(fundamentals[0]! - (100.045 + 1.84)) < 1e-9);
  scheduled.length = 0;
  assert.equal(playTowerBell(context, 'tick', 0, 1, 81), false);
  assert.deepEqual(scheduled, []);
});

test('authored midnight show scores start once per client and respect visibility', () => {
  const drawn: number[] = [];
  const app = { drawLineArrays(points: Float32Array) { drawn.push(points.length); } };
  const show = createCeremonyFireworks(app as never, () => 15);
  const at = beijing(2027, 1, 1, 0, 0, 1);
  const cue = { type: 'fireworks-main', at } as const;
  assert.equal(show.accept(cue, at + 100, at - 100), true);
  assert.equal(show.activeTracks(), 1);
  assert.equal(show.accept(cue, at + 100, at - 100), false);
  show.draw(at + 500, false);
  assert.deepEqual(drawn, []);
  show.draw(at + 500, true);
  assert.ok(drawn.length > 0);
  assert.ok(drawn.every(count => count > 0 && count % 6 === 0));
  show.draw(at + 2_000, true); // reuse the shared vectors after rocket -> burst transition
  assert.ok(drawn.length > 1);
  show.draw(at + 36_100, false); // the new gold-rain afterglow owns a bounded tail beyond the 3.6 score
  assert.equal(show.activeTracks(), 0);
  show.destroy();
});

test('the complete show reuses bounded line storage across rockets, echoes and the finale', () => {
  let used=0,framesWithBurst=0,frameMax=0;
  const app={drawLineArrays(points:Float32Array){
    assert(points.length>0&&points.length%6===0);
    assert(points.every(Number.isFinite));
    used+=points.length/3;if(points.length>36)framesWithBurst++;
  }};
  const show=createCeremonyFireworks(app as never,()=>15);
  const midnight=beijing(2027,1,1),offsets=show.cueOffsets;
  for(let ms=0;ms<=42000;ms+=40){
    for(const type of ['fireworks-main','fireworks-far','fireworks-finale'] as const){
      const at=offsets[type]*1000;
      if(ms>=at&&ms-40<at)assert(show.accept({type,at:midnight+at},midnight+ms,midnight+ms-40));
    }
    used=0;show.draw(midnight+ms,true);frameMax=Math.max(frameMax,used);
  }
  assert(framesWithBurst>100&&frameMax>100);
  assert.equal(show.activeTracks(),0);show.destroy();
});

test('four spatial finale layers coexist around the plaza under the shared 26k point cap', () => {
  const ground = (east: number, north: number) => 12 + ((Math.round(east + north) % 5) + 5) % 5;
  const first = makeFinaleLayerBursts(ground), second = makeFinaleLayerBursts(ground);
  assert.deepEqual(first, second, 'identical seed/time input must produce byte-stable event data');
  assert.deepEqual(new Set(first.bursts.map(burst => burst.layer)),
    new Set(['fountain', 'roof-fan', 'sky-flower', 'mountain-willow']));
  assert.equal(first.bursts.filter(burst => burst.layer === 'sky-flower' && burst.sparks === 48).length, 40,
    'each even opposing broad-shell cue creates paired delayed micro-shells for second-stage fragmentation');
  assert.equal(first.bursts.filter(burst => burst.layer === 'sky-flower' && burst.sparks === 120).length, 160,
    'each high-shell beat must fire a four-spoke volley and sustain a rotating 360° canopy');
  const heroShells = first.bursts.filter(burst => burst.layer === 'sky-flower' && burst.sparks === 120);
  assert(heroShells.every(burst => Math.hypot(burst.x - 224, burst.z + 188) >= 57),
    'large flowers must clear the plaza clocktower wings instead of hiding behind its silhouette');
  assert(heroShells.filter(burst => ['#ff354b', '#ffb52e', '#ff6a32', '#ffd15b', '#e89135'].includes(burst.outer)).length >
    heroShells.length / 2, 'warm vermilion and gold must dominate the hero-shell canopy');
  const launchById = new Map(first.launchPoints.map(point => [point.id, point]));
  assert(first.bursts.every(burst => launchById.get(burst.launchId)!.y < burst.y),
    'each layer must visibly rise from its world-space launch point before bursting');
  const eyeLevelFlowerAngles = first.bursts.filter(burst => burst.layer === 'sky-flower' && burst.sparks === 120)
    .map(burst => Math.atan2(burst.y - 13.7, Math.hypot(burst.x - 224, burst.z + 188)) * 180 / Math.PI);
  assert(eyeLevelFlowerAngles.every(angle => angle >= 20 && angle <= 30),
    `high-shell centers must remain in natural eye-level FOV; got ${eyeLevelFlowerAngles.join(',')}`);
  const authored = makeCeremonyScores(ground);
  const scores = {
    ...authored.scores,
    'fireworks-main': {
      ...authored.scores['fireworks-main'], duration: 35,
      launchPoints: [...authored.scores['fireworks-main'].launchPoints, ...first.launchPoints],
      bursts: [...authored.scores['fireworks-main'].bursts, ...first.bursts],
    },
  } as Parameters<typeof estimateFinalePeak>[0];
  const peak = estimateFinalePeak(scores);
  assert(peak.points <= showPointLimit, `measured peak ${peak.points} > ${showPointLimit}`);
  assert(peak.blooms >= 20, 'the climax should visibly overlap the four layers');
  const activeAtClimax = first.bursts.filter(burst => {
    const start = burst.time + ceremonyCueOffsets['fireworks-main'];
    return start <= 16 && start + burst.lifetime > 16;
  });
  assert.deepEqual(new Set(activeAtClimax.map(burst => burst.layer)),
    new Set(['fountain', 'roof-fan', 'sky-flower', 'mountain-willow']));
  assert(first.launchPoints.every(point => [point.x, point.y, point.z].every(Number.isFinite)));
});

test('spatial crackle bus waits for a running gesture context and bounds panned burst voices', () => {
  const pans: number[] = [], started: number[] = [];
  let stopped = 0;
  const gains: { value: number }[] = [];
  const param = () => ({ value: 0, setValueAtTime(value: number) { this.value = value; },
    setTargetAtTime(value: number) { this.value = value; }, cancelScheduledValues() {}, exponentialRampToValueAtTime(value: number) { this.value = value; } });
  const node = () => ({ connect() { return this; }, disconnect() {}, gain: param(), pan: param(), Q: param(), frequency: param(),
    threshold: param(), knee: param(), ratio: param(), attack: param(), release: param(),
    start(at: number) { started.push(at); }, stop(at?: number) { if (at === undefined) stopped++; }, onended: null as (() => void) | null, buffer: null as AudioBuffer | null, loop: false });
  const context = { state: 'suspended', currentTime: 100, sampleRate: 8_000, destination: {},
    createDynamicsCompressor: node, createGain() { const g = node(); gains.push(g.gain); return g; }, createBiquadFilter: node,
    createStereoPanner() { const p = node(); const set = p.pan.setValueAtTime.bind(p.pan); p.pan.setValueAtTime = (v: number) => { pans.push(v); set(v); }; return p; },
    createBuffer(_channels: number, length: number) { const data = new Float32Array(length); return { getChannelData: () => data } as unknown as AudioBuffer; },
    createBufferSource: node } as unknown as AudioContext;
  const bus = createFinaleAudio(() => context);
  const events = Array.from({ length: 10 }, (_, i) => ({ at: .01, distance: 20, pan: i / 9 * 2 - 1,
    seed: i, layer: 'fountain' as const }));
  bus.play(events);
  assert.equal(started.length, 0, 'autoplay must remain gesture-gated');
  (context as unknown as { state: string }).state = 'running';
  bus.play(events);
  assert.equal(started.length, 6, 'burst scheduler caps starts per 100 ms');
  assert.equal(bus.activeVoices, 6);
  assert.deepEqual(pans, events.slice(0, 6).map(event => event.pan));
  bus.setSettings({ muted: false, volume: 25 });
  assert(Math.abs(gains[0]!.value - .07) < 1e-8);
  bus.setSettings({ muted: true, volume: 25 });
  assert.equal(gains[0]!.value, 0, 'mute cuts currently playing tails immediately');
  assert.equal(stopped, 6);
  bus.play(events);
  assert.equal(started.length, 6);
  bus.setSettings({ muted: false, volume: 25 });
  bus.play(events.slice(0, 1));
  assert.equal(started.length, 6, 'unmute cannot reset the burst rate cap');
  (context as unknown as { currentTime: number }).currentTime = 100.12;
  bus.play(events.slice(0, 1));
  assert.equal(started.length, 7);
  bus.setAudible(false);
  assert.equal(gains[0]!.value, 0);
  assert.equal(stopped, 7, 'hidden/out-of-domain cancels already scheduled crackles');
  bus.play(events);
  assert.equal(started.length, 7);
  bus.setAudible(true);
  assert.equal(started.length, 7, 'return does not replay old bursts');
  bus.destroy(); assert.equal(bus.activeVoices, 0);
});
test('restores the original four two-sided couplet pairs and tower board transforms', () => {
  const specs = originalCeremonyLabelSpecs();
  assert.equal(specs.length, 9);
  assert.equal(specs.filter(s => s.source !== 'board').length, 8);
  assert.equal(specs.filter(s => s.source === 'east').length, 4);
  assert.equal(specs.filter(s => s.source === 'west').length, 4);
  const board = specs.find(s => s.source === 'board')!;
  assert.equal(board.plot.id, 'clocktower');
  assert.deepEqual(board.offset, [0, 7.42, 6.858]);
  assert.deepEqual([board.width, board.height], [4.10, 1.33]);
  const offsets = (id: string) => specs.filter(s => s.plot.id === id).map(s => s.offset);
  assert.deepEqual(offsets('clocktower'), [[-3.25, 4.94, 6.672], [3.25, 4.94, 6.672], [0, 7.42, 6.858]]);
  assert.deepEqual(offsets('post-office'), [[-1.52, 1.76, 7.582], [1.52, 1.76, 7.582]]);
  assert.deepEqual(offsets('tavern'), [[-22 / 17.7 * 1.3, 2.295, 5.2], [22 / 17.7 * 1.3, 2.295, 5.2]]);
  assert.deepEqual(specs.filter(s => s.plot.id === 'lantern-workshop').map(s => s.offset), [
    [-7.56, 2.55, -2.12], [-7.56, 2.55, 2.12],
  ]);
});

test('two independent clients share the Beijing epoch, dedupe reconnects and skip hidden cues', () => {
  const left: string[] = [], right: string[] = [];
  const a = createCeremonyTimeline(c => left.push(`${c.type}:${c.at}`));
  const b = createCeremonyTimeline(c => right.push(`${c.type}:${c.at}`));
  const t0 = beijing(2026, 12, 31, 23, 59, 49);
  for (const t of [t0, t0 + 1000, t0 + 2000, t0 + 11_000, t0 + 16_000, t0 + 31_000]) {
    a.advance(t, true); b.advance(t, true);
  }
  assert.deepEqual(left, right);
  assert.equal(left.filter(x => x.startsWith('countdown-tick:')).length, 10);
  assert.equal(left.filter(x => x.startsWith('new-year:')).length, 1);
  assert.equal(left.filter(x => x.startsWith('fireworks-main:')).length, 1);
  a.advance(t0 + 32_000, false); // background/other domain consumes the timeline without effects
  a.advance(t0 + 33_000, true);  // resume cannot replay missed cues
  assert.equal(left.filter(x => x.startsWith('fireworks-main:')).length, 1);
  const lateJoin: string[] = [];
  const late = createCeremonyTimeline(c => lateJoin.push(c.type));
  late.advance(t0 + 42_000, true);
  assert.deepEqual(lateJoin, []);
  assert.equal(late.state()?.phase, 'afterglow');
});

test('authority loss and recovery establish a fresh baseline without replaying the gap', () => {
  const cues: string[] = [];
  const client = createCeremonyTimeline(c => cues.push(c.type));
  const t = beijing(2026, 12, 31, 23, 59, 49);
  client.advance(t, true);
  client.advance(t + 1000, false);
  // Presence reconnects after the last 8 countdown ticks and midnight itself.
  client.advance(t + 11_000, true, true);
  client.advance(t + 12_000, true);
  assert.deepEqual(cues, ['bloom-band', 'fireworks-main']);
  assert.equal(client.state()?.phase, 'climax');
});

test('the authoritative ceremony state uses UTC+8 regardless of host timezone', () => {
  const timeline = createCeremonyTimeline();
  const scheduled: [number, number, number, number, number, number, string][] = [
    [2026, 12, 31, 19, 59, 50, 'standby'],
    [2026, 12, 31, 20, 0, 0, 'mailbox'],
    [2026, 12, 31, 21, 30, 0, 'evening'],
    [2026, 12, 31, 23, 0, 0, 'converge'],
    [2026, 12, 31, 23, 50, 0, 'approach'],
    [2026, 12, 31, 23, 59, 50, 'countdown'],
    [2026, 12, 31, 23, 59, 59, 'countdown'],
    [2027, 1, 1, 0, 0, 0, 'climax'],
    [2027, 1, 1, 0, 0, 30, 'afterglow'],
    [2027, 1, 1, 0, 59, 59, 'afterglow'],
    [2027, 1, 1, 1, 0, 0, 'ordinary'],
  ];
  // Explicitly test the task's Dec 30 23:59:59 opening-board edge too.
  const dec30Close = beijing(2026, 12, 30, 23, 59, 59);
  assert.equal(daysUntilTownOpening(dec30Close), 1);
  assert.equal(timeline.advance(dec30Close, false).phase, 'ordinary');
  assert.equal(timeline.advance(beijing(2026, 12, 31), false).phase, 'standby');
  for (const [year, month, day, hour, minute, second, phase] of scheduled) {
    assert.equal(timeline.advance(beijing(year, month, day, hour, minute, second), false).phase, phase,
      `${year}-${month}-${day} ${hour}:${minute}:${second} Beijing`);
  }
});

test('fixed quad indices upload once while the live draw range follows the fireworks score', () => {
  const canvas = { width:64,height:64,style:{}, addEventListener(){}, removeEventListener(){},
    getBoundingClientRect(){return {width:64,height:64,left:0,top:0};} } as unknown as HTMLCanvasElement;
  const device = new NullGraphicsDevice(canvas);
  Object.defineProperty(device,'isWebGL2',{value:true});
  const app = new Application(canvas,{graphicsDevice:device});
  const root = new Entity('ceremony-index-test'); app.root.addChild(root);
  const fireworks = createCeremonyFireworks(app,()=>15,()=>undefined,root);
  try {
    const entity = root.findByName('luna-ceremony-fireworks') as Entity;
    const mesh = entity.render!.meshInstances[0]!.mesh;
    assert(mesh);
    const index = mesh.indexBuffer[0];
    assert(index);
    const raw = index.lock();
    const pinned = ArrayBuffer.isView(raw)
      ? new Uint32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4) : new Uint32Array(raw);
    let drawUploads=0;
    const write = index.writeData.bind(index);
    index.writeData = (data, count) => { drawUploads++; write(data,count); };
    const start = beijing(2027,1,1);
    const cue = {type:'fireworks-main',at:start} as const;
    fireworks.accept(cue,start,start-16);
    const counts:number[]=[];
    for(const elapsed of [500,3500,10500,15150,15850,22500,35750]){
      fireworks.draw(start+elapsed,true);
      const prim:{indexed?:boolean;count:number}=mesh.primitive[0]!;
      assert.equal(mesh.indexBuffer[0],index);
      assert.equal(prim.indexed,true);
      assert.equal(prim.count%6,0);
      assert(prim.count<=showPointLimit*6);
      counts.push(prim.count);
    }
    assert(counts.some(n=>n>384));
    assert(new Set(counts).size>=3);
    assert.equal(counts.at(-1),0);
    assert.equal(entity.enabled,false);
    assert.deepEqual(Array.from(pinned.slice(0,12)),[0,1,2,0,2,3,4,5,6,4,6,7]);
    assert.equal(drawUploads,0,'draw may only change the range of the fixed index buffer');
  } finally { fireworks.destroy(); app.destroy(); }
});
