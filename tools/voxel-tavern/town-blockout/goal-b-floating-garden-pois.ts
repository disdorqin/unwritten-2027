import {
  BufferGeometry, CylinderGeometry, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial, TorusGeometry,
  type Material,
} from 'three';
import { getGoalBExpeditionManifest } from './goal-b-expedition-manifest';

export type GoalBFloatingGardenPoint = Readonly<{ east: number; north: number }>;
export type GoalBFloatingGardenPoiOptions = Readonly<{
  /** Canonical Goal-A terrain sampler in this room's local E/N coordinates. */
  supportAt: (east: number, north: number) => number | undefined;
  /** Canonical terrain/host collision query; visual meshes never provide support. */
  blocked: (east: number, north: number, feet: number, radius: number, bodyHeight: number) => boolean;
  /** Independent top/stair support exported by buildFloatingGardenIsles. */
  islandSupportAt: (east: number, north: number, feet: number) => number | undefined;
  islandBlocked: (east: number, north: number, feet: number, radius: number, bodyHeight: number) => boolean;
}>;

const BODY_HEIGHT = 1.8;
const BODY_RADIUS = .28;
export const GARDEN_GLIDE_LANDING_RADIUS = 3.5;
export const GARDEN_GLIDE_APPROACH_DISTANCE = 11;
const manifest = getGoalBExpeditionManifest('alien-garden-isles')!;
const anchor = (id: string): GoalBFloatingGardenPoint => {
  const poi = manifest.pois.find(item => item.id === id);
  if (!poi) throw new Error(`Frozen floating-garden POI ${id} is missing.`);
  return Object.freeze({ east: poi.anchor.east, north: poi.anchor.north });
};

/** Frozen room-local POIs. Entry/return derive from the manifest, not guessed terrain Y. */
export const goalBFloatingGardenPoiAnchors = Object.freeze({
  entry: Object.freeze({ east: manifest.entry.east, north: manifest.entry.north }),
  return: Object.freeze({ east: manifest.return.east, north: manifest.return.north }),
  floatingIsle: anchor('floating-isles'),
  glideRing: anchor('glide-ring'),
});

function requireGround(options: GoalBFloatingGardenPoiOptions, point: GoalBFloatingGardenPoint, label: string) {
  const height = options.supportAt(point.east, point.north);
  if (height === undefined || !Number.isFinite(height)) {
    throw new Error(`Canonical terrain support missing at ${label} (${point.east}, ${point.north}); POI build fails closed.`);
  }
  if (options.blocked(point.east, point.north, height, BODY_RADIUS, BODY_HEIGHT)) {
    throw new Error(`Canonical terrain/host reports ${label} anchor blocked; POI build fails closed.`);
  }
  return height;
}

function requireClearDisk(options: GoalBFloatingGardenPoiOptions, point: GoalBFloatingGardenPoint,
  feet: number, radius: number, label: string) {
  const samples = Math.max(8, Math.ceil(radius * 4));
  for (let i = 0; i < samples; i++) {
    const angle = i * Math.PI * 2 / samples;
    const east = point.east + Math.cos(angle) * radius;
    const north = point.north + Math.sin(angle) * radius;
    const height = options.supportAt(east, north);
    if (height === undefined || !Number.isFinite(height) || Math.abs(height - feet) > .35 ||
        options.blocked(east, north, height, BODY_RADIUS, BODY_HEIGHT)) {
      throw new Error(`${label} clearance is not walkable at (${east.toFixed(2)}, ${north.toFixed(2)}); POI build fails closed.`);
    }
  }
}

/**
 * Build the playable POI dressing for the already-frozen 512 m isle room.
 * It creates no terrain, collision support, transfer authority, or heightfield.
 * Ground walkability comes from injected canonical support/blocked callbacks;
 * the floating-isle anchor is accepted only through the separate island module.
 */
