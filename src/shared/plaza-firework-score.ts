import {fireworksShowMs,publicFireworksStand,type FireworksTheme} from '../presence/firework-sites.js';
const patterns = [
  ['peony', 'ring', 'willow', 'peony', 'ring', 'peony', 'willow', 'ring', 'peony', 'willow', 'ring', 'willow', 'peony', 'ring', 'peony'],
  ['ring', 'willow', 'peony', 'ring', 'willow', 'peony', 'ring', 'peony', 'willow', 'peony', 'willow', 'ring', 'willow', 'ring', 'peony'],
  ['willow', 'peony', 'ring', 'willow', 'ring', 'willow', 'peony', 'peony', 'ring', 'willow', 'peony', 'ring', 'peony', 'willow', 'ring'],
] as const;
const playerBeatTimes = [.85, 2.05, 3.15, 4.30, 5.55, 6.50, 7.85, 8.95, 10.2, 11.25, 12.5, 13.65, 14.8, 15.85, 16.95];
const themeColors = {
  'gold-red': [
    ['#ffb443', '#fff1c7'], ['#ff4f58', '#ffca62'], ['#ff7944', '#ffe4a1'],
  ],
  'ice-blue': [
    ['#7ad9ff', '#d5fbff'], ['#30bbf4', '#b5f8ff'], ['#88efe9', '#e1fdff'],
  ],
  'pink-glow': [
    ['#f599df', '#fff3f2'], ['#f780ae', '#ffd5e4'], ['#df8ffd', '#ffe8fb'],
  ],
} as const;

function makeFireworksRandom(seed: number) {
  let rng = seed >>> 0;
  return () => {
    rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0;
    return rng / 0x100000000;
  };
}

export function makePlayerFireworksTable(seed: number, theme: FireworksTheme) {
  const shapePattern = patterns[seed % patterns.length]!;
  const palette = themeColors[theme];
  const random = makeFireworksRandom(seed);
  const [x, y, z] = publicFireworksStand.launch;
  return {
    duration: fireworksShowMs / 1_000,
    launchPoints: [{ id: 'plaza-stand', x, y, z }],
    bursts: playerBeatTimes.map((time, index) => {
      const [outer, inner] = palette[Math.floor(random() * palette.length)]!;
      const offset = (index % 2 === 0 ? -1 : 1) * (3 + random() * 9);
      return {
        time: time + (index === 0 ? 0 : random() * .14 - .07), x: x + offset,
        y: 38 + random() * 17, z: z - 10 + random() * 9, radius: 10 + random() * 5,
        shape: shapePattern[index]!, outer, inner, launchId: 'plaza-stand',
      };
    }),
  };
}
