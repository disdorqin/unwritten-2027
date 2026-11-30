import { BoxGeometry, DataTexture, Group, InstancedMesh, Matrix4, MeshLambertMaterial, NearestFilter, Object3D, SRGBColorSpace } from 'three';

type ColorKey = 'stone' | 'wood' | 'iron' | 'rust' | 'cold' | 'shadow';
type Piece = Readonly<{ color: ColorKey; east: number; north: number; y: number; width: number; height: number; depth: number }>;
type Site = Readonly<{ id: string; prototypeId: string; spaceId:string; east: number; north: number; pieces: readonly Piece[]; solid: readonly [number, number, number] }>;
type Box = Readonly<{ min: readonly number[]; max: readonly number[] }>;

const colors: Record<ColorKey, number> = {
  stone: 0x8a8378, wood: 0x5d4630, iron: 0x2c3648, rust: 0x8a4a34, cold: 0x7fd4c8, shadow: 0x343942,
};
const accents: Record<ColorKey, number> = {stone:0xb5a994,wood:0xa98a56,iron:0x71858a,rust:0xc27b52,cold:0xc2fff3,shadow:0x6b6260};
function pixelMap(family:ColorKey){
  const rgba=new Uint8Array(16*16*4),base=colors[family],accent=accents[family],edge=family==='wood'?0x30271f:0x343942;
  for(let y=0;y<16;y++)for(let x=0;x<16;x++){
    const seam=x===0||y===0||(y===6&&(x<5||x>11));
    const fleck=((x*13+y*7+x*y)%37)<4;
    const color=seam?edge:fleck?accent:base;
    rgba.set([color>>>16,(color>>>8)&255,color&255,255],(y*16+x)*4);
  }
  const map=new DataTexture(rgba,16,16);map.colorSpace=SRGBColorSpace;map.magFilter=map.minFilter=NearestFilter;
  map.generateMipmaps=false;map.needsUpdate=true;return map;
}
const piece = (color: ColorKey, e: number, n: number, y: number, width: number, height: number, depth: number): Piece =>
  Object.freeze({ color, east: e, north: n, y, width, height, depth });
