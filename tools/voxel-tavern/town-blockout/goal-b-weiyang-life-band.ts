import {
  BoxGeometry, CylinderGeometry, DodecahedronGeometry, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, TorusGeometry,
  type BufferGeometry, type Material,
} from 'three';

import {createSkyCitySurfaceGrain} from './sky-city-surface-grain';
import {roomRect,localBoxRect,type WeiyangStaticRoom} from '../../../src/shared/weiyang-static-room-support';

export type GoalBWeiyangLifeBandAnchor = Readonly<{ east: number; north: number; height: number }>;
export type GoalBWeiyangLifeBandOptions = Readonly<{
  /** World/map point at the life-band mouth; defaults to the 80 m ring's east outer edge. */
  attach?: GoalBWeiyangLifeBandAnchor;
  /** Y rotation from local +Z into the connecting corridor direction. */
  yaw?: number;
}>;
export type GoalBWeiyangLifeBandRoomId =
  | 'observation' | 'berth' | 'dining' | 'medical' | 'hydroponics' | 'cargo' | 'engine'
  | 'airlock' | 'escape' | 'cold-storage' | 'corridor' | 'memorial' | 'antenna-watch';

const corridorWidth = 4;
const corridorLength = 52;
const portalOverlap = 2;
const corridorHalf = corridorWidth / 2;
const roomWidth = 6.2;
const roomDepth = 6.2;
const roomInnerX = corridorHalf;
const roomOuterX = roomInnerX + roomWidth;
const roomDoorWidth = 2.2;
const roomHeight = 3.6;
const wallThickness = .16;
const roomStep = 7;
const roomCenters = Array.from({ length: 7 }, (_, index) => 3.5 + index * roomStep);
const palette = Object.freeze({
  hull: 0x374553, brass: 0xb39a72, cool: 0x9bcdd9, dark: 0x202a31, warm: 0x796b59, foliage: 0x718b64,
});
const roomSpec: readonly Readonly<{ id: GoalBWeiyangLifeBandRoomId; label: string; side: -1 | 1; index: number }>[] = [
  { id: 'observation', label: '观测', side: 1, index: 0 },
  { id: 'berth', label: '铺位', side: -1, index: 0 },
  { id: 'dining', label: '餐舱', side: 1, index: 1 },
  { id: 'medical', label: '医疗', side: -1, index: 1 },
  { id: 'hydroponics', label: '水培', side: 1, index: 2 },
  { id: 'cargo', label: '货舱', side: -1, index: 2 },
  { id: 'engine', label: '轮机层', side: 1, index: 3 },
  { id: 'airlock', label: '气闸', side: -1, index: 3 },
  { id: 'escape', label: '逃生排', side: 1, index: 4 },
  { id: 'cold-storage', label: '冷冻', side: -1, index: 4 },
  { id: 'corridor', label: '走廊', side: 1, index: 5 },
  { id: 'memorial', label: '纪念', side: -1, index: 5 },
  { id: 'antenna-watch', label: '外天线远观', side: 1, index: 6 },
];

type LocalBox = Readonly<{ x: number; z: number; halfX: number; halfZ: number; bottom: number; top: number }>;

function circleHitsBox(x: number, z: number, radius: number, box: LocalBox) {
  const dx = Math.max(Math.abs(x - box.x) - box.halfX, 0);
  const dz = Math.max(Math.abs(z - box.z) - box.halfZ, 0);
  return dx * dx + dz * dz <= radius * radius;
}

/**
 * R2 life-band geometry candidate. The 4 m spine starts at the east mouth of
 * the 80 m ring and ends at a real return/continuation portal; all thirteen
 * named spaces branch from it. It owns only local geometry and support queries.
 */
