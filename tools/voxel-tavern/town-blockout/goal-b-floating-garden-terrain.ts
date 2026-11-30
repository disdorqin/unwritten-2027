import {
  BufferGeometry, Color, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial,
  Uint32BufferAttribute,
} from 'three';
import {
  PLANET_BOUNDS, PLANET_SPECS, TERRAIN_REVISION, buildTerrainChunk,
  createTerrainSampler, supportOnChunk, sampleMaterial, valueNoise2D,
  type TerrainChunk, type TerrainCollider,
} from './alien-world/core/terrain-handoff';
import { blocked as terrainBlocked } from './alien-world/core/terrain-surfaces';
import { getGoalBExpeditionManifest } from './goal-b-expedition-manifest';
import {floatingGardenPreset} from './alien-world/presets/floating-garden';
import {createSkyCitySurfaceGrain} from './sky-city-surface-grain';

const CHUNKS_PER_AXIS = 8;

/**
 * Build one exact GA21 terrain candidate for a frozen 512 m floating-garden
 * destination. The same 2 m triangles drive the rendered ground and support
 * query; the authored seed, manifest origin, bounds and revision are never
 * changed. This is content-side consumption, not a new terrain authority.
 */
export function buildGoalBFloatingGardenTerrain(domainId: 'alien-garden-dome' | 'alien-garden-isles',
  colliders: readonly TerrainCollider[] = [],appearance:'garden'|'legacy'='garden') {
  const manifest = getGoalBExpeditionManifest(domainId);
  if (!manifest || manifest.owner !== 'B' || manifest.bounds.width !== 512 || manifest.bounds.depth !== 512 ||
      manifest.wireEnabled) throw new Error(`Invalid frozen floating-garden terrain domain: ${domainId}`);
  const base = PLANET_SPECS['floating-garden'];
  const spec = Object.freeze({
    ...base,
    bounds: PLANET_BOUNDS,
    originEast: manifest.origin.east,
    originNorth: manifest.origin.north,
  });
  if (spec.seed !== 20270102 || spec.revision !== TERRAIN_REVISION) {
    throw new Error('GA21 floating-garden seed/revision drifted from the accepted contract.');
  }
  const sampler = createTerrainSampler(spec);
  const chunks: TerrainChunk[] = [];
  try {
    for (let z = 0; z < CHUNKS_PER_AXIS; z++) {
      for (let x = 0; x < CHUNKS_PER_AXIS; x++) {
        chunks.push(buildTerrainChunk(sampler, { x, z }, 2));
      }
    }
  } catch (error) {
    chunks.forEach(chunk => chunk.dispose());
    throw error;
  }

  // Preserve GA21's exact vertices and indices (including its canonical
  // diagonal) in one render/collision source mesh. No flattened pad is added.
  const vertexCount = chunks.reduce((n, chunk) => n + chunk.positions.length / 3, 0);
  const indexCount = chunks.reduce((n, chunk) => n + chunk.indices.length, 0);
  const positions = new Float32Array(vertexCount * 3);
  const indices = new Uint32Array(indexCount);
  let vertexOffset = 0, indexOffset = 0;
  for (const chunk of chunks) {
    positions.set(chunk.positions, vertexOffset * 3);
    for (let i = 0; i < chunk.indices.length; i++) indices[indexOffset + i] = chunk.indices[i]! + vertexOffset;
    vertexOffset += chunk.positions.length / 3;
    indexOffset += chunk.indices.length;
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setIndex(new Uint32BufferAttribute(indices, 1));
  geometry.computeVertexNormals();
  // Consume the GA21 material contract at its own canonical vertices. Add
  // local art-only moss variation and the already used pixel surface grain.
  // Equal E/N/height vertices on a chunk seam receive equal colors and UVs;
  // no new heightfield, support or additional ground mesh is introduced.
  const grain=appearance==='garden'?createSkyCitySurfaceGrain():undefined;
  if(grain){
    const colors=new Float32Array(vertexCount*3),uv=new Float32Array(vertexCount*2);
    const c=new Color(),moss=new Color(floatingGardenPreset.palette.moss),deep=new Color(floatingGardenPreset.palette.deepMoss);
    for(let i=0;i<vertexCount;i++){
      const east=positions[i*3]!,height=positions[i*3+1]!,north=-positions[i*3+2]!;
      const sample=sampleMaterial(sampler,east,north,height);
      const worldE=east+manifest.origin.east,worldN=north+manifest.origin.north;
      const patch=valueNoise2D(sampler.seed^0x23ab19,worldE/13,worldN/13);
      const damp=valueNoise2D(sampler.seed^0x5f1981,worldE/37,worldN/37);
      const weight=Math.max(0,Math.min(1,.48+.36*patch+.24*damp));
      c.set(sample.srgb).multiplyScalar(sample.multiplier);
      if(sample.family==='garden-soil')c.lerp(moss,weight*.72).lerp(deep,Math.max(0,damp)*.23);
      else c.lerp(moss,weight*.24);
      colors.set([c.r,c.g,c.b],i*3);
      uv.set([worldE/8,worldN/8],i*2);
    }
    geometry.setAttribute('color',new Float32BufferAttribute(colors,3));
    geometry.setAttribute('uv',new Float32BufferAttribute(uv,2));
  }
  const material = new MeshStandardMaterial({ color: grain?'#ffffff':'#9ab29d', map:grain??null,vertexColors:!!grain,roughness: .96, flatShading: true });
  const group = new Group();
  group.name = `${domainId}-ga21-canonical-ground`;
  group.userData = {
    domainId, terrainOwner: 'goal-a', terrainRevision: sampler.revision,
    terrainSeed: sampler.seed, bounds: { ...sampler.bounds }, lod: 2,
    supportTrianglesMatchRenderedGeometry: true, authority: false,appearance,
  };
  const ground = new Mesh(geometry, material);
  ground.name = 'ga21-near-support-triangles';
  ground.receiveShadow = true;
  ground.userData = { support: true, collision: true, owner: 'goal-a', revision: sampler.revision };
  group.add(ground);

  let disposed = false;
  const chunkAt = (east: number, north: number) => {
    if (disposed || !Number.isFinite(east) || !Number.isFinite(north) ||
        east < 0 || east > 512 || north < 0 || north > 512) return undefined;
    // Half-open chunks avoid seam ambiguity; the outer edge belongs to the
    // final chunk, matching GA21's stable seam ownership rule.
    const x = Math.min(7, Math.floor(east / 64));
    const z = Math.min(7, Math.floor(north / 64));
    return chunks[z * 8 + x];
  };
  return Object.freeze({
    domainId, sampler, chunks: Object.freeze(chunks), group,
    supportAt(east: number, north: number) {
      const chunk = chunkAt(east, north);
      return chunk ? supportOnChunk(chunk, east, north)?.height : undefined;
    },
    supportNormalAt(east: number, north: number) {
      const chunk = chunkAt(east, north);
      return chunk ? supportOnChunk(chunk, east, north) : undefined;
    },
    blocked(east: number, north: number, feet: number, radius: number, bodyHeight: number) {
      const chunk = chunkAt(east, north);
      if (!chunk || !supportOnChunk(chunk, east, north)) return true;
      return terrainBlocked(colliders, { east, north, height: feet }, radius, bodyHeight);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      chunks.forEach(chunk => chunk.dispose());
      geometry.dispose(); material.dispose(); grain?.dispose(); group.removeFromParent(); group.clear();
    },
  });
}