function barrel(e: number, n: number, place='market'): Site {
  return { id: `ca02-${place}-barrel-${e}-${n}`,spaceId:place==='market'?'city/market-arcade/rear-storage-edge':'tavern/rear-corners', prototypeId: 'ca02/hooped-square-barrel', east: e, north: n,
    pieces: [piece('wood',e,n,.48,.66,.96,.66),piece('iron',e,n-.34,.13,.74,.12,.72),piece('iron',e,n-.34,.81,.74,.12,.72),
      piece('wood',e-.24,n-.34,.48,.075,.86,.69),piece('wood',e+.24,n-.34,.48,.075,.86,.69)], solid: [.74,.96,.72] };
}
function crate(e: number, n: number, place='market'): Site {
  return { id: `ca02-${place}-crate-${e}-${n}`,spaceId:place==='market'?'city/market-arcade/rear-storage-edge':'tavern/rear-corners', prototypeId: 'ca02/corner-braced-stonewood-crate', east: e, north: n,
    pieces: [piece('wood',e,n,.43,.82,.86,.72),piece('iron',e-.35,n-.34,.43,.1,.9,.09),piece('iron',e+.35,n-.34,.43,.1,.9,.09),
      piece('iron',e,n-.34,.43,.8,.09,.09),piece('rust',e,n-.34,.43,.12,.12,.1)], solid: [.82,.86,.72] };
}
function column(e: number, n: number, place='market'): Site {
  return { id: `ca02-${place}-column-${e}-${n}`,spaceId:place==='market'?'city/market-arcade/rear-storage-edge':'tavern/rear-corners', prototypeId: 'ca02/chipped-stone-column-section', east: e, north: n,
    pieces: [piece('stone',e,n,.15,.86,.3,.86),piece('shadow',e,n,.78,.55,.96,.55),piece('stone',e,n,1.42,.92,.32,.92),
      piece('rust',e,n,1.62,.72,.08,.72)], solid: [.92,1.8,.92] };
}
function bracket(e: number, n: number, place='market'): Site {
  return { id: `ca02-${place}-bracket-${e}-${n}`,spaceId:place==='market'?'city/market-arcade/rear-storage-edge':'tavern/rear-corners', prototypeId: 'ca02/iron-wall-bracket', east: e, north: n,
    pieces: [piece('wood',e,n,.78,.66,.12,.38),piece('iron',e-.24,n,.58,.1,.45,.12),piece('iron',e+.24,n,.58,.1,.45,.12),
      piece('iron',e,n-.16,.48,.58,.1,.18),piece('stone',e,n-.16,1.1,.52,.12,.12)], solid: [.76,.94,.42] };
}
function shelf(e: number, n: number, place='market'): Site {
  return { id: `ca02-${place}-shelf-${e}-${n}`,spaceId:place==='market'?'city/market-arcade/rear-storage-edge':'tavern/rear-corners', prototypeId: 'ca02/three-tier-market-shelf', east: e, north: n,
    pieces: [piece('wood',e-.43,n,.78,.12,1.56,.12),piece('wood',e+.43,n,.78,.12,1.56,.12),
      ...[.18,.72,1.26].flatMap(y=>[piece('wood',e,n,y,.92,.1,.46),piece('iron',e,n-.2,y+.07,.92,.045,.045)]),
      piece('rust',e,n-.18,1.48,.76,.12,.07)], solid: [1.04,1.56,.5] };
}
function torch(e: number, n: number, place='market'): Site {
  return { id: `ca02-${place}-torch-${e}-${n}`,spaceId:place==='market'?'city/market-arcade/rear-storage-edge':'tavern/rear-corners', prototypeId: 'ca02/stone-bracketed-static-torch', east: e, north: n,
    pieces: [piece('iron',e,n,.74,.16,1.48,.16),piece('wood',e,n,.58,.28,.32,.28),piece('iron',e,n,.96,.42,.12,.42),
      piece('rust',e,n,1.72,.28,.4,.28),piece('cold',e,n,1.92,.15,.16,.15)], solid: [.3,1.5,.3] };
}
const buildSites = (): readonly Site[] => Object.freeze([
  barrel(120.8,-26.2),barrel(127.3,-26.2),crate(128.7,-26.2),crate(135.2,-26.2),
  column(136.6,-26.2),column(143.1,-26.2),bracket(144.4,-26.2),bracket(150.9,-26.2),
  shelf(152.2,-26.2),shelf(158.7,-26.2),torch(160,-26.2),torch(166.5,-26.2),
  barrel(117,21.5,'tavern'),barrel(133,21.5,'tavern'),crate(117,23.5,'tavern'),crate(133,23.5,'tavern'),
]);

/**
 * CA02 sample: six native voxel-compatible prop prototypes for the market
 * storage edge and the warrior tavern's supported rear corners. The stalls,
 * public aisle, bar and central tavern walk route remain untouched.
 */