export function createGoalBWeiyangLifeBand(options: GoalBWeiyangLifeBandOptions = {}) {
  const attach = options.attach ?? { east: 296, north: 256, height: 0 };
  const yaw = options.yaw ?? Math.PI / 2;
  if (![attach.east, attach.north, attach.height, yaw].every(Number.isFinite)) {
    throw new RangeError('Life-band attachment and yaw must be finite');
  }

  const group = new Group();
  group.name = 'goal-b-weiyang-life-band';
  group.position.set(attach.east, attach.height, -attach.north);
  group.rotation.y = yaw;

  const hull = new MeshStandardMaterial({ color: palette.hull, roughness: .84, metalness: .2 });
  const trim = new MeshStandardMaterial({ color: palette.brass, roughness: .68, metalness: .35 });
  // The cyan strips are emissive mesh batches rather than dozens of point
  // lights: lift room readability without adding a per-fixture lighting cost.
  const cool = new MeshStandardMaterial({ color: palette.cool, emissive: 0x34717b, emissiveIntensity: .78, roughness: .62 });
  const dark = new MeshStandardMaterial({ color: palette.dark, roughness: .9, metalness: .12 });
  const warm = new MeshStandardMaterial({ color: palette.warm, roughness: .94 });
  const panel = new MeshStandardMaterial({color:0x62747f,roughness:.86,metalness:.12});
  const panelInset = new MeshStandardMaterial({color:0x485b65,roughness:.92,metalness:.08});
  const foliage = new MeshStandardMaterial({ color: palette.foliage, roughness: 1, flatShading: true });
  // Reuse the existing neutral pixel-grain generator from the sky district;
  // material colours remain ship-specific. One owned texture per life band.
  const grain=createSkyCitySurfaceGrain();grain.name='weiyang-shared-pixel-grain';
  for(const mat of [trim,warm,panel,panelInset])mat.map=grain;
  const materials = new Set<Material>([hull, trim, cool, dark, warm, foliage, panel, panelInset]);
  const boxGeometry = new BoxGeometry(1, 1, 1);
  const portholeGeometry = new TorusGeometry(.6, .08, 6, 16);
  const plateGeometry = new CylinderGeometry(.18, .18, .035, 10);
  const breadGeometry = new DodecahedronGeometry(.1, 0);
  const leafGeometry = new DodecahedronGeometry(.18, 0);
  const cupGeometry = new CylinderGeometry(.07, .064, .18, 10);
  const cupHandleGeometry = new TorusGeometry(.055, .014, 6, 10);
  const geometries = new Set<BufferGeometry>([
    boxGeometry, portholeGeometry, plateGeometry, breadGeometry, leafGeometry, cupGeometry, cupHandleGeometry,
  ]);
  const collisions: LocalBox[] = [];
  let disposed = false;

  const box = (parent: Group, name: string, material: Material, x: number, y: number, z: number,
    sx: number, sy: number, sz: number, collision = false) => {
    const mesh = new Mesh(boxGeometry, material);
    mesh.name = name;
    mesh.position.set(x, y, z);
    mesh.scale.set(sx, sy, sz);
    parent.add(mesh);
    if (collision) collisions.push({
      x: x + (parent === group ? 0 : parent.position.x),
      z: z + (parent === group ? 0 : parent.position.z),
      halfX: sx / 2, halfZ: sz / 2, bottom: y - sy / 2, top: y + sy / 2,
    });
    return mesh;
  };

  function wall(parent: Group, name: string, x: number, z: number, sx: number, sz: number) {
    box(parent, name, hull, x, roomHeight / 2, z, sx, roomHeight, sz, true);
  }

  // One continuous 4 m spine; the east-facing terminal portal is reserved as a
  // real host connection/return, not a painted arrow or a teleport surface.
  box(group, 'life-band-main-corridor-floor', dark, 0, -.08, corridorLength / 2,
    corridorWidth, .16, corridorLength + portalOverlap * 2);
  box(group, 'life-band-main-corridor-ceiling', hull, 0, roomHeight + .08, corridorLength / 2,
    corridorWidth + wallThickness * 2, .16, corridorLength + portalOverlap * 2);
  // Two service raceways and a repeated shallow cross-rib break up the long
  // ceiling plane without lowering the 3.6 m clear interior or changing physics.
  for (const side of [-1, 1] as const) {
    box(group, `life-band-ceiling-raceway-${side < 0 ? 'port' : 'starboard'}`, trim,
      side * 1.58, 3.38, corridorLength / 2, .14, .13, corridorLength);
  }
  roomCenters.forEach((center, index) => {
    box(group, `life-band-ceiling-cross-rib-${index + 1}`, hull, 0, 3.32, center,
      corridorWidth, .12, .16);
    box(group, `life-band-ceiling-cross-rib-light-${index + 1}`, cool, 0, 3.23, center,
      .72, .035, .07);
  });
  const doorHalf = 1.5;
  for (const side of [-1, 1] as const) {
    const x = side * (corridorHalf + wallThickness / 2);
    // Room doors interrupt this wall; all remaining lengths stay solid and collidable.
    const openings = roomSpec.filter(room => room.side === side).map(room => {
      const center = roomCenters[room.index]!;
      return [center - roomDoorWidth / 2, center + roomDoorWidth / 2] as const;
    }).sort((left, right) => left[0] - right[0]);
    let start = -portalOverlap;
    for (const [openingStart, openingEnd] of openings) {
      if (openingStart > start) wall(group, 'life-band-corridor-side-bulkhead', x,
        (start + openingStart) / 2, wallThickness, openingStart - start);
      box(group, 'life-band-corridor-door-header', trim, x, (roomHeight + 2.4) / 2,
        (openingStart + openingEnd) / 2, wallThickness, roomHeight - 2.4, roomDoorWidth, true);
      start = openingEnd;
    }
    if (start < corridorLength + portalOverlap) wall(group, 'life-band-corridor-side-bulkhead', x,
      (start + corridorLength + portalOverlap) / 2, wallThickness, corridorLength + portalOverlap - start);
  }
  // Until a real adjoining module is authorized, the far connector is a
  // visible pressure bulkhead. Its return anchor remains on this side.
  for (const [x, sx] of [[-(corridorHalf + wallThickness / 2), .9], [corridorHalf + wallThickness / 2, .9]] as const) {
    box(group, 'life-band-entry-return-jamb', trim, x, roomHeight / 2, -portalOverlap, sx, roomHeight, wallThickness, true);
    box(group, 'life-band-far-return-jamb', trim, x, roomHeight / 2, corridorLength + portalOverlap, sx, roomHeight, wallThickness, true);
  }
  for (const z of [-portalOverlap, corridorLength + portalOverlap]) {
    box(group, 'life-band-portal-header', trim, 0, (roomHeight + 2.4) / 2, z,
      corridorWidth, roomHeight - 2.4, wallThickness, true);
  }

  box(group,'life-band-far-locked-pressure-leaf',hull,0,1.2,corridorLength+portalOverlap-.12,3.8,2.4,.18,true);
  box(group,'life-band-far-pressure-door-seam',dark,0,1.2,corridorLength+portalOverlap-.225,.05,2.37,.04);
  for(const s of [-1,1]){
    box(group,'life-band-far-pressure-door-reinforcement',trim,s*1.22,1.17,corridorLength+portalOverlap-.23,.11,2.14,.075);
    box(group,'life-band-far-pressure-door-status',cool,s*.23,1.42,corridorLength+portalOverlap-.25,.12,.10,.05);
  }
  // Modular recessed deck strips communicate scale and navigation.
  const deckInsets=new InstancedMesh(boxGeometry,panelInset,26),deckMarkers=new InstancedMesh(boxGeometry,trim,52);
  deckInsets.name='life-band-static-floor-insets';deckMarkers.name='life-band-static-floor-markers';
  for(let i=0;i<26;i++){
    const z=1+i*2;
    deckInsets.setMatrixAt(i,new Matrix4().makeScale(1.18,.018,1.94).setPosition(0,.009,z));
    for(const [j,s] of [-1,1].entries())deckMarkers.setMatrixAt(i*2+j,new Matrix4().makeScale(.065,.018,.38).setPosition(s*1.63,.009,z));
  }
  for(const batch of [deckInsets,deckMarkers]){batch.instanceMatrix.needsUpdate=true;batch.computeBoundingSphere();batch.userData={visualOnly:true,interactive:false,collisionAuthority:false};group.add(batch);}

  for (const spec of roomSpec) {
    const room = new Group();
    room.name = `weiyang-life-room-${spec.id}`;
    const cx = spec.side * (roomInnerX + roomWidth / 2);
    const cz = roomCenters[spec.index]!;
    room.position.set(cx, 0, cz);
    group.add(room);
    box(room, `life-${spec.id}-floor`, dark, 0, -.08, 0, roomWidth, .16, roomDepth);
    box(room, `life-${spec.id}-ceiling`, hull, 0, roomHeight + .08, 0, roomWidth, .16, roomDepth);
    // Inner side includes a 2.2 m door to the 4 m spine; outer and end walls close the room.
    const innerX = -spec.side * roomWidth / 2;
    const half = roomDepth / 2;
    const sideSegmentLength = half - roomDoorWidth / 2;
    for (const [z, length] of [[-(half + roomDoorWidth / 2) / 2, sideSegmentLength],
      [(half + roomDoorWidth / 2) / 2, sideSegmentLength]] as const) {
      wall(room, `life-${spec.id}-inner-wall`, innerX, z, wallThickness, length);
    }
    box(room, `life-${spec.id}-door-header`, trim, innerX, (roomHeight + 2.4) / 2, 0,
      wallThickness, roomHeight - 2.4, roomDoorWidth, true);
    // Distinct machine-finished threshold rails make each branch readable from
    // the spine without narrowing its authored 2.2 m opening or adding blockers.
    box(room, `life-${spec.id}-door-frame-left`, trim, innerX, 1.2, -1.13, .08, 2.4, .12);
    box(room, `life-${spec.id}-door-frame-right`, trim, innerX, 1.2, 1.13, .08, 2.4, .12);
    box(room, `life-${spec.id}-door-status-glass`, cool, innerX, 2.52, 0, .06, .10, .62);
    wall(room, `life-${spec.id}-outer-wall`, -innerX, 0, wallThickness, roomDepth);
    wall(room, `life-${spec.id}-end-wall`, 0, -half, roomWidth, wallThickness);
    wall(room, `life-${spec.id}-end-wall`, 0, half, roomWidth, wallThickness);
    box(room, `life-${spec.id}-nameplate`, trim, 0, 2.63, innerX + spec.side * .14,
      1.12, .18, .08);
    box(room, `life-${spec.id}-label-light`, cool, 0, 2.43, innerX + spec.side * .14,
      .72, .045, .045);

    const add = (name: string, material: Material, x: number, y: number, z: number,
      sx: number, sy: number, sz: number, solid = true) =>
      box(room, `life-${spec.id}-${name}`, material, x, y, z, sx, sy, sz, solid);
    // Fine metal-panel vocabulary shared by the thirteen rooms. Relief is
    // shallow, attached to existing walls, and stays outside the walkable core.
    const staticPanels=new Map<Material,Matrix4[]>();
    const panelPart=(material:Material,x:number,y:number,z:number,sx:number,sy:number,sz:number)=>{
      const matrix=new Matrix4().makeScale(sx,sy,sz);matrix.setPosition(x,y,z);
      const batch=staticPanels.get(material)??[];batch.push(matrix);staticPanels.set(material,batch);
    };
    const outer=spec.side*(roomWidth/2-wallThickness/2);
    for(const z of [-2.06,2.06]){
      panelPart(panelInset,outer-spec.side*.025,1.63,z,.045,1.98,1.56);
      panelPart(panel,outer-spec.side*.051,1.63,z,.018,1.79,1.39);
      for(const yy of [.77,2.49])for(const zz of [z-.65,z+.65])
        panelPart(trim,outer-spec.side*.066,yy,zz,.025,.055,.055);
    }
    for(const side of [-1,1]){
      const z=side*(half-wallThickness/2-.018);
      for(const xx of [-1.86,0,1.86]){
        panelPart(panelInset,xx,1.55,z,1.68,1.88,.035);
        panelPart(panel,xx,1.55,z-side*.025,1.52,1.70,.016);
        for(const dx of [-.70,.70])for(const yy of [.76,2.34])
          panelPart(trim,xx+dx,yy,z-side*.040,.045,.045,.020);
      }
      panelPart(trim,0,3.20,side*2.65,5.7,.09,.13);
    }
    for(const x of [-1.35,1.35])
      panelPart(cool,x,3.39,0,.28,.055,2.45);
    const panelGroup=new Group();panelGroup.name='life-'+spec.id+'-static-panel-detail';
    panelGroup.userData={visualOnly:true,interactive:false,collisionAuthority:false,prototype:'weiyang-life-band-bulkhead-relief'};
    let batchIndex=0;
    for(const [material,matrices] of staticPanels){
      const batch=new InstancedMesh(boxGeometry,material,matrices.length);batch.name='life-'+spec.id+'-panel-batch-'+batchIndex++;
      matrices.forEach((matrix,i)=>batch.setMatrixAt(i,matrix));batch.instanceMatrix.needsUpdate=true;batch.computeBoundingSphere();panelGroup.add(batch);
    }
    room.add(panelGroup);
    // Each compartment gets at least one distinct, visible functional fixture.
    switch (spec.id) {
      case 'observation': {
        const porthole = new Mesh(portholeGeometry, trim);
        porthole.name = 'life-observation-view-port-ring';
        porthole.position.set(spec.side * 2.96, 2.05, 0);
        porthole.rotation.y = Math.PI / 2;
        room.add(porthole);
        add('star-chart-console', hull, 0, .62, 1.45, 2.1, 1.22, .7);
        add('horizon-window-glass', cool, spec.side * 2.86, 2.04, 0, .035, 1.08, 1.08, false);
        break;
      }
      case 'berth':
        add('bunk-frame', trim, spec.side * 1.05, .82, .05, 1.25, 1.45, 2.6);
        add('bunk-mattress', warm, spec.side * 1.05, 1.55, .05, 1.18, .18, 2.45);
        add('personal-locker', hull, -spec.side * 1.7, 1.02, 1.75, .78, 1.9, .82);
        // Shared primitive furniture, restyled as blue-grey hull / aged brass.
        // Relief stays within the existing furniture footprints.
        add('bunk-pillow', cool, spec.side * 1.05, 1.69, -.82, .83, .10, .43, false);
        add('bunk-folded-blanket', warm, spec.side * 1.05, 1.68, .72, 1.09, .07, .86, false);
        for (const z of [-.98, .98]) add('bunk-frame-stile', hull, spec.side * 1.05, .68, z, 1.26, .14, .12, false);
        add('locker-door-recess', dark, -spec.side * 1.7, 1.10, 1.325, .66, 1.55, .025, false);
        add('locker-handle', trim, -spec.side * 1.7 + .21, 1.03, 1.29, .07, .24, .045, false);
        add('bunk-reading-light', cool, spec.side * 2.68, 2.31, -.82, .10, .18, .42, false);
        break;
      case 'dining': {
        add('mess-table', warm, 0, .78, 1.55, 2.35, .14, 1.35);
        for (const x of [-1.35, 1.35]) add('mess-seat', trim, x, .48, 1.55, .48, .82, .48);
        add('meal-cabinet', hull, -spec.side * 2.1, 1.05, 1.82, .72, 2.0, .72);
        const tableSetting = new Group();
        tableSetting.name = 'life-dining-table-setting';
        tableSetting.userData = { visualOnly: true, interactive: false, mealAuthority: false };
        tableSetting.position.set(0, .85, 1.55);
        room.add(tableSetting);
        box(tableSetting, 'life-dining-serving-tray', dark, 0, .025, 0, .86, .04, .56);
        const prop = (name: string, geometry: BufferGeometry, material: Material,
          x: number, y: number, z: number, sx = 1, sy = 1, sz = 1) => {
          const mesh = new Mesh(geometry, material);
          mesh.name = name;
          mesh.position.set(x, y, z);
          mesh.scale.set(sx, sy, sz);
          tableSetting.add(mesh);
          return mesh;
        };
        prop('life-dining-plate', plateGeometry, warm, -.19, .052, -.025);
        prop('life-dining-bread', breadGeometry, warm, -.19, .102, -.025, 1.15, .58, .82);
        prop('life-dining-cup', cupGeometry, trim, .22, .125, -.035);
        prop('life-dining-cup-handle', cupHandleGeometry, trim, .303, .13, -.035);
        box(tableSetting, 'life-dining-cutlery', trim, .22, .052, .19, .30, .012, .035);
        break;
      }
      case 'medical':
        add('medical-cot', warm, spec.side * 1.15, .62, .18, 1.2, .82, 2.55);
        add('medical-supply-cabinet', hull, -spec.side * 1.8, 1.1, 1.8, .82, 2.0, .72);
        add('medical-monitor', cool, -spec.side * 1.8, 2.38, 1.8, .74, .5, .12, false);
        add('medical-mattress', cool, spec.side * 1.15, 1.07, .18, 1.10, .10, 2.40, false);
        add('medical-pillow', warm, spec.side * 1.15, 1.17, -.64, .86, .12, .46, false);
        for (const y of [.53, 1.10, 1.67]) {
          add('medical-cabinet-drawer', dark, -spec.side * 1.8, y, 1.43, .70, .44, .025, false);
          add('medical-drawer-pull', trim, -spec.side * 1.8, y + .10, 1.405, .27, .055, .035, false);
        }
        add('medical-monitor-housing', dark, -spec.side * 1.8, 2.38, 1.89, .82, .59, .12, false);
        for (let i=0;i<5;i++) add('medical-monitor-trace', trim, -spec.side * 1.8 + (i-2)*.105, 2.35+(i%2)*.08, 1.732, .075, .035, .018, false);
        break;
      case 'hydroponics':
        for (const z of [-1.65, 0, 1.65]) {
          add('hydroponic-grow-tray', hull, spec.side * 1.7, .46, z, 1.0, .7, 1.35);
          add('hydroponic-canopy', cool, spec.side * 1.7, 1.92, z, .9, .08, 1.15, false);
          add('hydroponic-stem', trim, spec.side * 1.7, 1.15, z, .12, 1.15, .12, false);
          for (let leaf = 0; leaf < 3; leaf++) {
            const sprig = new Mesh(leafGeometry, foliage);
            sprig.name = `life-hydroponics-leaf-${Math.round(z * 10)}-${leaf}`;
            sprig.position.set(spec.side * 1.7 + (leaf - 1) * .19,
              1.48 + (leaf === 1 ? .13 : 0), z + (leaf % 2 ? .16 : -.16));
            sprig.scale.set(.82, .68, .78);
            sprig.userData = { visualOnly: true, support: false, collision: false, owner: 'goal-b-weiyang-life-band' };
            room.add(sprig);
          }
        }
        break;
      case 'cargo':
        for (const [crateIndex, [x, z]] of [[-1.72, -1.45], [-.65, 1.05], [1.35, 1.85]].entries()) {
          add('cargo-crate', warm, x, .58, z, 1.0, 1.16, 1.0);
          add('crate-band', trim, x, .58, z, 1.02, .12, 1.02, false);
          const detail = new Group();
          detail.name = `life-cargo-crate-detail-${crateIndex + 1}`;
          detail.userData = { visualOnly: true, interactive: false, cargoAuthority: false };
          detail.position.set(x, .58, z);
          room.add(detail);
          for (const cornerX of [-.45, .45]) for (const cornerZ of [-.45, .45]) {
            box(detail, `cargo-crate-corner-cap-${cornerX}-${cornerZ}`, trim,
              cornerX, 0, cornerZ, .075, .98, .075);
          }
          box(detail, 'cargo-crate-blank-stencil-plate', dark, 0, .10, -.525, .42, .24, .035);
          const bars = crateIndex + 1;
          for (let bar = 0; bar < bars; bar++) {
            box(detail, `cargo-crate-identification-bar-${bar + 1}`, trim,
              (bar - (bars - 1) / 2) * .075, .10, -.548, .025, .15, .012);
          }
        }
        break;
      case 'engine':
        add('engine-service-console', hull, 0, .72, 1.55, 2.0, 1.4, .72);
        add('engine-pressure-gauge', cool, 0, 1.85, 1.16, .72, .42, .12, false);
        add('engine-console-panel', dark, 0, 1.43, 1.55, 1.85, .055, .62, false);
        for (let i=0;i<5;i++) {
          add('engine-console-switch', trim, -.64+i*.32, 1.48, 1.52, .11, .055, .16, false);
          add('engine-console-indicator', cool, -.64+i*.32, 1.475, 1.72, .13, .025, .075, false);
        }
        for(const x of [-.76,.76])for(const y of [.42,.67,.92])
          add('engine-console-vent', dark, x, y, 1.177, .33, .06, .025, false);
        for (const x of [-1.95, 1.95]) add('engine-pipe', trim, x, 2.4, .65, .16, .14, 3.7, false);
        break;
      case 'airlock':
        add('airlock-inner-door', dark, 0, 1.18, 2.72, 2.05, 2.36, .14);
        add('airlock-wheel', trim, 0, 1.26, 2.59, .48, .48, .12);
        add('airlock-pressure-gauge', cool, 1.75, 2.6, 2.62, .34, .16, .08, false);
        break;
      case 'escape':
        add('escape-pod-shell', hull, spec.side * 1.75, 1.2, 1.7, 1.1, 2.35, 2.35);
        add('escape-pod-hatch', trim, spec.side * 1.75, 1.18, .48, .82, 2.1, .12);
        add('escape-pod-status-light', cool, spec.side * .9, 2.55, .55, .13, .13, .1, false);
        for(const z of [.72,2.66]) {
          add('escape-pod-hull-rib', trim, spec.side * 1.75, 1.2, z, 1.12, 2.28, .10, false);
          add('escape-pod-rib-inset', hull, spec.side * 1.75, 1.20, z-.02, .94, 2.12, .12, false);
        }
        add('escape-pod-hatch-recess', dark, spec.side * 1.75, 1.18, .405, .68, 1.85, .04, false);
        add('escape-pod-hatch-grip', trim, spec.side * 1.75-.22, 1.15, .37, .09, .29, .05, false);
        add('escape-pod-hatch-indicator', cool, spec.side * 1.75, 2.03, .37, .28, .075, .045, false);
        break;
      case 'cold-storage':
        for (const z of [-1.55, 0, 1.55]) {
          const x = spec.side * 2.0;
          add('cryo-capsule', hull, x, 1.35, z, 1.1, 2.65, 1.15);
          add('cryo-view-panel', cool, x, 1.56, z - .58, .62, .72, .08, false);
          for(const dx of [-.45,.45]) add('cryo-frame-upright', trim, x+dx, 1.35, z-.575, .09, 2.48, .075, false);
          add('cryo-status-strip', dark, x, 2.35, z-.585, .64, .18, .065, false);
          for(let i=0;i<3;i++) add('cryo-status-cell', cool, x+(i-1)*.18, 2.35, z-.63, .08, .075, .025, false);
          for(const y of [.36,.52,.68]) add('cryo-vent-slot', dark, x, y, z-.585, .64, .065, .035, false);
        }
        break;
      case 'corridor':
        // This practical cross-passage maintains a second clear path back to the spine.
        add('cross-aisle-guide-left', trim, -2.5, .08, 0, .12, .16, 4.6, false);
        add('cross-aisle-guide-right', trim, 2.5, .08, 0, .12, .16, 4.6, false);
        add('cross-aisle-light', cool, 0, 3.15, 0, 2.2, .045, .15, false);
        break;
      case 'memorial':
        add('memorial-display-base', warm, 0, .54, 1.35, 2.2, 1.0, 1.2);
        add('memorial-frame', trim, 0, 2.1, 1.75, 2.2, 1.8, .16);
        add('memorial-unwritten-panel', dark, 0, 2.1, 1.64, 1.82, 1.42, .08);
        // Blank, non-authoritative keepsake recesses; no new story text or reward.
        for(const x of [-.66,0,.66]) {
          add('memorial-keepsake-plinth', trim, x, 1.08, 1.28, .39, .10, .40, false);
          add('memorial-keepsake', warm, x, 1.27, 1.28, .21, .28, .18, false);
          add('memorial-blank-label', trim, x, 1.06, 1.01, .31, .075, .035, false);
        }
        break;
      case 'antenna-watch':
        const antennaPort = new Mesh(portholeGeometry, trim);
        antennaPort.name = 'life-antenna-watch-port-ring';
        antennaPort.position.set(spec.side * 2.96, 2.05, 0);
        antennaPort.rotation.y = Math.PI / 2;
        room.add(antennaPort);
        add('antenna-view-glass', cool, spec.side * 2.86, 2.04, 0, .035, 1.08, 1.08, false);
        add('antenna-distant-array-silhouette', dark, 0, 1.02, 1.95, 2.0, 1.6, .14, false);
        add('antenna-tracking-console', hull, 0, .62, .95, 1.9, 1.15, .65);
        break;
    }
  }

  function toLocal(east: number, north: number) {
    const dx = east - attach.east;
    const dz = -(north - attach.north);
    return { x: dx * Math.cos(yaw) - dz * Math.sin(yaw), z: dx * Math.sin(yaw) + dz * Math.cos(yaw) };
  }

  function supportsPoint(x: number, z: number) {
    if (Math.abs(x) <= corridorHalf && z >= -portalOverlap && z <= corridorLength + portalOverlap) return true;
    return roomSpec.some(({ side, index }) => {
      const centerX = side * (roomInnerX + roomWidth / 2);
      const centerZ = roomCenters[index]!;
      return Math.abs(x - centerX) <= roomWidth / 2 && Math.abs(z - centerZ) <= roomDepth / 2;
    });
  }

  function floorHeightAt(east: number, north: number) {
    if (disposed || !Number.isFinite(east) || !Number.isFinite(north)) return undefined;
    const point = toLocal(east, north);
    return supportsPoint(point.x, point.z) ? attach.height : undefined;
  }

  function isWalkable(east: number, north: number, radius = .28) {
    if (![east, north, radius].every(Number.isFinite) || radius < 0 || disposed) return false;
    const point = toLocal(east, north);
    // Eight perimeter samples ensure the capsule stays on the corridor/room union.
    for (let step = 0; step < 16; step++) {
      const angle = Math.PI * 2 * step / 16;
      if (!supportsPoint(point.x + Math.cos(angle) * radius, point.z + Math.sin(angle) * radius)) return false;
    }
    return !collisions.some(item => circleHitsBox(point.x, point.z, radius, item) && item.bottom < 1.8 && item.top > 0);
  }

  function blockedAt(east: number, north: number, feet = attach.height, radius = .28, bodyHeight = 1.8) {
    if (disposed || ![east, north, feet, radius, bodyHeight].every(Number.isFinite) || radius < 0 || bodyHeight < 1.8) return true;
    const point = toLocal(east, north);
    const localFeet = feet - attach.height;
    if (!supportsPoint(point.x, point.z)) return true;
    for (let step = 0; step < 16; step++) {
      const angle = Math.PI * 2 * step / 16;
      if (!supportsPoint(point.x + Math.cos(angle) * radius, point.z + Math.sin(angle) * radius)) return true;
    }
    if (localFeet < 0 || localFeet + bodyHeight > roomHeight) return true;
    return collisions.some(item => circleHitsBox(point.x, point.z, radius, item) &&
      localFeet < item.top && localFeet + bodyHeight > item.bottom);
  }

  const mapPoint = (x: number, z: number) => {
    const east = attach.east + x * Math.cos(yaw) + z * Math.sin(yaw);
    const worldZ = -attach.north - x * Math.sin(yaw) + z * Math.cos(yaw);
    return Object.freeze({ east, north: -worldZ, height: attach.height });
  };
  const rooms = Object.freeze(roomSpec.map(spec => Object.freeze({
    ...spec,
    label: spec.label,
    approach: mapPoint(spec.side * .45, roomCenters[spec.index]!),
    entry: mapPoint(spec.side * (roomInnerX + .45), roomCenters[spec.index]!),
    center: mapPoint(spec.side * (roomInnerX + roomWidth / 2), roomCenters[spec.index]!),
  })));
  const entry = mapPoint(0, 0);
  const farReturn = mapPoint(0, corridorLength);

  function dispose() {
    if (disposed) return;
    disposed = true;
    group.removeFromParent();
    group.traverse(object => { if (object instanceof InstancedMesh) object.dispose(); });
    group.clear();
    for (const geometry of geometries) geometry.dispose();
    for (const material of materials) material.dispose();
    grain.dispose();
    collisions.length = 0;
  }

  return Object.freeze({
    group, rooms, entry, farReturn,
    dimensions: Object.freeze({ corridorWidth, corridorLength, portalOverlap, roomWidth, roomDepth, roomHeight, doorWidth: roomDoorWidth, doorHeight: 2.4 }),
    floorHeightAt, isWalkable, blockedAt, dispose,
    sourceSupport():WeiyangStaticRoom{
      return {id:'life-band',...attach,yaw,axis:'z',rule:'union16',
        floor:[roomRect(-corridorHalf,corridorHalf,-portalOverlap,corridorLength+portalOverlap),
          ...roomSpec.map(({side,index})=>{const x=side*(roomInnerX+roomWidth/2),z=roomCenters[index]!;return roomRect(x-roomWidth/2,x+roomWidth/2,z-roomDepth/2,z+roomDepth/2)})],
        blocks:collisions.map(localBoxRect)};
    },
  });
}
