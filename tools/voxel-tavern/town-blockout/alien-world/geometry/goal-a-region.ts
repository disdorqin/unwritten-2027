import * as THREE from 'three';
import {
  buildTerrainChunk, createTerrainSampler, supportOnChunk,
  type TerrainChunk, type TerrainLod,
} from '../core/index';
import {
  createGoalADomainSampler, GOAL_A_DOMAINS,
  type GoalADomainManifest, type LocalPoint,
} from '../core/goal-a-domains';
import { createTerrainRenderMesh, type TerrainRenderMesh } from './chunk-mesh';
import {
  createRedGravelLandingStation, createRedGravelPowerStation, createRedGravelQuarryConveyor,
  type RedGravelPoiModel,
} from './red-gravel-pois';
import {
  createSilentImpactCrater, createSilentObservationCenter, createSilentRelayStation,
  createSilentStargazingPlatform, type SilentPoiAsset,
} from './silent-signal-pois';
import { addSilentRelayServiceDressing } from './silent-relay-service-dressing';

export interface DomainCollider {
  readonly center: readonly [number, number, number];
  readonly halfExtents: readonly [number, number, number];
  /** Local Y rotation for a true oriented box, where applicable. */
  readonly yaw?: number;
  readonly role: 'support' | 'blocker';
}

export interface GoalARegionScene {
  readonly domain: GoalADomainManifest;
  readonly root: THREE.Group;
  readonly sampler: ReturnType<typeof createGoalADomainSampler>;
  readonly terrain: readonly TerrainRenderMesh[];
  readonly supportChunks: readonly TerrainChunk[];
  readonly colliders: readonly DomainCollider[];
  readonly transferAnchors: readonly GoalADomainManifest['entry'][];
  isDisposed(): boolean;
  dispose(): void;
}

type PoiAsset = RedGravelPoiModel | SilentPoiAsset;

function addGateMarker(root: THREE.Group, sampler: GoalARegionScene['sampler'], point: LocalPoint, id: string): THREE.Group {
  const group = new THREE.Group();
  group.name = `${id}-candidate-visual`;
  const material = new THREE.MeshStandardMaterial({ color: '#a7a59b', roughness: 0.72, metalness: 0.18 });
  const pillar = new THREE.BoxGeometry(0.38, 3.1, 0.45);
  const lintel = new THREE.BoxGeometry(3.8, 0.42, 0.55);
  for (const x of [-1.7, 1.7]) {
    const post = new THREE.Mesh(pillar, material);
    post.position.set(x, 1.55, 0);
    group.add(post);
  }
  const top = new THREE.Mesh(lintel, material);
  top.position.set(0, 3.0, 0);
  group.add(top);
  const sign = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.36, 0.1),
    new THREE.MeshStandardMaterial({ color: '#58aebe', emissive: '#12495b', roughness: 0.42 }));
  sign.position.set(0, 2.45, 0.32);
  group.add(sign);
  group.position.set(point.east, sampler.sample(point.east, point.north).height, -point.north);
  root.add(group);
  return group;
}

