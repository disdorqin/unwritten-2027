import { BoxGeometry, DataTexture, Group, InstancedMesh, MeshLambertMaterial, NearestFilter, Object3D, SRGBColorSpace } from 'three';

/** CA01 stone-work sample: a native, voxelized re-authoring of the KayKit arch
 * silhouette for the existing -165m Warrior City route. The imported low-poly
 * atlas did not match this world's hand-built clay-factory pixel stone, so no
 * third-party mesh or texture is shipped. The city shell owns floor support
 * and doorway authority; authored masonry supplies same-geometry blockers.
 */
export const warriorCa01ArchSample = Object.freeze({
  id: 'goal-a/warrior-city/ca01-arch-sample',
  source: 'KayKit Dungeon Pack Free 1.1 (CC0) silhouette study; source cache in .evidence/goal-assets/goal-a/os30-kaykit-dungeon',
  derived: 'original Three.js voxel masonry geometry; no third-party mesh/texture copied',
  owner: 'goal-a', domain: 'underground/warrior-city', space: 'main-route/east-43', revision: 'ca01-arch-r2',
  state: 'S0', prototype: 'warrior-stone-arch-voxel-v2', bounds: Object.freeze({ minEast: 42.32, maxEast: 43.68, minNorth: -4.38, maxNorth: 4.38, minY: 0, maxY: 7.72 }),
});

type Block = Readonly<{ family: 'stone' | 'shade' | 'tan'; e: number; y: number; n: number; w: number; h: number; d: number; yaw: number }>;
const blocks: Block[] = [];
const colors = { stone: 0x8a8378, shade: 0x2c3648, tan: 0xa98a56 } as const;

function add(family: Block['family'], e: number, y: number, n: number, w: number, h: number, d: number, yaw = 0) {
  blocks.push(Object.freeze({ family, e, y, n, w, h, d, yaw }));
}

// Two squat segmented piers sit outside the 3.4m contract opening.
// Continuous plinths start exactly at the existing real floor.
for (const side of [-1, 1]) {
  add('shade',43,.115,side*3.73,1.32,.23,1.25);
  add('stone',43,.34,side*3.73,1.13,.22,1.04);
  for (let course = 0; course < 8; course++) {
    const y = .64 + course * .40;
    add((course + (side > 0 ? 1 : 0)) % 5 ? 'stone' : 'shade', 43, y, side * 3.73, .98, .40, .80);
    add(course % 3 === 0 ? 'tan' : 'shade', 43, y-.18, side * 3.73, 1.04, .055, .85);
    for(const face of [-1,1])add('shade',43+face*.50,y+.08,side*3.73,.025,.047,.46);
  }
  add('tan', 43, 3.69, side * 3.60, 1.18, .23, 1.10);
  add('stone',43,3.87,side*3.48,1.05,.15,.80);
}

// Correct radial block orientation and overlap adjacent voussoirs. The
// arch now rests on its springers, not on unsupported central ornaments.
const radius = 3.48, centerY = 3.88, segments = 13;
for (let i = 0; i < segments; i++) {
  const angle = Math.PI * (i + .5) / segments;
  const z = Math.cos(angle) * radius;
  const y = centerY + Math.sin(angle) * radius;
  const yaw = Math.PI / 2 - angle;
  add(i % 4 === 0 ? 'tan' : i % 5 === 0 ? 'shade' : 'stone', 43, y, -z, .88, .71, .93, yaw);
  for(const face of [-1,1])add('shade',43+face*.446,y,-z,.025,.075,.65,yaw);
}
add('tan',43,centerY+radius+.24,0,1.02,.34,.66);

