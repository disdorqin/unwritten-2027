import {
  BoxGeometry, BufferGeometry, CylinderGeometry, DodecahedronGeometry, Float32BufferAttribute, Group, IcosahedronGeometry,
  InstancedMesh, LOD, Mesh, MeshLambertMaterial, Object3D, Vector3,
} from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { floatingGardenPreset } from '../presets/floating-garden';

export type GardenTerrainSupport = (east: number, north: number) => number | undefined;
export type GardenSupport = Readonly<{ height: number; kind: 'island-top' | 'stair' | 'landing' | 'launch-platform' }>;
export type FloatingGardenIslesOptions = Readonly<{
  /** Ground from Goal-A's sampler, never a private terrain approximation. */
  terrainSupport: GardenTerrainSupport;
}>;

/** Runtime-only loader boundary for the separately installed Three r183 asset
 * worker. Root r180 tests can inject a decoder without mixing private loader
 * implementation types; the decoded scene is attached through Object3D. */
export type FloatingGardenTreeLoader = Readonly<{
  loadAsync(url: string): Promise<{ scene: unknown }>;
}>;

type Island = Readonly<{
  east: number;
  north: number;
  top: number;
  underside: number;
  radius: number;
  segments: number;
  reachable: boolean;
}>;

const rockPalette = ['#aeb4a8', '#969b91', '#85877d', '#747a71', '#69776d'] as const;
const fullTurn = Math.PI * 2;
const islands: readonly Island[] = [
  { east: 250, north: 280, top: 72, underside: 39, radius: 15.5, segments: 12, reachable: true },
  { east: 318, north: 238, top: 91, underside: 64, radius: 10.5, segments: 10, reachable: false },
  { east: 178, north: 225, top: 84, underside: 59, radius: 8, segments: 9, reachable: false },
];

function seeded(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x1_0000_0000;
  };
}

function inTopDisk(island: Island, east: number, north: number, margin = 0) {
  const dx = east - island.east;
  const dz = -north + island.north;
  if (Math.hypot(dx, dz) > island.radius - margin) return false;
  const angle = Math.atan2(dz, dx);
  const sector = fullTurn / island.segments;
  const normalized = ((angle % sector) + sector) % sector - sector / 2;
  const polygonApothem = island.radius * Math.cos(sector / 2);
  return Math.hypot(dx, dz) * Math.cos(normalized) <= polygonApothem - margin;
}