function addRoad(root: THREE.Group, sampler: GoalARegionScene['sampler'], route: readonly LocalPoint[], color: string): THREE.Mesh {
  const positions: number[] = [], uvs: number[] = [], indices: number[] = [];
  const halfWidth = 1.75, step = 2;
  for (let segment = 0; segment + 1 < route.length; segment++) {
    const a = route[segment], b = route[segment + 1];
    const dx = b.east - a.east, dn = b.north - a.north;
    const length = Math.hypot(dx, dn), count = Math.max(1, Math.ceil(length / step));
    const normalEast = -dn / length, normalNorth = dx / length;
    const start = positions.length / 3;
    for (let i = 0; i <= count; i++) {
      const t = i / count, east = a.east + dx * t, north = a.north + dn * t;
      for (const side of [-1, 1]) {
        const e = east + normalEast * halfWidth * side;
        const n = north + normalNorth * halfWidth * side;
        positions.push(e, sampler.sample(e, n).height + 0.035, -n);
        uvs.push(e / 16, n / 16);
      }
    }
    for (let i = 0; i < count; i++) {
      const v = start + i * 2;
      indices.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const material = new THREE.MeshStandardMaterial({ color, roughness: 0.95, metalness: 0.06, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'protected-walkable-route';
  mesh.receiveShadow = true;
  root.add(mesh);
  return mesh;
}

function addAsset(
  root: THREE.Group, sampler: GoalARegionScene['sampler'], poi: LocalPoint, asset: PoiAsset,
  colliders: DomainCollider[], yaw = 0,
): void {
  const originHeight = sampler.sample(poi.east, poi.north).height;
  const sin = Math.sin(yaw), cos = Math.cos(yaw);
  const craterGeometry = asset.id === 'impact-crater-ring' && 'supportGeometry' in asset
    ? asset.supportGeometry : undefined;
  const terrainOffsetAtLocal = craterGeometry ? (localEast: number, localZ: number): number => {
    const worldEast = poi.east + cos * localEast + sin * localZ;
    const worldZ = cos * localZ - sin * localEast;
    return sampler.sample(worldEast, poi.north - worldZ).height - originHeight;
  } : undefined;
  if (craterGeometry && terrainOffsetAtLocal) {
    asset.group.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      // The crater bowl is already authored into the canonical terrain mesh. Do not
      // draw a second, differently triangulated coincident surface over the same
      // heightfield: it z-fights at every visual LOD. Keep it as a local model/support
      // reference, but render only the rim debris and use the terrain triangles for feet.
      if (object.geometry === craterGeometry) { object.visible = false; return; }
      object.position.y += terrainOffsetAtLocal(object.position.x, object.position.z);
    });
  }
  asset.group.position.set(poi.east, originHeight, -poi.north);
  asset.group.rotation.y = yaw;
  root.add(asset.group);
  if ('colliders' in asset) {
    for (const box of asset.colliders) {
      const x = cos * box.center.x + sin * box.center.z;
      const z = cos * box.center.z - sin * box.center.x;
      const hx = Math.abs(cos) * box.halfExtents.x + Math.abs(sin) * box.halfExtents.z;
      const hz = Math.abs(sin) * box.halfExtents.x + Math.abs(cos) * box.halfExtents.z;
      colliders.push(Object.freeze({
        center: Object.freeze([poi.east + x, originHeight + box.center.y + (terrainOffsetAtLocal?.(box.center.x, box.center.z) ?? 0), -poi.north + z]) as readonly [number, number, number],
        halfExtents: Object.freeze([hx, box.halfExtents.y, hz]) as readonly [number, number, number],
        role: 'blocker',
      }));
    }
    if ('supportSurfaces' in asset) {
      for (const surface of asset.supportSurfaces) {
        const x = cos * surface.centerEast + sin * surface.centerNorth;
        const z = cos * surface.centerNorth - sin * surface.centerEast;
        const hx = Math.abs(cos) * surface.halfWidth + Math.abs(sin) * surface.halfDepth;
        const hz = Math.abs(sin) * surface.halfWidth + Math.abs(cos) * surface.halfDepth;
        colliders.push(Object.freeze({
          center: Object.freeze([poi.east + x, originHeight + surface.height, -poi.north + z]) as readonly [number, number, number],
          halfExtents: Object.freeze([hx, 0, hz]) as readonly [number, number, number],
          role: 'support',
        }));
      }
    }
  } else {
    for (const box of asset.collision) {
      const [x, y, z] = box.center, [sx, sy, sz] = box.size;
      const worldX = cos * x + sin * z;
      const worldZ = cos * z - sin * x;
      const boxYaw = yaw + (box.yaw ?? 0);
      const boxCos = Math.cos(boxYaw), boxSin = Math.sin(boxYaw);
      const hx = Math.abs(boxCos) * sx / 2 + Math.abs(boxSin) * sz / 2;
      const hz = Math.abs(boxSin) * sx / 2 + Math.abs(boxCos) * sz / 2;
      colliders.push(Object.freeze({
        center: Object.freeze([poi.east + worldX, originHeight + y, -poi.north + worldZ]) as readonly [number, number, number],
        halfExtents: Object.freeze([hx, sy / 2, hz]) as readonly [number, number, number],
        yaw: boxYaw,
        role: box.role,
      }));
    }
  }
}

function makePoiAssets(domain: GoalADomainManifest, sampler: GoalARegionScene['sampler']): Array<{ point: LocalPoint; asset: PoiAsset; yaw?: number }> {
  if (domain.planetId === 'red-gravel' && domain.id === 'alien-red-landing') {
    const pieces: Array<{ point: LocalPoint; asset: PoiAsset; yaw?: number }> = [
      { point: domain.pois[0], asset: createRedGravelLandingStation() },
    ];
    const start = { east: 230, north: 232 }, end = { east: 362, north: 344 };
    const dx = end.east - start.east, dn = end.north - start.north;
    const yaw = Math.atan2(dn, dx); // Conveyor's long axis is local +X.
    const scale = Math.hypot(dx, dn) / (7 * 24);
    for (let i = 0; i < 7; i++) {
      const t = (i + 0.5) / 7;
      const asset = createRedGravelQuarryConveyor();
      asset.group.scale.x = scale;
      pieces.push({
        point: { east: start.east + dx * t, north: start.north + dn * t },
        asset, yaw,
      });
    }
    return pieces;
  }
  if (domain.id === 'alien-red-quarry') {
    const pit = domain.pois.find(({ id }) => id === 'open-pit-quarry')!;
    const station = domain.pois.find(({ id }) => id === 'old-power-material-station')!;
    return [
      { point: station, asset: createRedGravelPowerStation() },
      { point: { east: pit.east + (pit.radius ?? 80), north: pit.north }, asset: createRedGravelQuarryConveyor(), yaw: Math.PI },
    ];
  }
  if (domain.id === 'alien-signal-relay') {
    const crater = domain.pois.find(({ id }) => id === 'impact-crater-ring')!;
    const station = domain.pois.find(({ id }) => id === 'signal-relay-station')!;
    const relay = createSilentRelayStation();
    addSilentRelayServiceDressing(relay.group);
    return [
      { point: crater, asset: createSilentImpactCrater(crater.radius ?? 75, 16, 5) },
      { point: station, asset: relay },
    ];
  }
  const array = domain.pois.find(({ id }) => id === 'observation-center-array')!;
  const platform = domain.pois.find(({ id }) => id === 'silent-stargazing-platform')!;
  return [
    { point: array, asset: createSilentObservationCenter() },
    { point: platform, asset: createSilentStargazingPlatform((east, north) =>
      sampler.sample(platform.east + east, platform.north + north).height) },
  ];
}

/** Build one real, isolated 512m scene candidate. This is not a viewer/transfer authority adapter. */
export function createGoalARegionScene(
  domain: GoalADomainManifest | string, lod: TerrainLod = 2, signal?: AbortSignal,
): GoalARegionScene {
  const manifest = typeof domain === 'string' ? GOAL_A_DOMAINS.find(({ id }) => id === domain) : domain;
  if (!manifest) throw new RangeError(`unknown Goal-A domain: ${String(domain)}`);
  const sampler = createGoalADomainSampler(manifest);
  const root = new THREE.Group();
  root.name = manifest.id;
  const meshes: TerrainRenderMesh[] = [], terrainChunks: TerrainChunk[] = [], supportChunks: TerrainChunk[] = [], assets: PoiAsset[] = [];
  const auxiliaryMeshes: THREE.Mesh[] = [];
  const colliders: DomainCollider[] = [];
  const terrainMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.94, flatShading: false });
  try {
    for (let z = 0; z < 8; z++) {
      for (let x = 0; x < 8; x++) {
        if (signal?.aborted) throw signal.reason ?? new DOMException('region build aborted', 'AbortError');
        const chunk = buildTerrainChunk(sampler, { x, z }, lod, signal);
        terrainChunks.push(chunk);
        supportChunks.push(lod === 2 ? chunk : buildTerrainChunk(sampler, { x, z }, 2, signal));
        const rendered = createTerrainRenderMesh(chunk, sampler);
        if (manifest.id === 'alien-signal-relay') {
          const position = rendered.geometry.getAttribute('position');
          const colors = rendered.geometry.getAttribute('color');
          const floor = new THREE.Color('#18232c'), wall = new THREE.Color('#34414b');
          const rim = new THREE.Color('#80878a');
          for (let i = 0; i < position.count; i++) {
            const east = position.getX(i), north = -position.getZ(i);
            const radius = Math.hypot(east - 230, north - 240) / 90;
            if (radius > 1.04) continue;
            const base = new THREE.Color(colors.getX(i), colors.getY(i), colors.getZ(i));
            const target = radius < 0.62
              ? floor.clone().lerp(wall, Math.max(0, radius / 0.62))
              : radius < 0.82
                ? wall.clone().lerp(rim, (radius - 0.62) / 0.2)
                : rim.clone().lerp(base, (radius - 0.82) / 0.22);
            const blend = radius < 0.98 ? 0.72 : Math.max(0, 0.72 * (1.04 - radius) / 0.06);
            base.lerp(target, blend);
            colors.setXYZ(i, base.r, base.g, base.b);
          }
          colors.needsUpdate = true;
        }
        meshes.push(rendered);
        const mesh = new THREE.Mesh(rendered.geometry, terrainMaterial);
        mesh.name = `${manifest.id}:terrain:${x}:${z}:lod${lod}`;
        mesh.receiveShadow = true;
        root.add(mesh);
      }
    }
    auxiliaryMeshes.push(addRoad(root, sampler, manifest.route, manifest.planetId === 'red-gravel' ? '#59443a' : '#262f39'));
    auxiliaryMeshes.push(...[addGateMarker(root, sampler, manifest.entry, 'entry'), addGateMarker(root, sampler, manifest.return, 'return')]
      .flatMap((group) => {
        const found: THREE.Mesh[] = [];
        group.traverse((object) => { if (object instanceof THREE.Mesh) found.push(object); });
        return found;
      }));
    for (const item of makePoiAssets(manifest, sampler)) {
      assets.push(item.asset);
      const point = item.asset.id === 'impact-crater-ring'
        ? { east: item.point.east, north: item.point.north }
        : item.point;
      addAsset(root, sampler, point, item.asset, colliders, item.yaw);
    }
  } catch (error) {
    for (const asset of assets) asset.dispose();
    for (const mesh of meshes) mesh.dispose();
    for (const chunk of new Set([...terrainChunks, ...supportChunks])) chunk.dispose();
    for (const mesh of auxiliaryMeshes) {
      mesh.geometry.dispose();
      if (Array.isArray(mesh.material)) mesh.material.forEach((material) => material.dispose());
      else mesh.material.dispose();
    }
    terrainMaterial.dispose();
    root.clear();
    throw error;
  }
  let disposed = false;
  const dispose = () => {
    if (disposed) return;
    for (const asset of assets) asset.dispose();
    for (const mesh of meshes) mesh.dispose();
    for (const chunk of new Set([...terrainChunks, ...supportChunks])) chunk.dispose();
    for (const mesh of auxiliaryMeshes) {
      mesh.geometry.dispose();
      if (Array.isArray(mesh.material)) mesh.material.forEach((material) => material.dispose());
      else mesh.material.dispose();
    }
    terrainMaterial.dispose();
    root.clear();
    disposed = true;
  };
  return Object.freeze({
    domain: manifest, root, sampler, terrain: Object.freeze(meshes), supportChunks: Object.freeze(supportChunks), colliders: Object.freeze(colliders),
    transferAnchors: Object.freeze([manifest.entry, manifest.return]),
    isDisposed: () => disposed, dispose,
  });
}

