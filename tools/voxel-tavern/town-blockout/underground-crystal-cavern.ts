import {
  BoxGeometry, Color, DataTexture, Group, InstancedMesh, Matrix4, MeshStandardMaterial,
  NearestFilter, Object3D, PointLight, SRGBColorSpace,
} from 'three';
import {isGoalACrystalGeology,mountGoalACrystalGeology} from './goal-a-crystal-geology.js';
import {goalAVaultReplaces,mountGoalACrystalVault} from './goal-a-crystal-vault.js';
import {goalACrystalFloorReplaces,mountGoalACrystalFloor} from './goal-a-crystal-floor.js';

/**
 * U-3/second underground chapter, full environmental geometry only.
 *
 * ENY local frame uses -north for Three's Z, with a survey-approved world pose
 * supplied by the U-15 host. This scene has NO teleport, loot, monster, mining,
 * collision registration, healing, or multiplayer authority.
 *
 * Reference: approved clay-factory art #05/#06/#07; underground layout draft
 * 180 × 120m, entry E0/N1/H-0.064 and exit E8.7/N98/H-2.960.
 * The old mine gate and YS city are NOT mounted by this module.
 */
export type CrystalCavernPoint = Readonly<{ east: number; north: number; height: number }>;
export type CrystalCavernFrame = CrystalCavernPoint & Readonly<{ yaw: number; domainId: string }>;
type Local = readonly [east: number, height: number, north: number];
type Family = 'rock' | 'shadow' | 'slate' | 'timber' | 'rust' | 'moss' | 'crystal' | 'water' | 'moonstone';
export type CrystalCavernBlock = Readonly<{
  name: string;
  family: Family;
  center: Local;
  size: Local;
  rotationZ: number;
  solid: boolean;
}>;
export const CRYSTAL_CAVERN_CANT_RAD = Math.PI / 9; // all growing crystals lean +20°
export const crystalCavernPlan = Object.freeze({
  width: 180,
  length: 120,
  minimumVaultHeight: 20,
  pathWidth: 6.4,
  entry: Object.freeze({ east: 0, north: 1, height: -.064 }),
  exit: Object.freeze({ east: 8.7, north: 98, height: -2.960 }),
  overlook: Object.freeze({ east: 10.3, north: 55, height: -1.676 }),
  quay: Object.freeze({ east: 24.5, north: 76, height: -2.302 }),
  mimicSight: Object.freeze({ east: 12.8, north: 55, height: -1.676 }),
  waterRange: Object.freeze({ minEast: 19, maxEast: 58, minNorth: 62, maxNorth: 96 }),
});