function texture(family: Block['family']) {
  const base = colors[family], accent = family === 'tan' ? colors.stone : family === 'shade' ? colors.tan : colors.shade;
  const rgba = new Uint8Array(16 * 16 * 4);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const seam = x === 0 || y === 0 || (y === 6 && (x < 5 || x > 11));
    const fleck = ((x * 13 + y * 7 + x * y) % 37) < 4;
    const color = seam ? colors.shade : fleck ? accent : base;
    rgba.set([color >>> 16, (color >>> 8) & 255, color & 255, 255], (y * 16 + x) * 4);
  }
  const map = new DataTexture(rgba, 16, 16);
  map.colorSpace = SRGBColorSpace; map.magFilter = map.minFilter = NearestFilter;
  map.generateMipmaps = false; map.needsUpdate = true;
  return map;
}

type SiteSupport=(east:number,north:number,height:number)=>boolean;
export function mountWarriorCa01ArchSample(parent: Group,support?:SiteSupport) {
  const group = new Group(); group.name = warriorCa01ArchSample.id;
  group.userData.assetDescriptor = warriorCa01ArchSample;
  const sites=(support?[43,57,77,153]:[43]).filter(e=>!support||[-3.73,3.73].every(n=>
    [-.66,0,.66].every(x=>[-.625,0,.625].every(z=>support(e+x,n+z,3.95))))&&
    [-2.1,0,2.1].every(n=>support(e,n,7.74)));
  const geometry = new BoxGeometry(1, 1, 1), pose = new Object3D();
  const resources: Array<{ mesh: InstancedMesh; material: MeshLambertMaterial; map: DataTexture }> = [];
  const colliders:{min:number[];max:number[]}[]=[];
  // Actual local box envelopes for the rotated masonry. Thin face joints
  // stay decorative; every substantial pier/voussoir is a real obstacle.
  for(const e of sites)for(const p of blocks){
    if(p.w<.05||p.h<.06)continue;
    const c=Math.abs(Math.cos(p.yaw)),s=Math.abs(Math.sin(p.yaw)),hy=(c*p.h+s*p.d)/2,hz=(s*p.h+c*p.d)/2;
    colliders.push({min:[p.e+e-43-p.w/2,p.y-hy,-p.n-hz],max:[p.e+e-43+p.w/2,p.y+hy,-p.n+hz]});
  }
  for (const family of Object.keys(colors) as Block['family'][]) {
    const pieces = blocks.filter((part) => part.family === family);
    const map = texture(family), material = new MeshLambertMaterial({ map });
    for(const e of sites){
      const mesh = new InstancedMesh(geometry, material, pieces.length);
      mesh.name = warriorCa01ArchSample.id+'/'+e+'/'+family;
      pieces.forEach((part, index) => {
        pose.position.set(part.e+e-43, part.y, -part.n);
        pose.scale.set(part.w, part.h, part.d);
        pose.rotation.set(part.yaw, 0, 0);
        pose.updateMatrix(); mesh.setMatrixAt(index, pose.matrix);
      });
      mesh.computeBoundingBox();mesh.computeBoundingSphere();
      mesh.userData={owner:'goal-a',assetId:'ga-ca01-city-arch/'+e,partId:family,domainId:'underground/warrior-city',spaceId:'main-route/'+e,kind:'instance',revision:'ca01-arch-r2',prototypeId:'warrior-stone-arch-voxel-v2/'+family,resourceOwner:'goal-a/ca01-arch',supportId:'warrior-city/canonical-floor',bounds:{min:mesh.boundingBox!.min.toArray(),max:mesh.boundingBox!.max.toArray()}};
      group.add(mesh);resources.push({mesh,material,map});
    }
    if(!sites.length){material.dispose();map.dispose()}
  }
  parent.add(group);
  let disposed = false;
  return Object.freeze({group,sites:Object.freeze(sites),colliders:Object.freeze(colliders),count:blocks.length*sites.length,dispose(){
    if(disposed)return;
    disposed=true;group.removeFromParent();
    for(const resource of resources)resource.mesh.dispose();
    for(const material of new Set(resources.map(r=>r.material)))material.dispose();
    for(const map of new Set(resources.map(r=>r.map)))map.dispose();
    geometry.dispose();group.clear();
  }});
}