export function supportAtRegion(scene: GoalARegionScene, east: number, north: number) {
  if (scene.isDisposed()) return undefined;
  if (east < scene.domain.bounds.minEast || east > scene.domain.bounds.maxEast ||
    north < scene.domain.bounds.minNorth || north > scene.domain.bounds.maxNorth) return undefined;
  const chunkX = Math.min(Math.floor(east / 64), scene.domain.bounds.maxEast / 64 - 1);
  const chunkZ = Math.min(Math.floor(north / 64), scene.domain.bounds.maxNorth / 64 - 1);
  const chunk = scene.supportChunks.find(({ key }) => key.x === chunkX && key.z === chunkZ);
  if (!chunk) return undefined;
  const terrainSupport = supportOnChunk(chunk, east, north);
  if (!terrainSupport) return undefined;
  let height = terrainSupport.height;
  const worldZ = -north;
  for (const box of scene.colliders) {
    if (box.role !== 'support') continue;
    const [cx, cy, cz] = box.center, [hx, , hz] = box.halfExtents;
    const angle = -(box.yaw ?? 0), cos = Math.cos(angle), sin = Math.sin(angle);
    const dx = east - cx, dz = worldZ - cz;
    const localEast = cos * dx - sin * dz, localZ = sin * dx + cos * dz;
    if (Math.abs(localEast) <= hx && Math.abs(localZ) <= hz)
      height = Math.max(height, cy + box.halfExtents[1]);
  }
  return Object.freeze({ height, normalEast: 0, normalUp: 1, normalNorth: 0 });
}