export function crystalCavernTrailEast(north: number): number {
  const bends: readonly (readonly [number, number])[] = [
    [1, 0], [23, 2.7], [40, 8.2], [55, 10.3], [73, 8.2], [98, 8.7],
  ];
  if (!Number.isFinite(north)) return NaN;
  if (north <= 1) return 0;
  for (let i = 1; i < bends.length; i++) {
    const [at, east] = bends[i]!;
    if (north <= at) {
      const [before, start] = bends[i - 1]!;
      return start + (east - start) * (north - before) / (at - before);
    }
  }
  return 8.7;
}
export function crystalCavernTrailHeight(north: number) {
  const t = Math.max(0, Math.min(1, (north - 1) / 97));
  return crystalCavernPlan.entry.height +
    (crystalCavernPlan.exit.height - crystalCavernPlan.entry.height) * t;
}
export function crystalCavernToWorld(frame: CrystalCavernFrame, point: Local): CrystalCavernPoint {
  const c = Math.cos(frame.yaw), s = Math.sin(frame.yaw);
  return {
    east: frame.east + c * point[0] - s * point[2],
    north: frame.north + s * point[0] + c * point[2],
    height: frame.height + point[1],
  };
}
function stable(i: number, salt: number) {
  const x = Math.sin(i * 12.9898 + salt * 78.233) * 43758.5453;
  return x - Math.floor(x);
}
const objects: CrystalCavernBlock[] = [];
function add(
  family: Family, name: string,
  east: number, height: number, north: number,
  width: number, tall: number, length: number,
  solid = false, rotationZ = 0,
) {
  objects.push(Object.freeze({
    family, name, center: [east, height, north] as const,
    size: [width, tall, length] as const, solid, rotationZ,
  }));
}
function makeCavern() {
  // R2 / R3 screenshot correction: the whole 180×120m chamber must have real
  // rocky ground, not floating crystal pillars in a void beside a narrow
  // walkway. Ground is lower than the accepted main path and the shallow river;
  // the 4m centreline remains obstacle-free for standing avatars.
  for (let row = 0; row < 41; row++) {
    const north = -9.0 + row * 2.9;
    const h = crystalCavernTrailHeight(north);
    for (let col = 0; col < 61; col++) {
      const east = -88.5 + col * 2.92;
      const rough = stable(row * 61 + col, 9);
      const inRiver = east >= 18 && east <= 60 && north >= 60 && north <= 98;
      const shallow = Math.abs(east - crystalCavernTrailEast(north)) < 5;
      const base = inRiver ? h - .66 : shallow ? h - .43 : h - .35 - rough * .17;
      add((row + col) % 13 === 0 ? 'moss' : (row + col) % 4 ? 'rock' : 'slate',
        'u3/floor/rock-tile-' + row + '-' + col,
        east, base, north, 2.91, .3, 2.89);
      if (!inRiver && !shallow && (row * 13 + col * 17) % 29 === 0)
        add('shadow', 'u3/floor/lichen-boulder-' + row + '-' + col,
          east + .35, base + .23, north - .4, .52, .36, .65);
    }
  }
  // R1: 120m main passage, gently descending ~2.9m between the real source
  // entry and exit foot. Floor subtiles stay below the walking plane.
  for (let i = 0; i < 97; i++) {
    const north = 1 + (i + .5);
    const east = crystalCavernTrailEast(north), h = crystalCavernTrailHeight(north);
    for (let lane = -3; lane <= 3; lane++) {
      const width = lane % 2 === 0 ? 1.03 : .98;
      add((i + lane) % 11 === 0 ? 'moss' : 'slate',
        'u3/trail/slab-' + i + '-' + lane,
        east + lane * 1.06, h - .11, north,
        width, .20, .98);
    }
    for (const side of [-1, 1]) {
      if (i % 3 === 0) {
        const e = east + side * 4.7;
        add('rock', 'u3/trail/shoulder-' + i + '-' + side,
          e, h - .23, north, 2.2, .42, 1.24);
        if (i % 6 === 0) add('moss', 'u3/trail/lichen-' + i + '-' + side,
          e + side * .20, h + .008, north, .92, .04, .7);
      }
    }
  }

  // R1: 180×120m vaulted shell (24–33m visible vertical envelope).
  // Interleaving big planar layers gives faceted cave-scale silhouette without
  // smooth round spheres or invisible flat-wall backdrops.
  for (let section = 0; section <= 24; section++) {
    const north = -9 + section * 5.18;
    const twist = Math.sin(section * .48) * 4.8;
    const left = -76 - twist, right = 79 + twist;
    const vault = 25 + 5 * (1 + Math.sin(section * .41)) / 2;
    for (const side of [-1, 1]) {
      const wallE = side < 0 ? left : right;
      const nudge = .75 * Math.cos(section * .71 + side);
      for (let tier = 0; tier < 7; tier++) {
        const tierY = 1.05 + tier * 3.08;
        const inner = side * (tier < 4 ? -tier * 2.18 : -(8.72 + (tier - 3) * 4.45));
        add((section + tier) % 6 === 0 ? 'shadow' : 'rock',
          'u3/vault/edge-' + section + '-' + side + '-' + tier,
          wallE + inner + nudge, tierY,
          north + (tier % 3 - 1) * .46,
          11.8 - tier * .44, 3.68, 5.40, tier < 3);
        // Glaze-free cracks, weathered inclusions on a genuinely rock face.
        if (tier % 2 === 0) for (let chip = 0; chip < 4; chip++)
          add(chip % 3 === 0 ? 'moss' : 'shadow',
            'u3/vault/fissure-' + section + '-' + side + '-' + tier + '-' + chip,
            wallE + inner - side * 2.1 + chip * .42,
            tierY + (chip % 2 - .5) * .73, north + 2.77,
            .34, .33 + chip * .09, .20);
      }
      const peakE = wallE - side * 27.8;
      add('shadow', 'u3/vault/roof-ledge-' + section + '-' + side,
        peakE, vault - .31, north, 27.8, 1.8, 5.48);
      for (let slab = 0; slab < 5; slab++)
        add(slab % 4 === 0 ? 'rock' : 'shadow',
          'u3/vault/roof-strata-' + section + '-' + side + '-' + slab,
          peakE - side * (slab * 5.7 + 3), vault + .62 - slab * .28,
          north, 6.3, 1.55, 5.49);
    }
    add('shadow', 'u3/vault/crown-' + section, 0, vault + .42, north,
      21.4, 1.75, 5.52);
    // The first visual review exposed two lateral strips of raw sky between
    // crown and roof strata. Fill them with broad, irregular rock slabs,
    // keeping the 20m+ cavern silhouette rather than introducing a flat roof.
    for (const side of [-1, 1]) for (let bridge = 0; bridge < 4; bridge++) {
      const fromMiddle = 12.3 + bridge * 9.0;
      add((section + bridge) % 5 === 0 ? 'rock' : 'shadow',
        'u3/vault/shoulder-canopy-' + section + '-' + side + '-' + bridge,
        side * fromMiddle, vault - .31 + bridge * .07,
        north + (bridge % 2 ? .08 : -.08),
        9.2, 1.8 + (bridge % 3) * .15, 5.49);
    }
  }

  // R2 completion / R5 art: continuous hanging shale teeth and stratified
  // cave-wall ribs. This is visible sculpted geology across the full vaulted
  // span, not a fake roof plane, invisible blocker or placeable inventory ore.
  // Every hanging tip stays above Y=20.7 while all traversal occupies Y≈0.
  for (let bay=0;bay<24;bay++) {
    const north=-6.3+bay*5.18;
    const canopy=25+5*(1+Math.sin((bay+.5)*.41))/2;
    for (const side of [-1,1]) {
      for (let ridge=0;ridge<3;ridge++) {
        const east=side*(18+ridge*17.5+(bay%3-1)*1.25);
        const vein='u3/vault/hanging-shale-'+bay+'-'+side+'-'+ridge;
        const lengths=[1.35,1.14,.93,.56] as const;
        const widths=[1.70,1.30,.83,.36] as const;
        let drop=0;
        for (let tier=0;tier<lengths.length;tier++) {
          const length=lengths[tier]!;
          add(tier===1?'slate':tier===3?'shadow':'rock',
            vein+'-tier-'+tier,
            east+side*tier*.13,canopy-.17-drop-length/2,north+tier*.09,
            widths[tier]!,length,widths[tier]!*.87);
          drop+=length;
        }
        // Extra flat split joints make the near roof look fractured instead of
        // hanging regular four-storey cuboids.
        for(let seam=0;seam<2;seam++) {
          add('shadow',vein+'-fracture-'+seam,
            east+side*(.34+seam*.18),canopy-.25-seam*.77,north-.13,
            .16,.085,1.36-seam*.18);
        }
      }
      // Side-wall bedding is a legible stone history, not literal writing.
      for(let band=0;band<4;band++){
        const east=side*(73-(band%2)*1.15);
        add(band===2?'moss':band%2?'slate':'shadow',
          'u3/vault/wall-strata-'+bay+'-'+side+'-'+band,
          east,4.8+band*3.85,north+(.6*(bay%3-1)),.35,.18,3.4);
      }
    }
  }

  // R1: underground shadow basin and a shallow crystal-fed river. Thin water
  // panes create readable reflections; they do NOT grant a swimming mechanic.
  const { waterRange: basin } = crystalCavernPlan;
  for (let row = 0; row < 17; row++) {
    const north = basin.minNorth + row * 2;
    const h = crystalCavernTrailHeight(north) - .24;
    for (let col = 0; col < 17; col++) {
      const east = basin.minEast + col * 2.28;
      add('water', 'u3/river/cell-' + row + '-' + col,
        east, h - .06 + stable(row * 17 + col, 3) * .012, north,
        2.26, .027, 2.04);
      if ((row + col) % 5 === 0)
        add('shadow', 'u3/river/bed-rock-' + row + '-' + col,
          east, h - .31, north, 1.72, .38, 1.86);
    }
  }
  // The water surface previously ended in a sharp rectangle. Model both
  // stone shorelines through the entire bend so the 34m dark river reads as
  // an enclosed flooded basin, not an isolated blue sheet.
  for(let row=0;row<17;row++) {
    const north=62+row*2.0;
    const h=crystalCavernTrailHeight(north);
    for(const side of [-1,1]) {
      const shoreE=side<0?16.45:59.20;
      for(let course=0;course<3;course++) {
        add(course===2?'moss':(row+course)%5===0?'slate':'rock',
          'u3/river/shore-course-'+row+'-'+side+'-'+course,
          shoreE+(side<0?-course*.48:course*.48),
          h-.34+course*.14,north+(course%2?.20:0),
          1.03,.25,1.87);
      }
      // Occasional large irregular capstones are intentionally visual only.
      if(row%3===0) for(let chip=0;chip<4;chip++) {
        add(chip%3===0?'moss':'shadow',
          'u3/river/shore-cap-'+row+'-'+side+'-'+chip,
          shoreE+(side<0?-1:1)*(chip*.22),
          h+.13+chip*.11,north+.34+chip*.17,
          .26,.14,.34);
      }
    }
  }

  // R1/2: differentiated 3–7-crystal growth clusters, every crystal leaning
  // by EXACTLY the same +20° (confirmed canonical chapter motif).
  for (let cluster = 0; cluster < 62; cluster++) {
    const n = -4 + (cluster % 31) * 3.58;
    const west = cluster % 2 === 0;
    const walkE = crystalCavernTrailEast(Math.max(1, n));
    const e = walkE + (west ? -1 : 1) * (10 + stable(cluster, 1) * 45);
    if (n > 60 && n < 98 && e >= basin.minEast - 3 && e <= basin.maxEast + 3) continue;
    const h = crystalCavernTrailHeight(n);
    const count = 3 + (cluster % 5);
    const base = 'u3/crystals/' + String(cluster).padStart(2, '0');
    for (let t = 0; t < count; t++) {
      const angle = (t * 2.39996) + cluster * .17;
      const radius = .4 + Math.sqrt(t + 1) * .42;
      const cx = e + Math.cos(angle) * radius;
      const cn = n + Math.sin(angle) * radius;
      // Three sightline regions (low forest, mid-hall, far wall) receive one
      // broad/taller leading shard; secondary members retain the original
      // silhouette to create readable crystal size hierarchy without adding
      // meshes or changing the established +20 degree growth motif.
      const landmark = (cluster === 6 || cluster === 37 || cluster === 13 || cluster === 44 || cluster === 21 || cluster === 52) && t === 0;
      const height = (.8 + stable(cluster * 11 + t, 5) * 5.3) * (landmark ? 1.22 : 1);
      add('shadow', base + '/socket-' + t, cx, h + .10, cn,
        .65, .22, .61);
      // The first visual review showed solid rectangular glowing sticks.
      // Rebuild each growth as three physically narrower tilted segments;
      // taper and offset are consistent with the single approved +20° cant.
      for (const [level, frac, span, scale] of [
        [0,.17,.34,1.00],[1,.51,.36,.72],[2,.84,.30,.42],
      ] as const) {
        const segmentHeight = height * span;
        add('crystal', base + '/spike-' + t + '-tier-' + level,
          // Three.js +Z rotation sends the segment's +Y towards -X.
          // Centre points MUST track that same tilted spine: otherwise the
          // three tier ends float apart despite identical 20° rotations.
          cx - Math.sin(CRYSTAL_CAVERN_CANT_RAD) * height * frac,
          h + Math.cos(CRYSTAL_CAVERN_CANT_RAD) * height * frac + .23, cn,
          (.4 + (t % 3) * .12) * scale * (landmark ? 2.05 : 1), segmentHeight,
          (.42 + (t % 2) * .17) * scale * (landmark ? 2.05 : 1),
          false, CRYSTAL_CAVERN_CANT_RAD);
      }
      add('moss', base + '/growth-moss-' + t,
        cx + .21, h + .07, cn - .20, .38, .09, .24);
      if (t % 3 === 0) {
        // Suspended miner-era molten droplets, frozen inside the mineral. No
        // exotic purple swatches or lore text on the ancient walls.
        add('rust', base + '/frozen-metal-' + t,
          cx + .22, h + height * .53, cn + .05,
          .12, .27, .13);
      }
    }
  }

  // R2: true artificial stacked dry-stone pier with dock side-ramp and three
  // mooring markers. The sculpture uses a DIFFERENT cut from the miner tracks
  // and town buildings; no writing on its ancient lintels.
  for (let stone = 0; stone < 22; stone++) {
    const e = 12.6 + stone * 1.0;
    const n = 76.0;
    const h = crystalCavernTrailHeight(n);
    for (let lane = -2; lane <= 2; lane++) {
      add(lane === -2 || lane === 2 ? 'rock' : 'slate',
        'u3/quay/dry-masonry-' + stone + '-' + lane,
        e, h - .14, n + lane * .87, .96, .25, .82);
      if ((stone + lane) % 4 === 0)
        add('moss', 'u3/quay/lichen-' + stone + '-' + lane,
          e, h - .008, n + lane * .87, .58, .035, .43);
    }
  }
  const quayY = crystalCavernTrailHeight(76);
  for (const pier of [15.5, 24.5, 32.5]) {
    for (let column = 0; column < 7; column++)
      add(column % 3 === 0 ? 'shadow' : 'rock',
        'u3/quay/mooring-' + pier + '-' + column,
        pier, quayY + .1 + column * .36, 73.24,
        .67, .44, .65);
    add('rust', 'u3/quay/metal-rim-' + pier,
      pier, quayY + 2.72, 73.24, .74, .13, .71);
  }
  // R2: an eye-height overlook and quiet rock terrace before the unique mimic
  // vista. No hardcoded spawn entity or fake reward.
  const outlookY = crystalCavernTrailHeight(55);
  for (let i = 0; i < 16; i++) {
    const e = 6.4 + (i % 4) * 2.07;
    const n = 52.5 + Math.floor(i / 4) * 1.73;
    add((i + 1) % 4 === 0 ? 'moss' : 'slate',
      'u3/overlook/terrace-' + i,
      e, outlookY - .13, n, 1.99, .22, 1.68);
  }
  for (let i = 0; i < 13; i++) {
    const north = 51.2 + i * .68;
    const y = outlookY + .83;
    add(i % 3 ? 'rock' : 'shadow', 'u3/overlook/hand-carved-guard-' + i,
      16.0, y, north, .47, 1.55, .57, true);
  }
  // R4: cold light anchors are born from crystal clusters; real light sources
  // are optional, host-budgeted, and remain attached to physical mineral props.
  for (const [i, e, n] of [[0,-21,21],[1,29,40],[2,-30,56],[3,31,74],[4,-23,90],[5,23,103]] as const) {
    const h = crystalCavernTrailHeight(n);
    add('shadow','u3/light/root-'+i,e,h+.15,n,2.1,.35,1.9);
    for(let point=0;point<7;point++){
      const theta=point*2.39996;
      const tall=2.7+point*.38;
      add('crystal','u3/light/attached-'+i+'-'+point,
        e+Math.cos(theta)*.77+tall*.17,h+tall/2+.32,
        n+Math.sin(theta)*.77,.39,tall,.46,false,CRYSTAL_CAVERN_CANT_RAD);
    }
  }
}
makeCavern();
function buildMonolithHallAndMoonstoneSpur() {
  // U-3 R2: the visual centrepiece is exactly three ~8 m crystalline columns
  // in a triangular arrangement. These are geological scenery, never new
  // ore-vein IDs, crystal-mimic spawns or mining rewards. Keep the route clear.
  const monoliths = [[-31,49],[26,46],[-2,67]] as const;
  for (const [index,[east,north]] of monoliths.entries()) {
    const base = crystalCavernTrailHeight(north);
    for (let tier=0;tier<20;tier++) {
      const rise=(tier+.5)*.40;
      const shrink=1-.023*tier;
      const lean=-Math.sin(CRYSTAL_CAVERN_CANT_RAD)*rise;
      add('crystal','u3/hall/monolith-'+index+'/spine-'+tier,
        east+lean,base+Math.cos(CRYSTAL_CAVERN_CANT_RAD)*rise+.24,north,
        1.12*shrink,.41,1.03*shrink,false,CRYSTAL_CAVERN_CANT_RAD);
      for (let rib=0;rib<4;rib++) {
        const angle=rib*Math.PI/2;
        add(tier%5===0?'slate':'crystal',
          'u3/hall/monolith-'+index+'/facet-'+tier+'-'+rib,
          east+lean+Math.cos(angle)*.57*shrink,
          base+Math.cos(CRYSTAL_CAVERN_CANT_RAD)*rise+.24,
          north+Math.sin(angle)*.51*shrink,
          .20*shrink,.40,.21*shrink,false,CRYSTAL_CAVERN_CANT_RAD);
      }
    }
    for(let root=0;root<8;root++) for(let level=0;level<5;level++) {
      const a=root*Math.PI/4;
      const r=1.18+level*.23;
      add(level===4?'moss':level%3===0?'slate':'rock',
        'u3/hall/monolith-'+index+'/root-'+root+'-'+level,
        east+Math.cos(a)*r,base-.27+level*.075,
        north+Math.sin(a)*r,.50,.24,.55);
    }
  }

  // U-3 R2 visual-only moonstone branch: a furnished silver-grey side niche
  // with a natural flat crystal face. This is NOT a reflective mirror shader,
  // a host-certified playable corridor or a mining/reward registration.
  for(let bay=0;bay<25;bay++){
    const east=-17-bay*1.4;
    const north=56+Math.sin(bay/5)*1.3;
    const base=crystalCavernTrailHeight(north);
    for(let lane=-2;lane<=2;lane++) {
      add((bay+lane)%4===0?'moonstone':'slate',
        'u3/moonstone-spur/floor-'+bay+'-'+lane,
        east,base-.15,north+lane*.75,1.40,.24,.73);
    }
    for(const side of [-1,1]) for(let tier=0;tier<3;tier++) {
      add((bay+tier)%5===0?'slate':'moonstone',
        'u3/moonstone-spur/bank-'+bay+'-'+side+'-'+tier,
        east,base+.68+tier*1.35,north+side*2.35,
        1.37,1.33,.51);
    }
    add('shadow','u3/moonstone-spur/cap-'+bay,
      east,base+5.28,north,1.40,.36,5.1);
  }
  // The wall can be photographed, but actual avatar reflections require a
  // separately reviewed host shader/scene capture. Do not call this one a
  // working mirror in release notes.
  const mirrorEast=-53.4, mirrorNorth=56;
  const mirrorBase=crystalCavernTrailHeight(mirrorNorth);
  for(let row=0;row<9;row++) for(let col=0;col<10;col++) {
    add((row+col)%7===0?'slate':'moonstone',
      'u3/moonstone-spur/natural-mirror-'+row+'-'+col,
      mirrorEast,mirrorBase+.42+row*.55,mirrorNorth+(col-4.5)*.54,
      .32,.54,.53);
  }
  for(let jamb=0;jamb<2;jamb++) for(let segment=0;segment<9;segment++) {
    add('rock','u3/moonstone-spur/mirror-jamb-'+jamb+'-'+segment,
      mirrorEast+.05,mirrorBase+.42+segment*.57,
      mirrorNorth+(jamb?3.0:-3.0),.58,.55,.62);
  }
  for(let segment=0;segment<10;segment++)
    add('shadow','u3/moonstone-spur/mirror-crown-'+segment,
      mirrorEast+.04,mirrorBase+5.56,
      mirrorNorth+(segment-4.5)*.59,.56,.23,.55);
}
buildMonolithHallAndMoonstoneSpur();
export const crystalCavernArchitecture = Object.freeze({
  pieces: Object.freeze(objects),
  numbers: Object.freeze({
    cuboids: objects.length,
    clusters: 62,
    riverCells: objects.filter(part => part.name.startsWith('u3/river/cell-')).length,
    quayBlocks: objects.filter(part => part.name.startsWith('u3/quay/')).length,
    trailBlocks: objects.filter(part => part.name.startsWith('u3/trail/')).length,
    structuralColliders: objects.filter(part => part.solid).length,
  }),
});