export function buildGoalBFloatingGardenPois(options: GoalBFloatingGardenPoiOptions) {
  if (!options || typeof options.supportAt !== 'function' || typeof options.blocked !== 'function' ||
      typeof options.islandSupportAt !== 'function' || typeof options.islandBlocked !== 'function') {
    throw new TypeError('Canonical terrain support/blocked and independent floating-isle support/blocked are required.');
  }
  const points = goalBFloatingGardenPoiAnchors;
  const entryY = requireGround(options, points.entry, 'entry');
  const returnY = requireGround(options, points.return, 'return');
  const glideY = requireGround(options, points.glideRing, 'glide-ring landing');
  const islandY = options.islandSupportAt(points.floatingIsle.east, points.floatingIsle.north, 72);
  if (islandY === undefined || !Number.isFinite(islandY) || Math.abs(islandY - 72) > .55 ||
      options.islandBlocked(points.floatingIsle.east, points.floatingIsle.north, islandY, BODY_RADIUS, BODY_HEIGHT)) {
    throw new Error('Frozen floating-isle POI lacks clear independent island-top support; POI build fails closed.');
  }

  // Validate usable landing/door aprons before creating any visuals. Ring is
  // scenery only; the real support under it remains the canonical sampled ground.
  requireClearDisk(options, points.entry, entryY, 1.2, 'Entry apron');
  requireClearDisk(options, points.return, returnY, 2.1, 'Return-gate approach');
  requireClearDisk(options, points.glideRing, glideY, GARDEN_GLIDE_LANDING_RADIUS, 'Glide-ring safe landing');

  const group = new Group();
  group.name = 'goal-b-floating-garden-pois-r1';
  const geometry = new Set<BufferGeometry>();
  const materials = new Set<Material>();
  const makeMaterial = (color: string, emissive = '#000000') => {
    const material = new MeshStandardMaterial({ color, emissive, roughness: .78, metalness: .12 });
    materials.add(material); return material;
  };
  const stone = makeMaterial('#b6b5a3');
  const brass = makeMaterial('#c8ae72', '#241b09');
  const crystal = makeMaterial('#70c7bd', '#123c3a');
  const geometryOf = <T extends BufferGeometry>(value: T): T => { geometry.add(value); return value; };
  const addCylinder = (name: string, point: GoalBFloatingGardenPoint, y: number, radius: number, height: number, material: Material) => {
    const mesh = new Mesh(geometryOf(new CylinderGeometry(radius, radius * 1.08, height, 8)), material);
    mesh.name = name; mesh.position.set(point.east, y + height / 2, -point.north); group.add(mesh); return mesh;
  };

  // Entry marker sits beside the open approach; it does not claim a new portal.
  addCylinder('entry-wayfinder-stone', { east: points.entry.east - 1.2, north: points.entry.north }, entryY, .34, 1.2, stone);
  addCylinder('entry-wayfinder-crystal', { east: points.entry.east - 1.2, north: points.entry.north }, entryY + 1.15, .2, .5, crystal);

  // A visibly framed but physically open return door. Two side posts leave a
  // 2.4 m channel; no transfer callback is exposed by this scenery module.
  const returnPosts = [
    { east: points.return.east - 1.55, north: points.return.north },
    { east: points.return.east + 1.55, north: points.return.north },
  ];
  for (const [index, post] of returnPosts.entries()) addCylinder(`return-gate-post-${index}`, post, returnY, .22, 2.35, brass);
  const lintel = new Mesh(geometryOf(new CylinderGeometry(.18, .18, 3.32, 8)), brass);
  lintel.name = 'return-gate-lintel'; lintel.position.set(points.return.east, returnY + 2.35, -points.return.north);
  lintel.rotation.z = Math.PI / 2; group.add(lintel);

  const ring = new Mesh(geometryOf(new TorusGeometry(3.1, .14, 8, 32)), crystal);
  ring.name = 'glide-ring-visual-only'; ring.position.set(points.glideRing.east, glideY + 2.2, -points.glideRing.north);
  ring.rotation.x = Math.PI / 2; group.add(ring);
  // A terrain-conforming painted landing annulus makes the existing 3.5m
  // target visible from the air. It is never a platform or a collider.
  const paint=makeMaterial('#c0e0d0','#205e54');
  const positions:number[]=[],indices:number[]=[];
  for(let i=0;i<=64;i++){
    const a=i*Math.PI/32;
    for(const r of [3.18,GARDEN_GLIDE_LANDING_RADIUS]){
      const e=points.glideRing.east+Math.cos(a)*r,n=points.glideRing.north+Math.sin(a)*r;
      const y=options.supportAt(e,n);
      if(y===undefined||!Number.isFinite(y))throw new Error('Landing paint requires real ground');
      positions.push(e,y+.045,-n);
    }
    if(i<64){const j=i*2;indices.push(j,j+1,j+2,j+1,j+3,j+2);}
  }
  const markingGeometry=geometryOf(new BufferGeometry());
  markingGeometry.setAttribute('position',new Float32BufferAttribute(positions,3));
  markingGeometry.setIndex(indices);markingGeometry.computeVertexNormals();
  const marking=new Mesh(markingGeometry,paint);marking.name='glide-ground-painted-annulus';
  marking.userData={visualOnly:true,landingRadius:GARDEN_GLIDE_LANDING_RADIUS,support:false,collision:false};
  group.add(marking);
  // Four flush inset alignment dashes inside the existing disk.
  for(const angle of [0,Math.PI/2,Math.PI,Math.PI*1.5]){
    const e=points.glideRing.east+Math.sin(angle)*1.6,n=points.glideRing.north+Math.cos(angle)*1.6;
    const y=options.supportAt(e,n)!;
    const dash=addCylinder('glide-ground-alignment-mark',{east:e,north:n},y+.025,.16,.035,brass);
    dash.userData={visualOnly:true,support:false,collision:false};
  }
  addCylinder('glide-safe-landing-beacon', { east: points.glideRing.east + 4.5, north: points.glideRing.north }, glideY, .24, 1.6, brass);

  let disposed = false;
  const locallyBlocked = (east: number, north: number, feet: number, radius = BODY_RADIUS, bodyHeight = BODY_HEIGHT) => {
    if (![east, north, feet, radius, bodyHeight].every(Number.isFinite) || radius < 0 || bodyHeight <= 0) return true;
    if (options.blocked(east, north, feet, radius, bodyHeight)) return true;
    // The gate opening remains clear; the narrow posts are tangible bounds.
    const insideGateFrame = Math.abs(north - points.return.north) <= .48 &&
      Math.abs(feet - returnY) < bodyHeight + 2.35;
    if (insideGateFrame && returnPosts.some(post => Math.hypot(east - post.east, north - post.north) <= .22 + radius)) return true;
    return false;
  };

  return {
    group,
    anchors: Object.freeze({ entry: { ...points.entry, height: entryY }, return: { ...points.return, height: returnY },
      floatingIsle: { ...points.floatingIsle, height: islandY }, glideRing: { ...points.glideRing, height: glideY } }),
    supportAt(east: number, north: number, feet: number) {
      if (disposed || ![east, north, feet].every(Number.isFinite)) return undefined;
      // No own support: callers must compose their canonical terrain sampler
      // with the existing floating-isle module's separate surfaceAt callback.
      return options.supportAt(east, north);
    },
    blocked: locallyBlocked,
    sourceReturnGate:()=>structuredClone({north:points.return.north,height:returnY,posts:returnPosts}),
    dispose() {
      if (disposed) return;
      disposed = true;
      geometry.forEach(value => value.dispose()); materials.forEach(value => value.dispose()); group.removeFromParent();
    },
  };
}
