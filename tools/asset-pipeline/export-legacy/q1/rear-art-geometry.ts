import { BufferGeometry, Float32BufferAttribute, Mesh, MeshLambertMaterial, type InstancedMesh } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MeshoptSimplifier } from 'meshoptimizer';
import { createFrontRidgeVegetation } from '../../../voxel-tavern/town-blockout/front-ridge-vegetation';
import { createTownD2FrontRidgeMicroRelief } from '../../../voxel-tavern/town-blockout/town-d2-front-ridge-micro-relief';
import { createTownD2MainSummitSnowRidges } from '../../../voxel-tavern/town-blockout/town-d2-main-summit-snow-ridges';
import { sampleTownD2R30Height } from '../../../voxel-tavern/town-blockout/town-d2-r30-domain';
import { createMainSummitTrail } from '../../../voxel-tavern/town-blockout/main-summit-trail';
import { createMainSummitBlock, mainSummitLayout } from '../../../voxel-tavern/town-blockout/main-summit-block';

await MeshoptSimplifier.ready;
MeshoptSimplifier.useExperimentalFeatures=true;
export const rearArtKinds = ['pine','flagpine','shrub','rock','snow','gully','scree','snow-ridge','gravel','ice-tower',
  'pine-cluster','flagpine-cluster','shrub-cluster'] as const;
export type RearArtKind = typeof rearArtKinds[number];
/** Authored grove clusters: several copies of the exact original prototype
 * merged offline into one instanced asset. This is the far-field canopy
 * silhouette; near and middle detail keep individual trees with exact
 * per-tree ground contact. */
const clusterSpecs: Partial<Record<RearArtKind,{base:'pine'|'flagpine'|'shrub';count:number;radius:number;phase:number;seed:number}>> = {
  'pine-cluster':{base:'pine',count:7,radius:7.4,phase:.7,seed:0x51f3a2},
  'flagpine-cluster':{base:'flagpine',count:6,radius:6.8,phase:2.1,seed:0x2c9e77},
  'shrub-cluster':{base:'shrub',count:7,radius:5.2,phase:4.0,seed:0x7ab351},
};
function clusterRandom(seed:number){
  let state=seed>>>0;
  return()=>{state+=0x6d2b79f5;let v=state;v=Math.imul(v^v>>>15,v|1);v^=v+Math.imul(v^v>>>7,v|61);return((v^v>>>14)>>>0)/4294967296;};
}
function clusterCopies(kind:RearArtKind){
  const spec=clusterSpecs[kind]!;const random=clusterRandom(spec.seed),copies:{x:number;z:number;yaw:number;scale:number}[]=[];
  for(let i=0;i<spec.count;i++){
    const t=(i+.5)/spec.count,angle=i*2.399963229728653+spec.phase;
    const radius=spec.radius*Math.sqrt(t)*(.62+.38*random());
    copies.push({x:Math.cos(angle)*radius,z:Math.sin(angle)*radius,yaw:random()*Math.PI*2,scale:.82+random()*.42});
  }
  return copies;
}
const vegetationSource = 'tools/voxel-tavern/town-blockout/front-ridge-vegetation.ts';
const reliefSource = 'tools/voxel-tavern/town-blockout/town-d2-front-ridge-micro-relief.ts';
const iceSource = 'tools/voxel-tavern/town-blockout/town-d2-main-summit-snow-ridges.ts';
type Extracted = { geometry: BufferGeometry; source: string; sourceNode: string; groundOffset?: number };
let cache: Map<RearArtKind, Extracted> | undefined;