/** R30's actual -90 side-pocket connector reuses the authored cavern.
 * Shift only the purely geological cluster that occluded the original
 * moonstone alcove. Preserve its original relative taper, sockets and
 * count; the archived U3 geometry and its review fixture remain intact. */
export const crystalCavernR30Pieces:readonly CrystalCavernBlock[]=Object.freeze(crystalCavernArchitecture.pieces.map(p=>{
 if(!p.name.startsWith('u3/crystals/48/'))return p;
 const [e,y,n]=p.center;
 return Object.freeze({...p,center:[e,y+crystalCavernTrailHeight(n+6)-crystalCavernTrailHeight(n),n+6] as const});
}));
const colors: Readonly<Record<Family, number>> = {
  rock: 0x8a8378, shadow: 0x2c3648, slate: 0x5d4630, timber: 0xa98a56,
  rust: 0x8a4a34, moss: 0x44503c, crystal: 0x7fd4c8, water: 0x2c3648,
  moonstone: 0xa7b4b6,
};
const accent: Readonly<Record<Family, number>> = {
  ...colors, rock: 0x5d4630, shadow: 0x8a8378, slate: 0x8a8378,
  timber: 0x5d4630, rust: 0x5d4630, crystal: 0xe8ecf0, water: 0x7fd4c8,
  moonstone: 0xd1d9d7,
};
function texture(family: Family) {
  const bytes = new Uint8Array(16 * 16 * 4);
  const primary = colors[family], second = accent[family];
  for(let y=0;y<16;y++) for(let x=0;x<16;x++){
    const speck=(x*17+y*31+(x*y)%23)%37;
    const c=x===0||x===15||y===0||y===15||speck<4 ? second : primary;
    bytes.set([c>>16,(c>>8)&255,c&255,255],(y*16+x)*4);
  }
  const t=new DataTexture(bytes,16,16);
  t.minFilter=t.magFilter=NearestFilter;
  t.generateMipmaps=false;
  t.colorSpace=SRGBColorSpace;
  t.needsUpdate=true;
  return t;
}
/** Seamless-looking pixel strata: no painted border on every cuboid.
 * R30 retains the original palette/shape, but reduces high-contrast grids
 * on the giant cave panels and gives the cyan crystal a faceted grain. */