function makeIslandGeometry(island: Island, seed: number) {
  const random = seeded(seed);
  const positions: number[] = [];
  const colors: number[] = [];
  function vertex(point: readonly [number, number, number], color: string) {
    positions.push(...point);
    const rgb = Number.parseInt(color.slice(1), 16);
    colors.push(((rgb >> 16) & 255) / 255, ((rgb >> 8) & 255) / 255, (rgb & 255) / 255);
  }
  function triangle(a: readonly [number, number, number], b: readonly [number, number, number],
    c: readonly [number, number, number], color: string) {
    vertex(a, color); vertex(b, color); vertex(c, color);
  }

  const rings = [
    { y: island.top, radius: island.radius, jitter: 0 },
    { y: island.top - 3, radius: island.radius * .94, jitter: .055 },
    { y: island.top - 10, radius: island.radius * .69, jitter: .14 },
    { y: island.underside + 2, radius: island.radius * .24, jitter: .20 },
  ];
  const ringPoints = rings.map((ring, layer) => Array.from({ length: island.segments }, (_, i) => {
    const angle = i * fullTurn / island.segments;
    const wobble = layer === 0 ? 1 : 1 + (random() - .5) * ring.jitter;
    return [island.east + Math.cos(angle) * ring.radius * wobble,
      ring.y + (layer === 0 ? 0 : (random() - .5) * 1.3),
      -island.north + Math.sin(angle) * ring.radius * wobble] as const;
  }));

  const center = [island.east, island.top, -island.north] as const;
  for (let i = 0; i < island.segments; i++) {
    const next = (i + 1) % island.segments;
    triangle(center, ringPoints[0]![next]!, ringPoints[0]![i]!, rockPalette[i % 2]!);
    for (let layer = 0; layer < rings.length - 1; layer++) {
      const color = rockPalette[(i + layer + 1) % rockPalette.length]!;
      const a = ringPoints[layer]![i]!;
      const b = ringPoints[layer]![next]!;
      const c = ringPoints[layer + 1]![next]!;
      const d = ringPoints[layer + 1]![i]!;
      triangle(a, c, b, color);
      triangle(a, d, c, color);
    }
  }
  const tip = [island.east + (random() - .5) * 2, island.underside, -island.north + (random() - .5) * 2] as const;
  const last = ringPoints.at(-1)!;
  for (let i = 0; i < island.segments; i++) triangle(last[i]!, tip, last[(i + 1) % island.segments]!, rockPalette[4]!);

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

const treeAssetSpecs = floatingGardenPreset.treePrototypes.map((prototype, index) => ({
  ...prototype,
  name: ['blue-crown', 'teal-umbrella', 'pale-gold-crystal', 'silver-bent'][index]!,
  angle: index * fullTurn / floatingGardenPreset.treePrototypes.length + .3,
  // Keep the four existing prototypes visually distinct without letting the
  // unusually broad umbrella asset swallow the shared island-top viewpoint.
  // The same scalar applies to every LOD so swaps never pop in size.
  scale: [0.6,  0.35, 0.9, 0.55][index]!,
}));

function disposeObjectTree(root: Object3D) {
  const geometries = new Set<BufferGeometry>();
  const materials = new Set<object>();
  root.traverse((object: Object3D) => {
    const mesh = object as Mesh;
    if (!mesh.isMesh && !(mesh as InstancedMesh).isInstancedMesh) return;
    if (mesh.geometry) geometries.add(mesh.geometry);
    const value = mesh.material;
    if (Array.isArray(value)) value.forEach(material => materials.add(material));
    else if (value) materials.add(value);
  });
  geometries.forEach(geometry => geometry.dispose());
  materials.forEach(material => (material as { dispose?: () => void }).dispose?.());
}

/** Attach licensed generated EZ-Tree models to the B-owned floating isle. */
export async function loadFloatingGardenTreeAssets(owner: Group, baseUrl = '/models/goal-world/alien-world/floating-garden/', loader: FloatingGardenTreeLoader = new GLTFLoader()): Promise<readonly LOD[]> {
  const lods: LOD[] = [];
  for (const spec of treeAssetSpecs) {
    const lod = new LOD(); lod.name = `ez-tree-${spec.seed}`;
    try {
      for (const [index, distance] of [0, 80, 200].entries()) {
        const model = await loader.loadAsync(`${baseUrl}tree-${spec.seed}-${spec.name}-lod${index}.glb`);
        const root = model.scene as Object3D;
        root.name = `ez-tree-${spec.seed}-lod${index}`;
        lod.addLevel(root, distance);
      }
    } catch (error) {
      // The current species is not parented until all LODs have loaded, so the
      // caller's owner disposal cannot see its already-loaded partial levels.
      disposeObjectTree(lod);
      lod.clear();
      throw error;
    }
    const radius = 7.4;
    lod.scale.setScalar(spec.scale);
    lod.position.set(250 + Math.cos(spec.angle) * radius, 72, -280 + Math.sin(spec.angle) * radius);
    owner.add(lod); lods.push(lod);
  }
  return lods;
}
/**
 * Build B-owned island rock forms and an actual stepped access route. Terrain-A
 * owns the ground beneath the route; this module asks its sampler for the base
 * rather than defining another heightfield. Only the first island is walkable.
 */
export function buildFloatingGardenIsles(options: FloatingGardenIslesOptions) {
  const group = new Group();
  group.name = 'goal-b-floating-garden-isles-r1';
  const materials = rockPalette.slice(0, 3).map(color => new MeshLambertMaterial({ color, flatShading: true }));
  for (const [index, island] of islands.entries()) {
    const mesh = new Mesh(makeIslandGeometry(island, floatingGardenPreset.seed + index),
      new MeshLambertMaterial({ vertexColors: true, flatShading: true }));
    mesh.name = island.reachable ? 'isle-walkable-main-rock' : `isle-distant-rock-${index}`;
    group.add(mesh);
  }

  const reachable = islands[0]!;
  const topPlatform = new Mesh(new CylinderGeometry(7.1, 7.7, .36, 10), materials[0]!);
  topPlatform.name = 'isle-crystal-root-plinth';
  topPlatform.position.set(reachable.east, reachable.top - .18, -reachable.north);
  group.add(topPlatform);

  // A tree-root crystal cluster reads as the island's ecological anchor.
  const crystal = new Mesh(new IcosahedronGeometry(1, 1),
    new MeshLambertMaterial({ color: floatingGardenPreset.palette.crystal, emissive: '#315e58', flatShading: true }));
  crystal.name = 'isle-root-crystal-cluster';
  // The frozen centre is a real viewpoint, not a solid crystal occupying
  // the player's capsule. Suspend its lower tip above 2.4 m headroom.
  crystal.position.set(reachable.east, reachable.top + 7.15, -reachable.north);
  crystal.scale.set(1.6, 4.7, 1.45);
  group.add(crystal);

  // Six low stone roots visibly pin the crystal plinth into the island's top
  // crust. They sit well inside the existing walkable top disk and deliberately
  // do not alter support/collision: those contracts stay with supportAt/blocked.
  const rootMaterial = new MeshLambertMaterial({ color: '#68786c', flatShading: true });
  const rootGeometry = new BoxGeometry(4.5, .24, .48);
  for (let index = 0; index < 6; index++) {
    const angle = index * fullTurn / 6 + Math.PI / 12;
    const root = new Mesh(rootGeometry, rootMaterial);
    root.name = `isle-crystal-root-tendril-${index}`;
    root.position.set(reachable.east + Math.cos(angle) * 3.55,
      reachable.top + .08, -reachable.north + Math.sin(angle) * 3.55);
    root.rotation.y = -angle;
    root.userData = { visualOnly: true, support: false, collision: false, owner: 'goal-b-floating-garden' };
    group.add(root);
  }
  // Two small understorey silhouettes break up the bare walkable rock surface.
  // They are decorative only and deliberately stay off the stair/landing/glide
  // centerlines; the original support and collision contracts remain untouched.
  const shrubSites = [
    [{ east: 240.8, north: 274.8 }, { east: 240.6, north: 289.4 }, { east: 257.4, north: 274.8 }],
    [{ east: 259.1, north: 282.4 }, { east: 254.1, north: 290.3 }, { east: 244.1, north: 273.2 }],
  ] as const;
  const shrubSpecs = [
    { name: 'moss-round', geometry: new DodecahedronGeometry(.68, 0), color: '#738d59' },
    { name: 'silver-bloom', geometry: new IcosahedronGeometry(.62, 1), color: '#9fae76' },
  ] as const;
  for (const [species, shrub] of shrubSpecs.entries()) {
    const mesh = new InstancedMesh(shrub.geometry,
      new MeshLambertMaterial({ color: shrub.color, flatShading: true }), shrubSites[species]!.length * 3);
    mesh.name = `isle-understorey-${shrub.name}`;
    const leaf = new Object3D();
    shrubSites[species]!.forEach((site, siteIndex) => {
      for (let leafIndex = 0; leafIndex < 3; leafIndex++) {
        const angle = leafIndex * fullTurn / 3 + siteIndex * .41 + species * .23;
        leaf.position.set(site.east + Math.cos(angle) * .28,
          reachable.top + .42 + (leafIndex === 1 ? .12 : 0), -site.north + Math.sin(angle) * .28);
        leaf.rotation.set((leafIndex - 1) * .14, angle, (siteIndex % 2 ? 1 : -1) * .12);
        leaf.scale.set(.72 + leafIndex * .06, .72 + (leafIndex === 1 ? .12 : 0), .72 + leafIndex * .04);
        leaf.updateMatrix();
        mesh.setMatrixAt(siteIndex * 3 + leafIndex, leaf.matrix);
      }
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.userData = { visualOnly: true, support: false, collision: false, owner: 'goal-b-floating-garden' };
    group.add(mesh);
  }
  // Tree GLBs are attached through loadFloatingGardenTreeAssets after the world group is built.

  const stairStart = { east: 211, north: 344 };
  const landingEnd = { east: 245, north: 282 };
  // Reach full island height before entering its rock silhouette. The last
  // 17% of the old line is now a level landing bridge, not rising through rock.
  const join=.83;
  const stairEnd={east:stairStart.east+(landingEnd.east-stairStart.east)*join,
    north:stairStart.north+(landingEnd.north-stairStart.north)*join};
  const treadWidth = 3.1;
  const startHeight = options.terrainSupport(stairStart.east, stairStart.north);
  if (startHeight === undefined || !Number.isFinite(startHeight)) {
    throw new Error('Floating-garden stair requires a supported Goal-A base sample at its foot.');
  }
  const supportedStartHeight = startHeight;
  const heightDelta = reachable.top - supportedStartHeight;
  const routeLength = Math.hypot(stairEnd.east - stairStart.east, stairEnd.north - stairStart.north);
  if (heightDelta <= 0) throw new Error('Floating-garden stair top must be above its sampled ground start.');
  const treadCount = Math.ceil(heightDelta / .18);
  const stepRun = routeLength / treadCount;
  if (stepRun < .35) throw new Error(`Floating-garden stair run ${stepRun}m is below the 0.35m minimum.`);
  const rise = heightDelta / treadCount;
  const routeDx = stairEnd.east - stairStart.east;
  const routeDz = -(stairEnd.north - stairStart.north);
  const sideEast = -routeDz / routeLength;
  const sideNorth = -routeDx / routeLength;
  const sideSampleOffset = treadWidth / 2 - .1;
  const sampleGroundAcrossTread = (east: number, north: number, label: string) => {
    const samples = [-sideSampleOffset, 0, sideSampleOffset].map(offset => {
      const value = options.terrainSupport(east + sideEast * offset, north + sideNorth * offset);
      if (value === undefined || !Number.isFinite(value)) {
        throw new Error(`No Goal-A terrain support at floating-garden stair ${label}, lateral offset ${offset.toFixed(2)}m.`);
      }
      return value;
    });
    return samples;
  };
  const maxGroundDelta = .35;
  const routeSamples = Array.from({ length: treadCount * 2 + 1 }, (_, index) => {
    const fraction = index / (treadCount * 2);
    const east = stairStart.east + (stairEnd.east - stairStart.east) * fraction;
    const north = stairStart.north + (stairEnd.north - stairStart.north) * fraction;
    return sampleGroundAcrossTread(east, north, `route station ${index}/${treadCount * 2}`);
  });
  for (let index = 1; index < routeSamples.length; index++) {
    for (let lane = 0; lane < 3; lane++) {
      const delta = Math.abs(routeSamples[index]![lane]! - routeSamples[index - 1]![lane]!);
      if (delta > maxGroundDelta) {
        throw new Error(`Floating-garden stair ground support changes ${delta}m between stations ${index - 1} and ${index} at lateral lane ${lane}; reroute required.`);
      }
    }
  }

  const stepBase = new Object3D();
  const treadMesh = new InstancedMesh(new BoxGeometry(1, 1, 1), materials[1]!, treadCount);
  treadMesh.name = 'isle-walkable-stair-treads';
  const riserMesh = new InstancedMesh(new BoxGeometry(1, 1, 1), materials[2]!, treadCount);
  riserMesh.name = 'isle-walkable-stair-risers';
  const direction = new Vector3(stairEnd.east - stairStart.east, 0, -(stairEnd.north - stairStart.north));
  const yaw = -Math.atan2(direction.z, direction.x);
  for (let i = 0; i < treadCount; i++) {
    const fraction = (i + .5) / treadCount;
    const east = stairStart.east + (stairEnd.east - stairStart.east) * fraction;
    const north = stairStart.north + (stairEnd.north - stairStart.north) * fraction;
    const y = supportedStartHeight + rise * (i + 1);
    const sideGround = sampleGroundAcrossTread(east, north, `tread ${i}`);
    if (sideGround.some(terrain => terrain > y - .04)) {
      throw new Error(`Goal-A terrain intersects floating-garden stair tread ${i} across its ${treadWidth}m width; reroute required.`);
    }
    stepBase.position.set(east, y - .10, -north);
    stepBase.rotation.set(0, yaw, 0);
    stepBase.scale.set(stepRun + .05, .20, treadWidth);
    stepBase.updateMatrix();
    treadMesh.setMatrixAt(i, stepBase.matrix);
    stepBase.position.y = y - rise * .5;
    stepBase.scale.y = rise;
    stepBase.updateMatrix();
    riserMesh.setMatrixAt(i, stepBase.matrix);
  }
  treadMesh.instanceMatrix.needsUpdate = true;
  riserMesh.instanceMatrix.needsUpdate = true;
  treadMesh.computeBoundingSphere();
  riserMesh.computeBoundingSphere();
  group.add(treadMesh, riserMesh);
  // The staircase is a physical engineered viaduct, not a ribbon floating
  // over the ground. Sample each pier's foundation from the same owner.
  const pierMaterial=new MeshLambertMaterial({color:'#8b9285',flatShading:true});
  const pierGeometry=new BoxGeometry(1,1,1);
  const pierBounds:Array<{east:number;north:number;bottom:number;top:number}>=[];
  const pierCount=12;
  const piers=new InstancedMesh(pierGeometry,pierMaterial,pierCount);piers.name='isle-stair-structural-piers';
  let usedPiers=0;
  for(let i=1;i<=pierCount;i++){
    const t=i/(pierCount+1);
    const e=stairStart.east+(stairEnd.east-stairStart.east)*t,n=stairStart.north+(stairEnd.north-stairStart.north)*t;
    const floor=options.terrainSupport(e,n)!;
    const lowT=Math.max(0,t-.90/routeLength);
    const top=supportedStartHeight+rise*(Math.floor(lowT*treadCount)+1)-.20;
    if(!Number.isFinite(floor))throw new Error('Stair pier requires canonical foundation support');
    if(top-floor<.3)continue;
    stepBase.position.set(e,(floor+top)/2,-n);stepBase.rotation.set(0,yaw,0);stepBase.scale.set(.82,top-floor,.82);stepBase.updateMatrix();
    piers.setMatrixAt(usedPiers++,stepBase.matrix);pierBounds.push({east:e,north:n,bottom:floor,top});
  }
  piers.count=usedPiers;piers.instanceMatrix.needsUpdate=true;piers.computeBoundingSphere();group.add(piers);
  const stringers=new InstancedMesh(pierGeometry,pierMaterial,2);stringers.name='isle-stair-load-bearing-stringers';
  for(const [i,s]of [-1,1].entries()){
    const start=new Vector3(stairStart.east+sideEast*.99*s,supportedStartHeight-.1,-stairStart.north-sideNorth*.99*s);
    const end=new Vector3(stairEnd.east+sideEast*.99*s,reachable.top-.34,-stairEnd.north-sideNorth*.99*s);
    const axis=end.clone().sub(start);stepBase.position.copy(start).addScaledVector(axis,.5);
    stepBase.quaternion.setFromUnitVectors(new Vector3(1,0,0),axis.clone().normalize());stepBase.scale.set(axis.length(),.27,.25);stepBase.updateMatrix();stringers.setMatrixAt(i,stepBase.matrix);
  }
  stringers.instanceMatrix.needsUpdate=true;stringers.computeBoundingSphere();group.add(stringers);
  const bridgeLength=Math.hypot(landingEnd.east-stairEnd.east,landingEnd.north-stairEnd.north);
  const landingGeo=new BoxGeometry(1,1,1);
  const landingDeck=new Mesh(landingGeo,materials[0]!);
  landingDeck.name='isle-level-landing-bridge';
  landingDeck.position.set((stairEnd.east+landingEnd.east)/2,reachable.top-.12,-(stairEnd.north+landingEnd.north)/2);
  landingDeck.rotation.y=yaw;landingDeck.scale.set(bridgeLength+.12,.24,treadWidth);group.add(landingDeck);
  // A restrained stone-and-metal railing follows both real stair shoulders.
  // Instance posts/rails together, preserving 2.5m clear walking width.
  const railMaterial=new MeshLambertMaterial({color:'#776b51',flatShading:true});
  const railGeometry=new BoxGeometry(1,1,1);
  const postsCount=Math.ceil(routeLength/2.2);
  const bridgePosts=Math.ceil(bridgeLength/2.2);
  const railPosts=new InstancedMesh(railGeometry,railMaterial,2*(postsCount+bridgePosts+1));
  const railBeams=new InstancedMesh(railGeometry,railMaterial,2*(postsCount+bridgePosts));
  railPosts.name='isle-stair-rail-posts';railBeams.name='isle-stair-rail-beams';
  const postPoints:Vector3[][]=[[],[]];
  for(const [sideIndex,side] of [-1,1].entries()){
    const points=postPoints[sideIndex]!;
    for(let i=0;i<=postsCount+bridgePosts;i++){
      const t=i<=postsCount?i/postsCount:1+(i-postsCount)/bridgePosts*bridgeLength/routeLength;
      const e=stairStart.east+(stairEnd.east-stairStart.east)*t+sideEast*1.50*side;
      const n=stairStart.north+(stairEnd.north-stairStart.north)*t+sideNorth*1.50*side;
      const y=i<=postsCount?supportedStartHeight+Math.min(treadCount,Math.floor(t*treadCount)+1)*rise:reachable.top;
      points.push(new Vector3(e,y,-n));
      stepBase.position.set(e,y+.48,-n);stepBase.rotation.set(0,yaw,0);stepBase.scale.set(.12,.96,.12);stepBase.updateMatrix();
      railPosts.setMatrixAt(sideIndex*(postsCount+bridgePosts+1)+i,stepBase.matrix);
    }
    for(let i=0;i<points.length-1;i++){
      const p=points[i]!,q=points[i+1]!,axis=q.clone().sub(p);
      stepBase.position.copy(p).addScaledVector(axis,.5);stepBase.position.y+=.94;
      stepBase.quaternion.setFromUnitVectors(new Vector3(1,0,0),axis.clone().normalize());
      stepBase.scale.set(axis.length()+.03,.10,.12);stepBase.updateMatrix();
      railBeams.setMatrixAt(sideIndex*(postsCount+bridgePosts)+i,stepBase.matrix);
    }
  }
  for(const batch of [railPosts,railBeams]){batch.instanceMatrix.needsUpdate=true;batch.computeBoundingSphere();group.add(batch);}
  // A real 3.4m wide departure deck reaches beyond the rock. It shares the
  // island's top height and has a free end facing the frozen glide-ring POI.
  const launchHeading=Math.atan2(130,80),launchDx=Math.sin(launchHeading),launchDn=Math.cos(launchHeading);
  const launchStart=11.5,launchEnd=21,launchHalf=1.7;
  const launchDeck=new Mesh(landingGeo,materials[0]!);launchDeck.name='isle-glide-launch-deck';
  launchDeck.position.set(reachable.east+launchDx*(launchStart+launchEnd)/2,reachable.top-.12,-reachable.north-launchDn*(launchStart+launchEnd)/2);
  launchDeck.rotation.y=-launchHeading;launchDeck.scale.set(launchHalf*2,.24,launchEnd-launchStart);group.add(launchDeck);
  // Three transverse strengthening bands and an explicit open launch lip.
  // Rotation is measured from north (local -Z), so the deck's long axis is
  // aligned to the same direction used by the snow-wing input.
  const launchRailGeometry=new BoxGeometry(1,1,1);
  const launchParts=new InstancedMesh(launchRailGeometry,railMaterial,12);launchParts.name='isle-glide-launch-frame';
  let partIndex=0;
  const launchPart=(along:number,lateral:number,y:number,sx:number,sy:number,sz:number)=>{
    stepBase.position.set(reachable.east+launchDx*along+launchDn*lateral,y,-reachable.north-launchDn*along+launchDx*lateral);
    stepBase.rotation.set(0,-launchHeading,0);stepBase.scale.set(sx,sy,sz);stepBase.updateMatrix();launchParts.setMatrixAt(partIndex++,stepBase.matrix);
  };
  // Side rails end short of the lip; no invisible obstacle across takeoff.
  for(const side of [-1,1]){
    for(const along of [12.2,15.6,18.8])launchPart(along,side*1.58,reachable.top+.47,.12,.94,.12);
    launchPart(15.5,side*1.58,reachable.top+.90,.10,.12,6.7);
  }
  for(const along of [12.3,15.7,19.0,20.75])launchPart(along,0,reachable.top-.15,3.35,.12,.16);
  launchParts.instanceMatrix.needsUpdate=true;launchParts.computeBoundingSphere();group.add(launchParts);
  const launch=Object.freeze({east:reachable.east+launchDx*(launchEnd-.06),north:reachable.north+launchDn*(launchEnd-.06),
    height:reachable.top,heading:launchHeading});
  function launchLocal(east:number,north:number){
    const dx=east-reachable.east,dn=north-reachable.north;
    return {along:dx*launchDx+dn*launchDn,lateral:dx*launchDn-dn*launchDx};
  }
  function landingLocal(east:number,north:number){
    const dx=east-stairEnd.east,dn=north-stairEnd.north;
    return {along:(dx*(landingEnd.east-stairEnd.east)+dn*(landingEnd.north-stairEnd.north))/bridgeLength,
      lateral:dx*sideEast+dn*sideNorth};
  }
  function landingSupportAt(east:number,north:number):GardenSupport|undefined{
    const p=landingLocal(east,north);
    return p.along>=-.06&&p.along<=bridgeLength+.06&&Math.abs(p.lateral)<=treadWidth/2-.28?{height:reachable.top,kind:'landing'}:undefined;
  }
  function launchSupportAt(east:number,north:number):GardenSupport|undefined{
    const p=launchLocal(east,north);
    return p.along>=launchStart&&p.along<=launchEnd&&Math.abs(p.lateral)<=launchHalf-.28?{height:reachable.top,kind:'launch-platform'}:undefined;
  }

  let disposed = false;
  function stairSupportAt(east: number, north: number): GardenSupport | undefined {
    const dx = stairEnd.east - stairStart.east;
    const dn = stairEnd.north - stairStart.north;
    const lengthSquared = dx * dx + dn * dn;
    const rawT=((east-stairStart.east)*dx+(north-stairStart.north)*dn)/lengthSquared;
    if(rawT < -.025/routeLength || rawT > 1+.025/routeLength)return undefined;
    const t=Math.max(0,Math.min(1,rawT));
    const nearestEast = stairStart.east + dx * t;
    const nearestNorth = stairStart.north + dn * t;
    if (Math.hypot(east - nearestEast, north - nearestNorth) > treadWidth / 2 - .12) return undefined;
    const index = Math.min(treadCount - 1, Math.max(0, Math.floor(t * treadCount)));
    const terrain = options.terrainSupport(nearestEast, nearestNorth);
    if (terrain === undefined || !Number.isFinite(terrain)) return undefined;
    const height = supportedStartHeight + rise * (index + 1);
    return { height, kind: 'stair' };
  }

  function supportAt(east: number, north: number): GardenSupport | undefined {
    if (![east, north].every(Number.isFinite)) return undefined;
    if (inTopDisk(reachable, east, north, .32)) return { height: reachable.top, kind: 'island-top' };
    return landingSupportAt(east,north)??launchSupportAt(east,north)??stairSupportAt(east, north);
  }

  function surfaceAt(east: number, north: number, feet: number): GardenSupport | undefined {
    if (!Number.isFinite(feet)) return undefined;
    let support = supportAt(east, north);
    if (support?.kind === 'island-top') {
      if (feet >= reachable.top - .05 && Math.abs(feet - reachable.top) <= .55) return support;
      support = landingSupportAt(east,north)??stairSupportAt(east, north);
    }
    if (!support || Math.abs(feet - support.height) > (support.kind === 'stair' ? .18+1e-6 : .55)) return undefined;
    return support;
  }

  function blocked(east: number, north: number, feet: number, bodyHeight = 1.8, radius = .28) {
    if (![east, north, feet, bodyHeight, radius].every(Number.isFinite) || bodyHeight <= 0 || radius < 0) return true;
    if(pierBounds.some(p=>feet<p.top&&feet+bodyHeight>p.bottom&&Math.hypot(east-p.east,north-p.north)<=.58+radius))return true;
    const departure=launchLocal(east,north),landing=landingLocal(east,north);
    // Rails have tangible shoulder bounds. Central approach remains clear.
    if(feet<reachable.top+1.04&&feet+bodyHeight>reachable.top &&
      ((departure.along>=12&&departure.along<=18.95&&Math.abs(Math.abs(departure.lateral)-1.58)<=radius+.06) ||
      (landing.along>=0&&landing.along<=bridgeLength&&Math.abs(Math.abs(landing.lateral)-1.50)<=radius+.06)))return true;
    if(feet<reachable.top-.12&&feet+bodyHeight>reachable.top-.24&&
      departure.along>=launchStart-radius&&departure.along<=launchEnd+radius&&Math.abs(departure.lateral)<=launchHalf+radius)return true;
    const support=surfaceAt(east,north,feet);
    if(support?.kind==='stair'){
      const dx=east-stairStart.east,dn=north-stairStart.north,lateral=dx*sideEast+dn*sideNorth;
      if(Math.abs(Math.abs(lateral)-1.50)<=radius+.06)return true;
      // Stairs now finish before the rock; no blanket collision exemption.
    }
    const overlapsRock = (island: Island) => {
      if (feet >= island.top || feet + bodyHeight <= island.underside) return false;
      const vertical = Math.max(0, Math.min(1, (Math.max(feet, island.underside) - island.underside) /
        (island.top - island.underside)));
      const rockRadius = island.radius * (.24 + .76 * vertical);
      return Math.hypot(east - island.east, north - island.north) <= rockRadius + radius;
    };
    return islands.some(overlapsRock);
  }

  return {
    group,
    stair: { start: stairStart, end: stairEnd, treadCount, rise, treadDepth: stepRun + .05 },
    landing: {start:stairEnd,end:landingEnd,height:reachable.top},launch,
    supportAt,
    surfaceAt,
    blocked,
    dispose() {
      if (disposed) return;
      disposed = true;
      const geometries = new Set<BufferGeometry>();
      const ownedMaterials = new Set<object>();
      group.traverse((object: Object3D) => {
        const mesh = object as Mesh;
        if (!mesh.isMesh && !(mesh as InstancedMesh).isInstancedMesh) return;
        if(mesh instanceof InstancedMesh)mesh.dispose();
        const geometry = (mesh as Mesh).geometry;
        if (geometry) geometries.add(geometry);
        const material = (mesh as Mesh).material;
        if (Array.isArray(material)) material.forEach(item => ownedMaterials.add(item));
        else if (material) ownedMaterials.add(material);
      });
      geometries.forEach(geometry => geometry.dispose());
      ownedMaterials.forEach(material => (material as { dispose?: () => void }).dispose?.());
      group.removeFromParent();
    },
  };
}