/** Extract the original authored prototypes, never the world-space instance matrices. */
function originals() {
  if (cache) return cache;
  cache = new Map();
  const vegetation = createFrontRidgeVegetation();
  const names = {pine:'vegetation-pines',flagpine:'vegetation-flag-pines',shrub:'vegetation-shrubs',rock:'vegetation-rocks',snow:'vegetation-snow-patches'} as const;
  try {
    for (const [kind, name] of Object.entries(names)) {
      const native = vegetation.group.getObjectByName(name) as InstancedMesh;
      if (!native?.geometry) throw Error('Missing front-ridge prototype ' + name);
      const geometry = native.geometry.clone();
      // The original CircleGeometry is XY and its instances rotate into XZ.
      if (kind === 'snow') geometry.rotateX(-Math.PI / 2);
      if (!geometry.getAttribute('color')) {
        const colors = new Float32Array(geometry.getAttribute('position').count * 3);
        const tint = (native.material as MeshLambertMaterial).color;
        for (let i=0;i<colors.length;i+=3) colors.set([tint.r,tint.g,tint.b],i);
        geometry.setAttribute('color',new Float32BufferAttribute(colors,3));
      }
      cache.set(kind as RearArtKind,{geometry,source:vegetationSource,sourceNode:name});
    }
  } finally { vegetation.dispose(); }
  const relief = createTownD2FrontRidgeMicroRelief();
  try {
    for (const kind of ['gully','scree','snow-ridge','gravel'] as const) {
      const name = 'town-d2-micro-relief-' + kind;
      const native = relief.group.getObjectByName(name) as InstancedMesh;
      if (!native?.geometry) throw Error('Missing micro-relief prototype ' + name);
      cache.set(kind,{geometry:native.geometry.clone(),source:reliefSource,sourceNode:name});
    }
  } finally { relief.dispose(); }
  const ground = (e:number,n:number) => sampleTownD2R30Height(e,n,347);
  const block=createMainSummitBlock(mainSummitLayout,347,100);
  let trail:ReturnType<typeof createMainSummitTrail>;
  try{trail=createMainSummitTrail(block.heightAt,347);}finally{block.dispose();}
  const ridges = createTownD2MainSummitSnowRidges({heightAt:ground,trailPoints:trail.points,exclusions:[]});
  try {
    const placement = ridges.placements.find(p=>p.kind==='ice-tower');
    const native = ridges.group.getObjectByName('town-d2-ice-tower-serrations') as Mesh;
    if (!placement || !native?.geometry) throw Error('Missing original summit ice tower');
    const positions:number[]=[],normals:number[]=[],colors:number[]=[];
    const g = native.geometry.index ? native.geometry.toNonIndexed() : native.geometry;
    const p=g.getAttribute('position'), n=g.getAttribute('normal'), c=g.getAttribute('color');
    for(let i=0;i<p.count;i+=3){
      const e=(p.getX(i)+p.getX(i+1)+p.getX(i+2))/3;
      const north=-(p.getZ(i)+p.getZ(i+1)+p.getZ(i+2))/3;
      if(Math.hypot(e-placement.east,north-placement.north)>placement.radius+.01)continue;
      for(let j=i;j<i+3;j++){
        positions.push(p.getX(j)-placement.east,p.getY(j)-placement.base,p.getZ(j)+placement.north);
        normals.push(n.getX(j),n.getY(j),n.getZ(j));colors.push(c.getX(j),c.getY(j),c.getZ(j));
      }
    }
    if(g!==native.geometry)g.dispose();
    if(positions.length===0)throw Error('Empty summit tower extraction');
    const geometry=new BufferGeometry();
    geometry.setAttribute('position',new Float32BufferAttribute(positions,3));
    geometry.setAttribute('normal',new Float32BufferAttribute(normals,3));
    geometry.setAttribute('color',new Float32BufferAttribute(colors,3));
    cache.set('ice-tower',{geometry,source:iceSource,sourceNode:placement.id});
  } finally { ridges.dispose(); }
  for(const original of cache.values()){
    original.geometry.computeBoundingBox();
    original.groundOffset=-original.geometry.boundingBox!.min.y;
    original.geometry.translate(0,original.groundOffset,0);
  }
  return cache;
}

/** Preserve original color seams while simplifying position/color attributes.
 * Native near geometry keeps every original face color and normal. */