function r30CavernTexture(family:Family){
 const size=32,data=new Uint8Array(size*size*4),base=colors[family];
 const rgb=[base>>16,(base>>8)&255,base&255];
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){
  const hash=((x*17+y*29+x*y*7)%31)/30,coarse=((Math.floor(x/4)*13+Math.floor(y/3)*23)%19)/18;
  let k=.78+.19*coarse+.07*hash;
  if(family==='rock'||family==='shadow'||family==='slate'||family==='moss'){
   const seam=(y+Math.floor(x/7)*2+((Math.floor(x/3)*13)%3))%11;
   k=.66+.24*coarse+.075*hash+(seam===0?-.095:seam===1?.055:0);
   if(family==='moss')k+=.05;
  }else if(family==='crystal'){
   const vein=(x*5+Math.floor(y/12))%13;
   k=.82+.14*hash+(vein<=1?.16:vein===2?-.14:0);
  }else if(family==='moonstone'){
   // Soft mineral bedding, not high contrast repeated vertical stripes.
   const seam=(y+Math.floor(x/6)*2+Math.floor(x/13))%17;
   k=.88+.055*coarse+.035*hash+(seam===0?-.035:seam===1?.025:0);
  }else if(family==='water'){
   const ripple=(y+Math.floor(3*Math.sin(x*.25)))%11===0;
   k=.68+.12*hash+(ripple?.22:0);
  }else if(family==='timber')k=.76+.18*(.5+.5*Math.sin(x*1.9+y*.045))+.06*hash;
  else k=.74+.23*coarse+.06*hash;
  const off=(y*size+x)*4;
  data.set([...rgb.map(v=>Math.round(Math.min(255,Math.max(0,v*k)))),255],off);
 }
 const t=new DataTexture(data,size,size);t.minFilter=t.magFilter=NearestFilter;
 t.generateMipmaps=false;t.colorSpace=SRGBColorSpace;t.needsUpdate=true;return t;
}
type Options=Readonly<{
  parent: Group;
  frame?: CrystalCavernFrame;
  /** Host certifies this independent -140 layer volume and both transition feet. */
  acceptsCavern(frame: CrystalCavernFrame, plan: typeof crystalCavernPlan): boolean;
  supportsFoot(point: CrystalCavernPoint): boolean;
  acceptsCollider(box: Readonly<{ name: string; min: Local; max: Local }>): boolean;
  readLightBudget(): number;
  /** Current accepted listener in cavern-local ENY; no new light budget. */
  readLocalLightFocus?(): CrystalCavernPoint | undefined;
  /** R30 production host opts in after its geometry has been certified. */
  r30Art?:boolean;
}>;
export function mountUndergroundCrystalCavern(host: Options) {
  const frame=host.frame;
  if(!frame || !frame.domainId.trim() || ![frame.east,frame.north,frame.height,frame.yaw].every(Number.isFinite))
    return {kind:'unregistered'} as const;
  if(host.acceptsCavern(frame,crystalCavernPlan)!==true)
    return {kind:'unsupported-cavern'} as const;
  const getWorld=(p:Local)=>crystalCavernToWorld(frame,p);
  const waypoints=[
    crystalCavernPlan.entry,crystalCavernPlan.overlook,crystalCavernPlan.quay,crystalCavernPlan.exit,
  ];
  for(const w of waypoints){
    if(!host.supportsFoot(getWorld([w.east,w.height,w.north])))
      return {kind:'unsupported-foot'} as const;
  }
  const pieces=host.r30Art?crystalCavernR30Pieces:crystalCavernArchitecture.pieces;
  const solids=pieces.filter(p=>p.solid);
  const colliders=solids.map(p=>{
    const [x,y,n]=p.center,[w,h,d]=p.size;
    const corners=[
      getWorld([x-w/2,y-h/2,n-d/2]),getWorld([x-w/2,y-h/2,n+d/2]),
      getWorld([x+w/2,y+h/2,n-d/2]),getWorld([x+w/2,y+h/2,n+d/2]),
    ];
    const min:Local=[
      Math.min(...corners.map(q=>q.east)),Math.min(...corners.map(q=>q.height)),
      Math.min(...corners.map(q=>-q.north))];
    const max:Local=[
      Math.max(...corners.map(q=>q.east)),Math.max(...corners.map(q=>q.height)),
      Math.max(...corners.map(q=>-q.north))];
    return {name:p.name,min,max};
  });
  if(colliders.some(box=>host.acceptsCollider(box)!==true))
    return {kind:'unsupported-collider'} as const;
  const root=new Group();
  root.name='u3-certified-crystal-cavern-'+frame.domainId;
  root.position.set(frame.east,frame.height,-frame.north);
  root.rotation.y=frame.yaw;
  const blocks=new Map<Family,Matrix4[]>();
  const instanceTints=new Map<Family,number[]>();
  const temp=new Object3D();
  const vault=host.r30Art?mountGoalACrystalVault(root):undefined;
  const floor=host.r30Art?mountGoalACrystalFloor(root,crystalCavernTrailEast,crystalCavernTrailHeight):undefined;
  const geology=host.r30Art?mountGoalACrystalGeology(root,pieces.filter(p=>!goalAVaultReplaces(p)),crystalCavernTrailEast,crystalCavernTrailHeight):undefined;
  for(const b of pieces) {
    if(vault&&goalAVaultReplaces(b)||geology&&isGoalACrystalGeology(b)||floor&&goalACrystalFloorReplaces(b))continue;
    temp.position.set(b.center[0],b.center[1],-b.center[2]);
    temp.scale.set(...b.size);
    temp.rotation.set(0,0,b.rotationZ);
    temp.updateMatrix();
    // Preserve all authored geometry/clearance but eliminate the
    // inherited alternating brown squares on the mineral side gallery.
    const family=host.r30Art&&/^u3\/moonstone-spur\/(bank-|natural-mirror-)/.test(b.name)?'moonstone':b.family;
    const batch=blocks.get(family)??[];
    batch.push(temp.matrix.clone());
    blocks.set(family,batch);
    const tints=instanceTints.get(family)??[];
    const crystalCluster=family==='crystal'&&host.r30Art?Number(b.name.match(/^u3\/crystals\/(\d+)\//)?.[1]):-1;
    // The reference cavern alternates cold blue, cyan and amethyst growth.
    // Keep one material/one instanced draw; deterministic per-instance tint
    // gives complete clusters a coherent mineral hue without new lights.
    const tint=crystalCluster>=0?(crystalCluster%8===0?0x9b77d1:crystalCluster%8===4?0x679fd0:crystalCluster%8===2?0x83a9e6:crystalCluster%8===6?0x59ddc8:0xffffff):0xffffff;
    tints.push(tint);
    instanceTints.set(family,tints);
  }
  const geo=new BoxGeometry();
  const meshes:InstancedMesh[]=[];
  const maps:DataTexture[]=[];
  const mats:MeshStandardMaterial[]=[];
  for(const [family,matrices] of blocks) {
    const t=host.r30Art?r30CavernTexture(family):texture(family);
    const luminous=family==='crystal';
    const m=new MeshStandardMaterial({
      map:t,roughness:family==='water'?.30:.95,
      metalness:family==='rust'?.12:0,
      flatShading:true,
      ...(family==='water'?{transparent:true,opacity:.62,depthWrite:false}:{}),
      ...(luminous?(host.r30Art?{emissive:0x86cfcb,emissiveMap:t,emissiveIntensity:.62}:{emissive:0x7fd4c8,emissiveIntensity:.23}):{}),
    });
    const batch=new InstancedMesh(geo,m,matrices.length);
    batch.name='u3-crystal-cavern/'+family;
    const tints=instanceTints.get(family)??[];
    matrices.forEach((matrix,i)=>{
      batch.setMatrixAt(i,matrix);
      if(tints[i]!==undefined&&tints[i]!==0xffffff)batch.setColorAt(i,new Color(tints[i]!));
    });
    batch.instanceMatrix.needsUpdate=true;
    if(batch.instanceColor)batch.instanceColor.needsUpdate=true;
    batch.computeBoundingSphere();
    root.add(batch);
    meshes.push(batch);maps.push(t);mats.push(m);
  }
  const lights:PointLight[]=[];
  for(const [e,n] of [[-21,21],[29,40],[-30,56],[31,74],[-23,90],[23,103]]) {
    const lamp=new PointLight(0x7fd4c8,host.r30Art?12:1.4,host.r30Art?15:8,2);
    lamp.name='u3-attached-certified-cold-crystal';
    lamp.position.set(e,crystalCavernTrailHeight(n)+3.6,-n);
    lamp.visible=false;
    root.add(lamp);lights.push(lamp);
  }
  host.parent.add(root);
  let disposed=false;
  const isClearLocal=(foot:Local,radius=.27,height=1.8)=>{
    if(![...foot,radius,height].every(Number.isFinite)||radius<=0||height<=0)return false;
    return !solids.some(p=>{
      const [e,y,n]=p.center,[w,h,d]=p.size;
      if(y+h/2<=foot[1]+.025||y-h/2>=foot[1]+height)return false;
      const de=Math.max(0,Math.abs(foot[0]-e)-w/2), dn=Math.max(0,Math.abs(foot[2]-n)-d/2);
      return Math.hypot(de,dn)<radius;
    });
  };
  const sync=()=>{
    if(disposed)return false;
    const n=host.readLightBudget();
    const visible=Number.isFinite(n)?Math.max(0,Math.min(lights.length,Math.floor(n))):0;
    const focus=host.readLocalLightFocus?.();
    const ranked=focus&&[focus.east,focus.north,focus.height].every(Number.isFinite)
      ?lights.map((lamp,i)=>({lamp,i,d:Math.hypot(lamp.position.x-focus.east,lamp.position.y-focus.height,-lamp.position.z-focus.north)}))
        .sort((a,b)=>a.d-b.d||a.i-b.i).map(row=>row.lamp):lights;
    const selected=new Set(ranked.slice(0,visible));
    lights.forEach(lamp=>{lamp.visible=selected.has(lamp)});
    return true;
  };
  sync();
  return {
    kind:'ready',group:root,
    plan:crystalCavernPlan,architecture:crystalCavernArchitecture.numbers,
    meshes:[...meshes,...(geology?.meshes??[])],vault:vault?.meshes??[],floor:floor?.meshes??[],lights,colliders,toWorld:getWorld,isClearLocal,sync,
    dispose(){
      if(disposed)return;
      disposed=true;
      root.removeFromParent();
      meshes.forEach(m=>m.dispose());
      mats.forEach(m=>m.dispose());
      maps.forEach(m=>m.dispose());
      geo.dispose();
      geology?.dispose();vault?.dispose();floor?.dispose();
      root.clear();
    },
  } as const;
}