export function mountWarriorCa02MarketProps(
  parent: Group,
  supportsSite: (east: number, north: number, radius: number) => boolean,
) {
  const group = new Group(); group.name = 'goal-a:ca02:warrior-market-and-tavern-props';
  const candidateSites = buildSites();
  const activeSites = candidateSites.filter(site => supportsSite(site.east,site.north,.04));
  if(activeSites.length!==candidateSites.length){group.clear();return {kind:'blocked-support' as const,expected:candidateSites.length,accepted:activeSites.length};}
  const solids: Box[] = activeSites.map(site=>Object.freeze({
    min:Object.freeze([site.east-site.solid[0]/2,.02,-site.north-site.solid[2]/2]),
    max:Object.freeze([site.east+site.solid[0]/2,site.solid[1],-site.north+site.solid[2]/2]),
  }));
  const descriptor=Object.freeze({owner:'goal-a',assetId:'goal-a/underground/warrior-city/ca02-market-and-tavern-props',
    domainId:'underground/warrior-city',spaceId:'goal-a/ca02/underground-storage-props',spaces:Object.freeze([...new Set(activeSites.map(s=>s.spaceId))]),geometryRev:'ca02-market-props-r2',
    materialRev:'warrior-district-nine-color-palette-r1',transformRev:'local-E-Y-N-fixed-r1',
    coordinateFrame:'warrior-city-local-E-Y-N;render-z=-north',renderClass:'S0-container',
    supportOwner:'existing-warrior-city-shell',collisionOwner:'goal-a-ca02-market-props',resourceOwner:'goal-a-ca02-market-props',
    sourceResource:'project-authored-native-geometry',sourceLicense:'project MIT',
    prototypes:Object.freeze([...new Set(activeSites.map(s=>s.prototypeId))]),
    components:Object.freeze(activeSites.map(s=>Object.freeze({assetId:`goal-a/underground/warrior-city/${s.id}`,spaceId:s.spaceId,
      prototypeId:s.prototypeId,renderClass:'S1',state:'S0',bounds:{min:[-s.solid[0]/2,0,-s.solid[2]/2],max:[s.solid[0]/2,s.solid[1],s.solid[2]/2]},
      supportOwner:'existing-warrior-city-shell',collisionOwner:'goal-a-ca02-market-props',resourceOwner:'goal-a-ca02-market-props'})))});
  group.userData.assetDescriptor=descriptor;
  const byColor=new Map<ColorKey,Array<Matrix4>>();
  const pose=new Object3D();
  for(const site of activeSites)for(const detail of site.pieces){
    const instances=byColor.get(detail.color)??[];
    pose.position.set(detail.east,detail.y,-detail.north);
    pose.scale.set(detail.width,detail.height,detail.depth);pose.updateMatrix();
    instances.push(pose.matrix.clone());byColor.set(detail.color,instances);
  }
  const geometry=new BoxGeometry(1,1,1);
  const maps=Object.fromEntries((Object.keys(colors) as ColorKey[]).map(name=>[name,pixelMap(name)])) as Record<ColorKey,DataTexture>;
  const materials=Object.fromEntries((Object.keys(colors) as ColorKey[]).map(name=>[name,new MeshLambertMaterial({color:0xffffff,map:maps[name],flatShading:true})])) as Record<ColorKey,MeshLambertMaterial>;
  const meshes:InstancedMesh[]=[];
  for(const [family,matrices] of byColor){
    const mesh=new InstancedMesh(geometry,materials[family],matrices.length);
    mesh.name=`ca02-market/${family}`;
    for(const [index,matrix] of matrices.entries())mesh.setMatrixAt(index,matrix);
    mesh.instanceMatrix.needsUpdate=true;mesh.computeBoundingSphere();
    mesh.userData={owner:'goal-a',assetId:'goal-a/underground/warrior-city/ca02-market-and-tavern-props',
      domainId:'underground/warrior-city',spaceId:'goal-a/ca02/underground-storage-props',renderClass:'S1',
      geometryRev:'ca02-market-props-r1',prototypeIds:descriptor.prototypes,resourceOwner:'goal-a-ca02-market-props'};
    group.add(mesh);meshes.push(mesh);
  }
  parent.add(group);
  let disposed=false;
  return {kind:'ready' as const,group,sites:activeSites,colliders:Object.freeze(solids),dispose(){
    if(disposed)return;disposed=true;group.removeFromParent();for(const mesh of meshes)mesh.dispose();
    geometry.dispose();Object.values(materials).forEach(material=>material.dispose());Object.values(maps).forEach(map=>map.dispose());group.clear();
  }};
}