function decimate(original: BufferGeometry, ratio:number):BufferGeometry {
  const source=original.index?original.toNonIndexed():original;
  const p=source.getAttribute('position'), color=source.getAttribute('color');
  const keys=new Map<string,number>(),positions:number[]=[],colors:number[]=[],indices:number[]=[];
  for(let i=0;i<p.count;i++){
    const point=[p.getX(i),p.getY(i),p.getZ(i)];
    const key=[...point,color.getX(i),color.getY(i),color.getZ(i)].map(v=>v.toFixed(6)).join(',');
    let vertex=keys.get(key);
    if(vertex===undefined){vertex=keys.size;keys.set(key,vertex);positions.push(...point);colors.push(color.getX(i),color.getY(i),color.getZ(i));}
    indices.push(vertex);
  }
  if(source!==original)source.dispose();
  const input=new Uint32Array(indices),positionData=new Float32Array(positions),colorData=new Float32Array(colors);
  let [simplified,error]=MeshoptSimplifier.simplifyWithAttributes(input,positionData,3,colorData,3,[.2,.2,.2],null,Math.max(3,Math.floor(indices.length*ratio/3)*3),ratio>.3?.15:.2,['Prune']);
  // Pruning may remove every disconnected micro-chip. A LOD must retain a
  // visible source silhouette, so fall back to the less aggressive bound.
  if(!simplified.length)[simplified,error]=MeshoptSimplifier.simplifyWithAttributes(input,positionData,3,colorData,3,[.2,.2,.2],null,Math.max(3,Math.floor(indices.length*ratio/3)*3),.15,['Prune']);
  if(!simplified.length&&ratio<.3){const fallback=decimate(original,.55);fallback.userData.farFallback='middle silhouette retained because far pruning removed all authored components';return fallback;}
  if(!simplified.length)throw Error('Prototype reduction produced no geometry');
  const geometry=new BufferGeometry(),compact=new Map<number,number>(),outP:number[]=[],outC:number[]=[],outI:number[]=[];
  for(const vertex of simplified){
    let target=compact.get(vertex);
    if(target===undefined){target=compact.size;compact.set(vertex,target);outP.push(...positions.slice(vertex*3,vertex*3+3));outC.push(...colors.slice(vertex*3,vertex*3+3));}
    outI.push(target);
  }
  geometry.setAttribute('position',new Float32BufferAttribute(outP,3));
  geometry.setAttribute('color',new Float32BufferAttribute(outC,3));geometry.setIndex(outI);geometry.computeVertexNormals();
  geometry.userData={simplification:'meshoptimizer-0.22 position+source-color attribute reduction; preserve authored color seams',ratio,error};
  return geometry;
}

export function buildRearArtPrototype(kind:RearArtKind,lod:0|1|2=0) {
  if(!rearArtKinds.includes(kind)||![0,1,2].includes(lod))throw Error('Unknown rear art kind/LOD');
  const spec=clusterSpecs[kind];let geometry:BufferGeometry,source:string,sourceNode:string,groundOffset:number;
  if(spec){
    const parts=clusterCopies(kind).map(copy=>{
      const single=buildRearArtPrototype(spec.base,lod);
      const g=single.geometry;single.material.dispose();
      g.rotateY(copy.yaw);g.scale(copy.scale,copy.scale,copy.scale);g.translate(copy.x,0,copy.z);
      return g;
    });
    const merged=mergeGeometries(parts,false);
    for(const part of parts)part.dispose();
    if(!merged)throw Error('Cluster prototype merge failed '+kind);
    merged.computeBoundingBox();merged.translate(0,-merged.boundingBox!.min.y,0);
    geometry=merged;
    const base=originals().get(spec.base)!;source=base.source;sourceNode=base.sourceNode;groundOffset=0;
  }else{
    const original=originals().get(kind)!;
    geometry=lod===0?original.geometry.clone():decimate(original.geometry,lod===1?.55:.22);
    source=original.source;sourceNode=original.sourceNode;groundOffset=original.groundOffset!;
  }
  geometry.computeBoundingBox();geometry.computeBoundingSphere();
  const b=geometry.boundingBox!;
  const bounds={min:b.min.toArray(),max:b.max.toArray()};
  const material=new MeshLambertMaterial({vertexColors:true,flatShading:true});material.name='q1-rear-art-shared-vertex-color';
  const p=geometry.getAttribute('position');let footprintRadius=0;
  for(let i=0;i<p.count;i++)footprintRadius=Math.max(footprintRadius,Math.hypot(p.getX(i),p.getZ(i)));
  return {geometry,material,bounds,footprintRadius,groundOffset,source,sourceNode,kind,lod};
}

export function createRearArtPrototypes() {
  const result=new Map<RearArtKind,ReturnType<typeof buildRearArtPrototype>&{lods:BufferGeometry[]}>();
  for(const kind of rearArtKinds){const near=buildRearArtPrototype(kind);const mid=buildRearArtPrototype(kind,1),far=buildRearArtPrototype(kind,2);mid.material.dispose();far.material.dispose();result.set(kind,{...near,lods:[near.geometry,mid.geometry,far.geometry]});}
  return result;
}
