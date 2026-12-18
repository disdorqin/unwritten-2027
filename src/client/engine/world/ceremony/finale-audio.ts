export type SpatialFirecracker = {
  at: number;
  distance: number;
  pan: number;
  seed: number;
  layer: 'fountain' | 'roof-fan' | 'sky-flower' | 'mountain-willow';
};

const settingsKey = 'unwritten.fireworks-audio.v1';
const maxVoices = 12;
const maxStartsPerTenth = 6;

function audioSettings() {
  try {
    const value = JSON.parse(localStorage.getItem(settingsKey) ?? 'null');
    return { muted: value?.muted === true, volume: Number.isFinite(value?.volume)
      ? Math.max(0, Math.min(100, value.volume)) / 100 : 1 };
  } catch { return { muted: false, volume: 1 }; }
}

function random(seed: number) {
  let x = seed >>> 0;
  return () => ((x = (Math.imul(x, 1664525) + 1013904223) >>> 0) / 0x100000000);
}

/** Small, bounded 4.0 crackle accompaniment. It shares the existing gesture-gated
 * AudioContext and local mute/volume preference; one shaped noise voice per burst,
 * never one oscillator/source per spark. */
export function createFinaleAudio(getContext: () => AudioContext | undefined) {
  type Graph = { context: AudioContext; master: GainNode; compressor: DynamicsCompressorNode; noise: AudioBuffer };
  let graph: Graph | undefined;
  const active = new Set<AudioBufferSourceNode>();
  const starts = new Map<number, number>();
  let destroyed = false;

  function ensureGraph(context: AudioContext) {
    if (graph?.context === context) return graph;
    if (graph && graph.context !== context) { graph.master.disconnect(); graph.compressor.disconnect(); graph = undefined; }
    const compressor = context.createDynamicsCompressor();
    compressor.threshold.value = -18; compressor.knee.value = 18; compressor.ratio.value = 8;
    compressor.attack.value = .004; compressor.release.value = .18;
    const master = context.createGain(); master.gain.value = 1; master.connect(compressor).connect(context.destination);
    const noise = context.createBuffer(1, Math.max(1, Math.floor(context.sampleRate * .48)), context.sampleRate);
    const samples = noise.getChannelData(0), next = random(0x7134a91);
    for (let i = 0; i < samples.length; i++) samples[i] = next() * 2 - 1;
    graph = { context, master, compressor, noise };
    return graph;
  }

  function play(events: readonly SpatialFirecracker[]) {
    if (destroyed || !events.length) return;
    const context = getContext();
    if (!context || context.state !== 'running') return;
    const settings = audioSettings();
    if (settings.muted || settings.volume <= 0) return;
    const audio = ensureGraph(context), now = context.currentTime;
    audio.master.gain.setTargetAtTime(settings.volume * .28, now, .045);
    for (const [bucket, count] of starts) if (bucket < Math.floor(now * 10) - 1 || count === 0) starts.delete(bucket);
    for (const event of events) {
      const at = now + Math.max(0, event.at), bucket = Math.floor(at * 10);
      const count = starts.get(bucket) ?? 0;
      if (count >= maxStartsPerTenth || active.size >= maxVoices) continue;
      starts.set(bucket, count + 1);
      const source = context.createBufferSource(), filter = context.createBiquadFilter();
      const envelope = context.createGain(), pan = context.createStereoPanner();
      const rng = random(event.seed), duration = event.layer === 'fountain' ? .42 : .31;
      const startOffset = rng() * Math.max(.01, .48 - duration);
      source.buffer = audio.noise; source.loop = false;
      filter.type = 'bandpass'; filter.Q.value = event.layer === 'fountain' ? .72 : 1.05;
      const far = Math.max(0, Math.min(1, event.distance / 260));
      const top = event.layer === 'fountain' ? 5200 : event.layer === 'mountain-willow' ? 2500 : 3900;
      filter.frequency.setValueAtTime(top * (1 - .68 * far), at);
      pan.pan.setValueAtTime(Math.max(-1, Math.min(1, event.pan)), at);
      const intensity = (event.layer === 'fountain' ? .085 : event.layer === 'roof-fan' ? .07 : .055)
        / (1 + (event.distance / 210) ** 2);
      envelope.gain.setValueAtTime(.00001, at);
      const pops = event.layer === 'fountain' ? 6 : event.layer === 'roof-fan' ? 4 : 3;
      for (let i = 0; i < pops; i++) {
        const t = at + .018 + i * (duration - .04) / pops + rng() * .012;
        const strength = intensity * (.6 + rng() * .4) * (1 - far * .28);
        envelope.gain.setValueAtTime(.00001, t);
        envelope.gain.exponentialRampToValueAtTime(Math.max(.00002, strength), t + .004);
        envelope.gain.exponentialRampToValueAtTime(.00001, t + .024 + rng() * .018);
      }
      source.connect(filter).connect(envelope).connect(pan).connect(audio.master);
      active.add(source);
      source.onended = () => { active.delete(source); source.disconnect(); filter.disconnect(); envelope.disconnect(); pan.disconnect(); };
      source.start(at, startOffset, duration);
      source.stop(at + duration);
    }
  }

  function destroy() {
    if (destroyed) return;
    destroyed = true;
    for (const source of active) { try { source.stop(); } catch { /* already ended */ } }
    active.clear(); starts.clear();
    graph?.master.disconnect(); graph?.compressor.disconnect(); graph = undefined;
  }

  return { play, destroy, get activeVoices() { return active.size; } };
}
