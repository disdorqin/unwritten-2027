import {
  BoxGeometry, Color, CylinderGeometry, DodecahedronGeometry, DoubleSide, DynamicDrawUsage, Float32BufferAttribute, Group, IcosahedronGeometry,
  InstancedMesh, Mesh, MeshLambertMaterial, MeshStandardMaterial, Object3D, OctahedronGeometry, PointLight, Quaternion, Vector3,
  type BufferGeometry,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {skyCityInscribedPlate} from './sky-city-inscribed-plate';
import {buildSkyCrownArt} from './sky-city-crown-art';
import {curvedSkyRoot} from './sky-city-curved-root';
import {createSkyCitySurfaceGrain} from './sky-city-surface-grain';

type Point = readonly [number, number, number];
const up = new Vector3(0, 1, 0);
const turn = Math.PI * 2;
const railRadius = 5.75;
// The two court entries sit between the eight exposed buttress roots. Their
// paired openings are intentional; the island sampler still owns the open
// root-well, so these gates do not invent a floor over the void.
const courtGateAngles = [turn * 5 / 16, turn * 13 / 16] as const;
const courtGateSegments = new Set([9, 10, 11, 25, 26, 27]);
const maintenanceGateSegments = new Set([5, 13]);
const guardianPoint: Point = [10, 0, 8];
const watchPoints:readonly Point[]=[[-4.5,0,-24.2],[4.5,0,-24.2],[-8.0,0,43.5]];
const sandstone = '#c4c8b3';
const shadedStone = '#8c988b';
const capstone = '#e0dec3';
const copper = '#927547';
const bark = '#66503b';
const darkBark = '#493c30';
const lightBark = '#816342';
const lichen = '#99a564';
const foliage = ['#3c6654', '#548064', '#6f9360', '#83a766', '#aac080'] as const;
const olive = '#728761';

const radial = (radius: number, angle: number, height: number): Point =>
  [Math.cos(angle) * radius, height, Math.sin(angle) * radius];

function createSculpture() {
  const layers = new Map<string, BufferGeometry[]>();

  function add(geometry: BufferGeometry, center: Point, color: string) {
    geometry.translate(...center);
    const collection = layers.get(color);
    if (collection) collection.push(geometry);
    else layers.set(color, [geometry]);
  }

  function panel(center: Point, size: Point, color: string, yaw = 0) {
    add(new BoxGeometry(...size).rotateY(yaw), center, color);
  }

  function fragment(center: Point, size: Point, color: string, yaw = 0, stone = false) {
    const geometry = stone ? new DodecahedronGeometry(1, 0) : new IcosahedronGeometry(1, 0);
    add(geometry.scale(...size).rotateY(yaw), center, color);
  }

  function branch(from: Point, to: Point, base: number, tip: number, color: string, sides = 7) {
    const beginning = new Vector3(...from);
    const ending = new Vector3(...to);
    const axis = new Vector3().subVectors(ending, beginning);
    const rotation = new Quaternion().setFromUnitVectors(up, axis.clone().normalize());
    const geometry = new CylinderGeometry(tip, base, axis.length(), sides, 1, false)
      .applyQuaternion(rotation);
    add(geometry, beginning.lerp(ending, .5).toArray(), color);
  }

  function finish(owner: Group, name: string) {
    const colored:BufferGeometry[]=[];
    for (const [color, geometries] of layers) {
      // Standardize the index state so angular rubble and square masonry batch together.
      const parts = geometries.map(geometry => geometry.index ? geometry.toNonIndexed() : geometry);
      const geometry = mergeGeometries(parts);
      if (!geometry) throw new Error(`Couldn't batch ${name} (${color})`);
      const tint=new Color(color),count=geometry.getAttribute('position').count;
      const rgb=new Float32Array(count*3);
      for(let i=0;i<count;i++)rgb.set([tint.r,tint.g,tint.b],i*3);
      geometry.setAttribute('color',new Float32BufferAttribute(rgb,3));colored.push(geometry);
      for (const part of parts) part.dispose();
      for (const source of geometries) if (source.index) source.dispose();
    }
    const geometry=mergeGeometries(colored);colored.forEach(g=>g.dispose());
    if(geometry){const mesh=new Mesh(geometry,new MeshLambertMaterial({vertexColors:true,flatShading:true}));mesh.name=name;owner.add(mesh)}
  }

  return { panel, fragment, branch, finish, curvedBranch(from:Point,to:Point,base:number,tip:number,color:string,bend:number,phase:number){add(curvedSkyRoot(from,to,base,tip,bend,phase),[0,0,0],color);} };
}

function buildRing(owner: Group) {
  const stone = createSculpture();
  const count = 32;
  for (let i = 0; i < count; i++) {
    if (courtGateSegments.has(i)) continue;
    const angle = i / count * turn;
    const yaw = Math.PI / 2 - angle;
    stone.panel(radial(railRadius, angle, .065), [1.17, .13, .96], i % 4 === 0 ? capstone : sandstone, yaw);
    stone.panel(radial(railRadius - .13, angle, .19), [1.12, .24, .33], shadedStone, yaw);
    stone.panel(radial(railRadius - .13, angle, .89), [1.135, .15, .36], capstone, yaw);
    if (i % 2 === 0) {
      stone.panel(radial(railRadius - .13, angle, .56), [.25, .69, .32], sandstone, yaw);
      stone.panel(radial(railRadius - .13, angle, 1.01), [.33, .1, .41], shadedStone, yaw);
    } else {
      stone.panel(radial(railRadius - .14, angle, .54), [.15, .62, .19], sandstone, yaw - Math.PI / 4);
    }
    if (i % 4 === 1 || i % 7 === 2) {
      stone.fragment(radial(railRadius + .34, angle, .11), [.34, .17, .27], olive, yaw);
    }
  }
  // The maintenance structure remains inside the existing closed ring.
  for(let i=0;i<16;i++){
    if (maintenanceGateSegments.has(i)) continue;
    const a=i*turn/16,yaw=Math.PI/2-a;
    stone.panel(radial(5.04,a,.095),[1.81,.16,.64],i%3?shadedStone:'#879c98',yaw);
    stone.panel(radial(4.97,a,.30),[1.74,.25,.50],i%2?copper:'#65756c',yaw);
    stone.panel(radial(5.16,a,.48),[1.80,.11,.55],capstone,yaw);
    for(let j=0;j<3;j++)stone.panel(radial(5.23,a+(j-1)*.07,.33),[.095,.08,.075],'#af9b75',yaw);
    if(i%4===0){
      const postA=radial(4.66,a,.62),postB=radial(4.66,a,2.11);
      stone.branch(postA,postB,.075,.075,darkBark,5);
      stone.branch(radial(4.66,a-.17,.62),postB,.047,.047,lightBark,5);
      stone.panel(radial(4.66,a,1.17),[.88,.14,.40],lightBark,yaw);
    }
    stone.panel(radial(5.70,a+.09,.978),[.50,.018,.22],'#d8e5db',yaw);
  }
  stone.finish(owner, 'sky-city-root-vault-rail');
}

function buildCourtThresholds(owner: Group) {
  const group = new Group();
  group.name = 'sky-city-tree-court-entry-thresholds';
  const geometry = new BoxGeometry(1.66, .08, .72);
  const material = new MeshLambertMaterial({ color: '#b6b69d' });
  for (const [gate, angle] of courtGateAngles.entries()) {
    const yaw = Math.PI / 2 - angle;
    for (const [index, radius] of [7.8, 7.1, 6.4, 5.85].entries()) {
      const mesh = new Mesh(geometry, material);
      mesh.name = `sky-city-tree-court-gate-${gate + 1}-paver-${index + 1}`;
      mesh.position.set(Math.cos(angle) * radius, .045, Math.sin(angle) * radius);
      mesh.rotation.y = yaw;
      group.add(mesh);
    }
  }
  owner.add(group);
}

const crownBoughs: readonly { shoulder: Point; tip: Point; spread: number }[] = [
  { shoulder: [-.4, 8.5, .1], tip: [-5.5, 12.3, -3.2], spread: 2.6 },
  { shoulder: [.5, 9.8, -.4], tip: [4.8, 12.9, -4.4], spread: 2.4 },
  { shoulder: [1.1, 10.1, .1], tip: [6.2, 11.8, 2.5], spread: 2.45 },
  { shoulder: [.3, 10.2, .6], tip: [.3, 13.6, 5.3], spread: 2.5 },
  { shoulder: [-.3, 10.8, .8], tip: [-4.6, 14.2, 3.8], spread: 2.28 },
  { shoulder: [-.85, 11.4, -.1], tip: [-1.5, 15.7, -3], spread: 2.56 },
  { shoulder: [.4, 12, -.35], tip: [2, 16.6, -.55], spread: 2.35 },
  { shoulder: [-.2, 12.9, .1], tip: [-2.1, 16.85, 1.3], spread: 1.95 },
];

function buildTree(owner: Group,art:boolean) {
  const living = createSculpture();
  const leaves = createSculpture();
  const crown = new Group(); crown.name = 'sky-city-crown-opening-axis'; crown.position.y = 12;
  const roots = createSculpture();
  for (let i = 0; i < 8; i++) {
    const a = .18 + i * turn / 8;
    const foot = radial(7.4 - (i % 3) * .32, a, .02);
    const slope = radial(5.38, a + .11 * (i % 2 ? 1 : -1), .12);
    const shoulder = radial(3.84, a, 2.04 + (i % 3) * .22);
    const inner = radial(1.27, a - .27, 5.77 + i % 2 * .63);
    if(art){
      living.curvedBranch(foot,slope,.08,.35,lightBark,.025,a);
      living.curvedBranch(slope,shoulder,.40,.62,bark,.12,a);
      living.curvedBranch(shoulder,inner,.62,.97,i%2?bark:darkBark,.23,a);
    }else{
      living.branch(foot, slope, .08, .39, lightBark);
      living.branch(slope, shoulder, .45, .62, bark);
      living.branch(shoulder, inner, .62, .97, i % 2 ? bark : darkBark);
    }
    living.fragment(slope, [.46, .47, .42], bark, a);
    living.fragment(shoulder, [.61, .53, .6], darkBark, a);
    if(art)living.curvedBranch(inner,[-.44,9.63,.27],.97,1.1,bark,.20,a);
    else living.branch(inner, [-.44, 9.63, .27], .97, 1.1, bark);
    if(art){
      // Bark ridges follow the original buttress footprint; gates stay open.
      for(let rib=0;rib<3;rib++){
        const shift=(rib-1)*.025;
        living.branch(radial(6.92,a+shift,.08),radial(5.38,a+.11*(i%2?1:-1)+shift,.21),.045,.07,rib===1?lightBark:darkBark,5);
        living.branch(radial(5.38,a+.11*(i%2?1:-1)+shift,.21),radial(3.84,a+shift,2.04+(i%3)*.22),.07,.10,rib===1?lightBark:darkBark,5);
      }
    }

    const hanging = radial(2.81 + i % 3 * .24, a - .18, -2.75 - i % 2 * .47);
    const strand = radial(1.85 + i % 2 * .31, a + .13, -5.3 - i % 3 * .44);
    living.branch(slope, hanging, .25, .19, darkBark);
    living.branch(hanging, strand, .19, .045, lightBark);
    roots.branch(hanging, strand, .035, .008, '#9fdac2', 5);
    living.branch(shoulder, radial(4.42, a + .19, .64), .16, .06, lightBark, 5);
    living.fragment(radial(6.64 - i % 2 * .14, a + .09, .14), [.52, .30, .39], lichen, a);
  }
  living.branch([-.44, 9.63, .27], [.14, 13.25, .23], 1.29, .70, darkBark, 9);
  living.fragment([-.34, 9.85, .22], [1.41, 1.92, 1.28], bark, .25);
  for (const [index, { shoulder, tip, spread }] of crownBoughs.entries()) {
    const [x, y, z] = tip;
    const elbow: Point = [x * .66, Math.max(y - 1.2, shoulder[1]) - .37, z * .62];
    living.branch(shoulder, elbow, .67 - index * .035, .32, index % 2 ? lightBark : bark);
    living.branch(elbow, tip, .33, .12, lightBark);
    leaves.fragment([tip[0],tip[1]-12,tip[2]], [spread*(art?1.10:1), spread * .66*(art?.92:1), spread * .93*(art?1.10:1)], foliage[index % 4]!, index, true);
    for (let twig = 0; twig < 6; twig++) {
      const angle = twig * turn / 6 + index * .67;
      const end: Point = [x + Math.cos(angle) * spread * .86, y + Math.sin(twig * 2.4) * .83,
        z + Math.sin(angle) * spread * .78];
      const tuft = .76 + (twig + index * 2) % 5 * .13;
      if (twig % 2 === 0) living.branch(elbow, end, .12, .037, lightBark, 5);
      leaves.fragment([end[0],end[1]-12,end[2]], [tuft * (art?1.22:1.35), tuft*(art?.85:1), tuft * (art?1.18:1.30)], foliage[(twig + index * 2) % foliage.length]!, angle);
    }
  }
  living.finish(owner, 'sky-city-ancient-tree');
  if(art){
    const trunk=owner.getObjectByName('sky-city-ancient-tree') as Mesh<BufferGeometry,MeshLambertMaterial>;
    const grain=createSkyCitySurfaceGrain();grain.repeat.set(1,3);trunk.material.map=grain;
    const p=trunk.geometry.getAttribute('position'),c=trunk.geometry.getAttribute('color');
    // Mottled longitudinal bark along the existing surfaces, no new mesh or
    // collider. Dark lower grooves gradually transition to lighter wood.
    for(let i=0;i<p.count;i++){
      const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
      const a=Math.atan2(z,x),rib=.5+.5*Math.sin(a*31+y*.91+Math.sin(y*.62)*1.8);
      const weather=.5+.5*Math.sin(x*3.6+z*4.7+y*.73);
      const tint=.80+.22*rib+.12*weather;
      c.setXYZ(i,c.getX(i)*tint,c.getY(i)*tint,c.getZ(i)*tint);
    }
    c.needsUpdate=true;
  }
  leaves.finish(crown, 'sky-city-crown-leaves'); if(art)crown.add(buildSkyCrownArt(crownBoughs));owner.add(crown);
  const rootGlow = new Group(); rootGlow.name='sky-city-root-pulse'; roots.finish(rootGlow,'sky-city-root-vein');
  rootGlow.traverse(object=>{ if(object instanceof Mesh && object.material instanceof MeshLambertMaterial){
    object.material.emissive.set('#94dac3'); object.material.emissiveIntensity=.05;
  }}); owner.add(rootGlow);
  const petals = new Group(); petals.name='sky-city-falling-petals-reserved'; owner.add(petals);
  const petalCount=18;
  const petalBatch=new InstancedMesh(new IcosahedronGeometry(.12,0),new MeshLambertMaterial({color:'#e0a6ad'}),petalCount);
  petalBatch.name='sky-city-dream-falling-petals';petalBatch.instanceMatrix.setUsage(DynamicDrawUsage);
  petals.add(petalBatch);
  const petalTransform=new Object3D();
  function updatePetals(seconds:number){
    for(let i=0;i<petalCount;i++){
      const phase=((seconds*(.18+(i%5)*.012)+i/petalCount)%1+1)%1;
      const angle=i*2.399963229728653+seconds*(.18+(i%4)*.015);
      const radius=1.2+phase*5.4;
      petalTransform.position.set(Math.cos(angle)*radius,17.4-phase*7.4,Math.sin(angle)*radius);
      petalTransform.rotation.set(angle*.31,angle,seconds*.16+i*.23);
      const size=.65+(i%4)*.12;
      petalTransform.scale.set(size,1,size*.72);
      petalTransform.updateMatrix();petalBatch.setMatrixAt(i,petalTransform.matrix);
    }
    petalBatch.instanceMatrix.needsUpdate=true;petalBatch.computeBoundingSphere();
  }
  updatePetals(0);
  const warm = new PointLight('#efb578',9,15,2); warm.position.set(0,8,0); owner.add(warm);
  crown.scale.set(.69,.78,.69); petals.visible=false; warm.visible=false;
  return {crown,rootGlow,petals,warm,updatePetals};
}

function buildCrystal(owner: Group) {
  const crystal = new Group();
  crystal.name = 'sky-city-stardust-crystal';
  crystal.position.y = .18;
  owner.add(crystal);
  const inner = new Mesh(
    new OctahedronGeometry(1, 0).scale(1.42, 4.02, 1.37),
    new MeshStandardMaterial({
      color: '#43cdbd', emissive: '#389c93', emissiveIntensity: .60,
      metalness: .13, roughness: .26, flatShading: true,
    }),
  );
  const facets = new Color();
  const vertexColors: number[] = [];
  const bands = ['#d1fbe0', '#91efce', '#66bbbd', '#75a7b8', '#aff2cf', '#64cbb9', '#46899e', '#94e4d0'];
  const vertexCount = inner.geometry.getAttribute('position').count;
  for (let i = 0; i < vertexCount; i++) {
    facets.set(bands[Math.floor(i / 3) % bands.length]!);
    vertexColors.push(facets.r, facets.g, facets.b);
  }
  inner.geometry.setAttribute('color', new Float32BufferAttribute(vertexColors, 3));
  inner.material.vertexColors = true;
  inner.material.color.set('#ffffff');
  crystal.add(inner);
  const rind = new Mesh(
    new OctahedronGeometry(1, 0).scale(1.62, 4.36, 1.54),
    new MeshStandardMaterial({ color: '#a8f9db', emissive: '#43ac9e', emissiveIntensity: .35,
      transparent: true, opacity: .17, depthWrite: false, side: DoubleSide, roughness: .25 }),
  );
  crystal.add(rind);
  const smaller = createSculpture();
  for (const [angle, y, radius] of [[.7, -.5, 1.72], [2.78, .3, 1.69], [4.01, -1.4, 1.89], [5.2, 1.42, 1.31]] as const) {
    smaller.fragment(radial(radius, angle, y), [.25, .62, .27], angle > 4 ? '#8ce8c3' : '#5ccbbb', angle);
  }
  smaller.finish(crystal, 'sky-city-crystal-satellites');
  return crystal;
}

function buildGuardian(owner: Group) {
  const guardian = new Group();
  guardian.name = 'sky-city-guardian-with-nest';
  guardian.position.set(...guardianPoint);
  guardian.rotation.y = .43;
  const rock = createSculpture();
  const darkSlab = '#68776d', skin = '#a6ae9c', weathered = '#b7bfaa';
  const eye = '#50695d', seed = '#e8e0b5', nest = '#87734c';
  for (const side of [-1, 1]) {
    const x = side * .34;
    rock.panel([x, .15, .12], [.48, .29, .71], darkSlab, side * .08);
    rock.fragment([x, .77, -.06], [.27, .64, .30], skin, side * .3, true);
    rock.panel([x, .57, .17], [.30, .37, .17], weathered, side * .12);
    rock.fragment([x, 1.07, .06], [.28, .26, .26], darkSlab, .35, true);
    const shoulder: Point = [side * .85, 2.05, 0];
    const arm: Point = [side * 1.07, 1.48, .08 + side * .12];
    const hand: Point = [side * .92, 1.14, .36 + side * .16];
    rock.fragment(shoulder, [.38, .33, .35], weathered, .55, true);
    rock.branch(shoulder, arm, .22, .17, skin, 5);
    rock.fragment(arm, [.20, .22, .18], darkSlab, .31);
    rock.branch(arm, hand, .18, .14, weathered, 5);
    rock.panel(hand, [.21, .24, .19], skin, side * .12);
  }
  rock.fragment([0, 1.83, -.02], [.76, .83, .42], skin, .21, true);
  rock.panel([0, 1.93, .35], [.72, .63, .19], weathered);
  rock.panel([0, 1.96, .46], [.345, .28, .041], darkSlab);
  rock.panel([0, 1.96, .49], [.19, .13, .039], copper);
  rock.fragment([0, 2.74, .005], [.47, .45, .42], weathered, .08, true);
  rock.panel([0, 2.71, .34], [.58, .25, .12], darkSlab);
  rock.panel([-.15, 2.73, .407], [.135, .068, .027], eye);
  rock.panel([.15, 2.73, .407], [.135, .068, .027], eye);
  rock.panel([0, 2.53, .32], [.22, .037, .065], skin);
  for (const [x, y, z, yaw] of [[-.63, 1.71, .25, 1], [.49, 1.54, .23, 3], [-.3, .17, .41, .7], [.2, 2.97, -.11, 2]] as const) {
    rock.fragment([x, y, z], [.18, .08, .17], olive, yaw);
  }
  for (let i = 0; i < 12; i++) {
    const angle = i * turn / 12;
    const adjacent = angle + .65;
    const nestPoint = (a: number, radius: number, y: number): Point =>
      [.91 + Math.cos(a) * radius, y, Math.sin(a) * radius];
    rock.branch(nestPoint(angle, .24, 2.37), nestPoint(adjacent, .24, 2.34),
      .032, .027, i % 2 ? nest : copper, 5);
    rock.branch(nestPoint(angle, .13, 2.29), nestPoint(adjacent, .22, 2.39), .030, .021, nest, 5);
  }
  rock.fragment([.88, 2.36, .025], [.055, .089, .054], seed, -.22);
  rock.fragment([1.00, 2.36, -.05], [.057, .079, .056], '#b1d3bd', .35);
  rock.finish(guardian, 'sky-city-guardian-stonework');
  // The flower stays in the same hand in the empty city; later animation
  // can move this attachment point without creating a second statue.
  const flower=new Group(); flower.name='sky-city-guardian-flower-hand'; flower.position.set(.94,1.16,.60);
  const stem=new Mesh(new CylinderGeometry(.018,.024,.37,5),new MeshLambertMaterial({color:'#648658'}));
  stem.position.y=.15; flower.add(stem);
  const petalMaterial=new MeshLambertMaterial({color:'#efd6a4'});
  for(let i=0;i<5;i++){
    const petal=new Mesh(new IcosahedronGeometry(.085,0),petalMaterial);
    petal.position.set(Math.cos(i*turn/5)*.075,.35,Math.sin(i*turn/5)*.075);flower.add(petal);
  }
  guardian.add(flower); owner.add(guardian);
  guardian.userData.patrolRoute=[[10,0,8],[13,0,8],[15,0,1],[10,0,-4]];
  return { guardian, flower };
}

/** Standalone tree, suspended crystal and guardian for the modelled sky city. */
export function buildSkyCityTree(art=true) {
  const group = new Group();
  group.name = 'sky-city-tree-court';
  buildRing(group);
  buildCourtThresholds(group);
  const inscription=skyCityInscribedPlate('T-03',1.12,.38);inscription.position.set(0,.74,railRadius+.19);group.add(inscription);
  const tree = buildTree(group,art);
  const { guardian, flower } = buildGuardian(group);
  const flowerHome = flower.position.clone();
  for(const [i,point]of watchPoints.entries()){
    const watcher=guardian.clone(true);watcher.name=i===2?'sky-city-arrival-sentinel':'sky-city-star-terrace-guard-'+i;
    watcher.position.set(...point);watcher.rotation.y=i===2?0:Math.PI;
    watcher.getObjectByName('sky-city-guardian-flower-hand')?.removeFromParent();
    watcher.userData.patrolRoute=[];group.add(watcher);
  }
  const crystal = buildCrystal(group);
  const crystalMaterials:MeshStandardMaterial[]=[];
  crystal.traverse(object=>{if(object instanceof Mesh&&object.material instanceof MeshStandardMaterial)crystalMaterials.push(object.material)});
  let dream=false;
  function setDreamPresentation(active:boolean){
    dream=active;
    tree.crown.scale.set(active?1:.69,active?1:.78,active?1:.69);
    tree.petals.visible=active;tree.warm.visible=active;
    crystalMaterials.forEach(m=>m.emissiveIntensity=active?.60:.14);
    if(!active){crystal.rotation.y=0;crystal.position.y=.18;flower.position.copy(flowerHome);flower.rotation.set(0,0,0);
      tree.rootGlow.traverse(object=>{if(object instanceof Mesh&&object.material instanceof MeshLambertMaterial)object.material.emissiveIntensity=.05});}
  }
  setDreamPresentation(false);

  const ringWalls = Array.from({ length: 32 }, (_, index) => {
    const angle = index / 32 * turn;
    const next = (index + 1) / 32 * turn;
    return {
      ax: Math.cos(angle) * railRadius, az: Math.sin(angle) * railRadius,
      bx: Math.cos(next) * railRadius, bz: Math.sin(next) * railRadius,
    };
  }).filter((_, index) => !courtGateSegments.has(index));
  const maintenanceWalls = Array.from({ length: 16 }, (_, index) => {
    const angle = index / 16 * turn;
    const next = (index + 1) / 16 * turn;
    const radius = 5.04;
    return {
      ax: Math.cos(angle) * radius, az: Math.sin(angle) * radius,
      bx: Math.cos(next) * radius, bz: Math.sin(next) * radius,
    };
  // The shelf corners create a half-segment of capsule clearance on either
  // side of each omitted shelf; include those shoulders in the collision gap.
  }).filter((_, index) => ![4, 5, 12, 13].includes(index));
  const buttressRoots = Array.from({ length: 8 }, (_, index) => {
    const angle = .18 + index * turn / 8;
    const slopeAngle = angle + .11 * (index % 2 ? 1 : -1);
    return {
      ax: Math.cos(angle) * (7.4 - (index % 3) * .32),
      az: Math.sin(angle) * (7.4 - (index % 3) * .32),
      bx: Math.cos(slopeAngle) * 5.38,
      bz: Math.sin(slopeAngle) * 5.38,
    };
  });

  function segmentDistance(x: number, z: number, segment: { ax: number; az: number; bx: number; bz: number }) {
    const dx = segment.bx - segment.ax, dz = segment.bz - segment.az;
    const lengthSquared = dx * dx + dz * dz;
    const t = Math.max(0, Math.min(1, ((x - segment.ax) * dx + (z - segment.az) * dz) / lengthSquared));
    return Math.hypot(x - segment.ax - t * dx, z - segment.az - t * dz);
  }

  return {
    group, guardian, setDreamPresentation,
    update(seconds: number) {
      if(!dream)return;
      crystal.rotation.y = seconds * .36;
      crystal.position.y = .18 + Math.sin(seconds * 1.07) * .15;
      tree.updatePetals(seconds);
      // In the dream, the stone guardian offers the single existing flower
      // forward and returns it to its hand. This is presentation-only: the
      // statue, collision footprint and flower geometry never change.
      const offerPhase = ((seconds * .22) % 1 + 1) % 1;
      const offer = offerPhase < .5 ? offerPhase * 2 : (1 - offerPhase) * 2;
      const easedOffer = offer * offer * (3 - 2 * offer);
      flower.position.set(flowerHome.x, flowerHome.y + .22 * easedOffer, flowerHome.z + .58 * easedOffer);
      flower.rotation.x = -.18 * easedOffer;
      crystalMaterials.forEach(m=>m.emissiveIntensity=.46+Math.sin(seconds*1.5)*.14);
      tree.rootGlow.traverse(object=>{if(object instanceof Mesh&&object.material instanceof MeshLambertMaterial)
        object.material.emissiveIntensity=.30+Math.sin(seconds*1.5)*.15});
    },
    blocked(x: number, z: number, feet: number, radius: number) {
      if (![x, z, feet, radius].every(Number.isFinite) || radius < 0) return true;
      const bodyTop = feet + 1.8;
      if (feet >= 2.2 || bodyTop <= 0) return false;
      const againstOuterRing = feet < 1.16 && ringWalls.some(wall => segmentDistance(x, z, wall) < radius + .32);
      const againstMaintenanceRail = bodyTop > .1 && maintenanceWalls.some(wall => segmentDistance(x, z, wall) < radius + .28);
      const againstRoot = bodyTop > .02 && buttressRoots.some(root => segmentDistance(x, z, root) < radius + .43);
      const atTrunk = Math.hypot(x, z) < radius + 1.3;
      const atGuardian = feet < 3.2 && feet > -1.8 &&
        [guardianPoint,...watchPoints].some(point=>Math.hypot(x-point[0],z-point[2]) < .95 + radius);
      return againstOuterRing || againstMaintenanceRail || againstRoot || atTrunk || atGuardian;
    },
  };
}
