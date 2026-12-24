import {
  BoxGeometry, CylinderGeometry, DodecahedronGeometry, Group, Mesh, MeshStandardMaterial,
  BufferGeometry, Float32BufferAttribute, Quaternion, Vector3, DoubleSide, type Material,
} from 'three';
import { getGoalBExpeditionManifest } from './goal-b-expedition-manifest';

export type GoalBFloatingGardenDomePoint = Readonly<{ east: number; north: number }>;
export type GoalBFloatingGardenDomeOptions = Readonly<{
  /** Canonical Goal-A terrain support in this room's local E/N frame. */
  supportAt: (east: number, north: number) => number | undefined;
  /** Canonical terrain/host collision; this visual module adds only local prop bounds. */
  blocked: (east: number, north: number, feet: number, radius: number, bodyHeight: number) => boolean;
}>;

const BODY_RADIUS = .28;
const BODY_HEIGHT = 1.8;
const ROUTE_GRADE_LIMIT = .12;
const manifest = getGoalBExpeditionManifest('alien-garden-dome')!;
const frozenPoi = (id: string): GoalBFloatingGardenDomePoint => {
  const poi = manifest.pois.find(item => item.id === id);
  if (!poi) throw new Error(`Frozen floating-garden dome POI ${id} is missing.`);
  return Object.freeze({ east: poi.anchor.east, north: poi.anchor.north });
};

/** Frozen local coordinates; Y is always resolved from the canonical sampler. */
export const goalBFloatingGardenDomeAnchors = Object.freeze({
  entry: Object.freeze({ east: manifest.entry.east, north: manifest.entry.north }),
  return: Object.freeze({ east: manifest.return.east, north: manifest.return.north }),
  greenhouse: frozenPoi('ecology-greenhouse'),
  crystalRootGarden: frozenPoi('crystal-root-garden'),
});

const route: readonly GoalBFloatingGardenDomePoint[] = Object.freeze([
  goalBFloatingGardenDomeAnchors.entry,
  Object.freeze({ east: 140, north: 140 }),
  Object.freeze({ east: 208, north: 140 }),
  // Approach through the centered south service bay instead of allowing the
  // terrain-only route search to cut across the greenhouse's west plinth.
  Object.freeze({ east: 208, north: 224 }),
  Object.freeze({ east: 208, north: 208 }),
  goalBFloatingGardenDomeAnchors.greenhouse,
  Object.freeze({ east: 208, north: 230 }),
  Object.freeze({ east: 280, north: 240 }),
  // Approach the outer ring path rather than walking through the central roots.
  Object.freeze({ east: 342, north: 340 }),
  Object.freeze({ east: 280, north: 240 }),
  Object.freeze({ east: 208, north: 230 }),
  Object.freeze({ east: 208, north: 208 }),
  goalBFloatingGardenDomeAnchors.greenhouse,
  Object.freeze({ east: 208, north: 140 }),
  Object.freeze({ east: 140, north: 140 }),
  goalBFloatingGardenDomeAnchors.return,
]);

/** Deterministic 2 m grid routing over GA21's exact support triangles. It
 * preserves the frozen POIs and fails closed when no <=12% real-ground path
 * exists; it never smooths or edits terrain heights. */
function findGroundPath(options: GoalBFloatingGardenDomeOptions,
  start: GoalBFloatingGardenDomePoint, goal: GoalBFloatingGardenDomePoint,
  sceneBlocked: (east:number,north:number,height:number)=>boolean) {
  const step = 1, count = 513, total = count * count;
  const indexOf = (east: number, north: number) => Math.round(north / step) * count + Math.round(east / step);
  const coords = (index: number) => ({ east: (index % count) * step, north: Math.floor(index / count) * step });
  const startIndex = indexOf(start.east, start.north), goalIndex = indexOf(goal.east, goal.north);
  const parent = new Int32Array(total); parent.fill(-2);
  const queue = new Int32Array(total); let head = 0, tail = 0;
  parent[startIndex] = -1; queue[tail++] = startIndex;
  const directions = [[-1,0],[1,0],[0,-1],[0,1],[-1,-1],[1,-1],[-1,1],[1,1]] as const;
  while (head < tail && parent[goalIndex] === -2) {
    const at = queue[head++]!, from = coords(at), fromHeight = sampleSupport(options, from.east, from.north, 'terrain route');
    for (const [dx,dn] of directions) {
      const east = from.east + dx * step, north = from.north + dn * step;
      if (east < 0 || east > 512 || north < 0 || north > 512) continue;
      const next = indexOf(east,north); if (parent[next] !== -2) continue;
      const height = sampleSupport(options,east,north,'terrain route');
      if (Math.abs(height-fromHeight)/Math.hypot(dx*step,dn*step) > ROUTE_GRADE_LIMIT ||
          options.blocked(east,north,height,BODY_RADIUS,BODY_HEIGHT) || sceneBlocked(east,north,height)) continue;
      const horizontal=Math.hypot(dx,dn),sideEast=-dn/horizontal,sideNorth=dx/horizontal;
      let shouldersClear=true;
      for(const side of [-2,-1,1,2]){
        const se=east+sideEast*side,sn=north+sideNorth*side;
        const sh=options.supportAt(se,sn);
        if(sh===undefined||!Number.isFinite(sh)||Math.abs(sh-height)>ROUTE_GRADE_LIMIT*Math.abs(side)+.04||
            options.blocked(se,sn,sh,BODY_RADIUS,BODY_HEIGHT)||sceneBlocked(se,sn,sh)){shouldersClear=false;break;}
      }
      if(!shouldersClear)continue;
      parent[next] = at; queue[tail++] = next;
    }
  }
  if (parent[goalIndex] === -2) throw new Error(`No <=12% GA21 ground route between (${start.east},${start.north}) and (${goal.east},${goal.north}).`);
  const path: GoalBFloatingGardenDomePoint[] = [];
  for (let at = goalIndex; at !== -1; at = parent[at]!) path.push(Object.freeze(coords(at)));
  path.reverse();
  return path;
}

function routeOverTerrain(options: GoalBFloatingGardenDomeOptions,
  sceneBlocked: (east:number,north:number,height:number)=>boolean) {
  const result: GoalBFloatingGardenDomePoint[] = [];
  for (let segment = 0; segment < route.length - 1; segment++) {
    const part = findGroundPath(options,route[segment]!,route[segment+1]!,sceneBlocked);
    result.push(...(segment === 0 ? part : part.slice(1)));
  }
  return result;
}

function sampleSupport(options: GoalBFloatingGardenDomeOptions, east: number, north: number, label: string) {
  const height = options.supportAt(east, north);
  if (height === undefined || !Number.isFinite(height)) {
    throw new Error(`Canonical support missing at ${label} (${east.toFixed(2)}, ${north.toFixed(2)}); dome build fails closed.`);
  }
  return height;
}

function validateRoute(options: GoalBFloatingGardenDomeOptions, greenhouseY:number) {
  const samples: Array<{ east: number; north: number; height: number }> = [];
  const sceneBlocked=(east:number,north:number,height:number)=>{
    const overlaps=(minY:number,maxY:number)=>height<maxY&&height+BODY_HEIGHT>minY;
    const radius=BODY_RADIUS;
    if(overlaps(greenhouseY,greenhouseY+6.76)){
      const northWall=Math.abs(north-176)<=.24+radius||Math.abs(north-208)<=.24+radius;
      if(northWall&&Math.abs(east-208)>7.62+radius&&Math.abs(east-208)<24.6)return true;
      const sideWall=Math.abs(east-184)<=.24+radius||Math.abs(east-232)<=.24+radius;
      if(sideWall&&north>=175.5-radius&&north<=208.5+radius)return true;
      // Canonical greenhouse planting trays and the west sample bench have
      // matching physical bounds; keep the route in the existing 4 m aisle.
      for(let bed=0;bed<6;bed++){
        const center=208-17+bed*6.8;
        if(Math.abs(east-center)<=1.35+radius&&Math.abs(north-190)<=5.4+radius)return true;
      }
      if(Math.abs(east-223)<=1.1+radius&&Math.abs(north-195)<=.5+radius)return true;
    }
    return false;
  };
  const groundRoute = routeOverTerrain(options,sceneBlocked);
  for (let segment = 0; segment < groundRoute.length - 1; segment++) {
    const a = groundRoute[segment]!;
    const b = groundRoute[segment + 1]!;
    const dx = b.east - a.east;
    const dn = b.north - a.north;
    const length = Math.hypot(dx, dn);
    const steps = Math.max(1, Math.ceil(length));
    for (let step = segment === 0 ? 0 : 1; step <= steps; step++) {
      const t = step / steps;
      const east = a.east + dx * t;
      const north = a.north + dn * t;
      const height = sampleSupport(options, east, north, 'dome route');
      if (options.blocked(east, north, height, BODY_RADIUS, BODY_HEIGHT)||sceneBlocked(east,north,height)) {
        throw new Error(`Canonical host blocks dome route at (${east.toFixed(2)}, ${north.toFixed(2)}); build fails closed.`);
      }
      // Check a 4 m clear route corridor. Cross-section samples are terrain
      // validation only; no visual path mesh becomes walkable support.
      for (const side of [-2, -1, 1, 2]) {
        const crossEast = east + (-dn / (length || 1)) * side;
        const crossNorth = north + (dx / (length || 1)) * side;
        const crossHeight = sampleSupport(options, crossEast, crossNorth, 'dome route shoulder');
        const shoulderDelta=Math.abs(crossHeight-height),shoulderBlocked=options.blocked(crossEast,crossNorth,crossHeight,BODY_RADIUS,BODY_HEIGHT);
        // Extra 2 cm covers the sub-metre interpolation between exact 1 m
        // route nodes; it is not a terrain modification or grade exemption.
        if (shoulderDelta > ROUTE_GRADE_LIMIT * Math.abs(side) + .06 || shoulderBlocked) {
          throw new Error(`Dome route shoulder is not walkable near (${crossEast.toFixed(2)}, ${crossNorth.toFixed(2)}): delta=${shoulderDelta.toFixed(3)}m, limit=${(ROUTE_GRADE_LIMIT*Math.abs(side)+.06).toFixed(3)}m, blocked=${shoulderBlocked}; build fails closed.`);
        }
      }
      if (samples.length) {
        const previous = samples[samples.length - 1]!;
        const horizontal = Math.hypot(east - previous.east, north - previous.north);
        if (horizontal > 0 && Math.abs(height - previous.height) / horizontal > ROUTE_GRADE_LIMIT + .015) {
          throw new Error(`Dome route exceeds ${Math.round(ROUTE_GRADE_LIMIT * 100)}% grade near (${east.toFixed(2)}, ${north.toFixed(2)}); build fails closed.`);
        }
      }
      samples.push({ east, north, height });
    }
  }
  for (const [label, point] of [['entry', goalBFloatingGardenDomeAnchors.entry], ['return', goalBFloatingGardenDomeAnchors.return]] as const) {
    sampleSupport(options, point.east, point.north, label);
    for (let i = 0; i < 16; i++) {
      const angle = i * Math.PI / 8;
      const east = point.east + Math.cos(angle) * 1.5;
      const north = point.north + Math.sin(angle) * 1.5;
      const rim = sampleSupport(options, east, north, `${label} apron`);
      if (options.blocked(east, north, rim, BODY_RADIUS, BODY_HEIGHT)) {
        throw new Error(`Dome ${label} apron is blocked by canonical terrain host; build fails closed.`);
      }
    }
  }
  return samples;
}

function validateLandmarkGround(options: GoalBFloatingGardenDomeOptions) {
  const greenhouse = goalBFloatingGardenDomeAnchors.greenhouse;
  const greenhouseDatum = sampleSupport(options,greenhouse.east,greenhouse.north,'greenhouse level datum');
  const pad: Array<{east:number;north:number;height:number}> = [];
  // The full 48 × 32 m footing grid samples real terrain. The structure follows
  // the highest sampled footing with visible load-bearing piers; no terrain is
  // leveled and the natural slope remains the walkable floor.
  for (let eastOffset = -24; eastOffset <= 24; eastOffset += 4) {
    for (let northOffset = -16; northOffset <= 16; northOffset += 4) {
      const east = greenhouse.east + eastOffset;
      const north = greenhouse.north + northOffset;
      const height = sampleSupport(options, east, north, 'greenhouse foundation');
      if (options.blocked(east, north, height, BODY_RADIUS, BODY_HEIGHT)) {
        throw new Error(`Greenhouse footing blocked by canonical host at (${east}, ${north}); build fails closed.`);
      }
      pad.push({east,north,height});
    }
  }
  // Keep the measured natural grade intact. Route usability is checked on
  // the authored walking line; the entire foundation is not required to be a
  // fabricated horizontal pad. `pad` is retained as explicit footing evidence.

  const garden = goalBFloatingGardenDomeAnchors.crystalRootGarden;
  const gardenCenter = sampleSupport(options, garden.east, garden.north, 'crystal-root garden center');
  let ringHeight = -Infinity;
  for (let i = 0; i < 48; i++) {
    const angle = i * Math.PI / 24;
    const east = garden.east + Math.cos(angle) * 12.2;
    const north = garden.north + Math.sin(angle) * 12.2;
    const height = sampleSupport(options, east, north, 'crystal-root ring path');
    if (options.blocked(east, north, height, BODY_RADIUS, BODY_HEIGHT)) {
      throw new Error(`Crystal-root ring path is blocked at (${east.toFixed(2)}, ${north.toFixed(2)}); build fails closed.`);
    }
    ringHeight=Math.max(ringHeight,height);
  }
  return { greenhouse: greenhouseDatum, crystalRootGarden: gardenCenter, rootRing: ringHeight };
}

/**
 * Build the B-owned ecology dome and crystal-root garden over injected
 * canonical ground. This is a local candidate: it owns no terrain, authority,
 * destination routing, or player-support mesh.
 */
export function buildGoalBFloatingGardenDome(options: GoalBFloatingGardenDomeOptions) {
  if (!options || typeof options.supportAt !== 'function' || typeof options.blocked !== 'function') {
    throw new TypeError('Canonical supportAt and blocked callbacks are required for the floating-garden dome.');
  }
  const ground = validateLandmarkGround(options);
  const routeSamples = validateRoute(options,ground.greenhouse);
  const greenhouse = goalBFloatingGardenDomeAnchors.greenhouse;
  const rootGarden = goalBFloatingGardenDomeAnchors.crystalRootGarden;
  const greenhouseY = ground.greenhouse;
  const gardenY = ground.crystalRootGarden;

  const group = new Group();
  group.name = 'goal-b-floating-garden-dome-r1';
  group.userData = { roomCandidate: 'alien-garden-dome', terrainOwner: 'goal-a', authority: false,
    supportOwner: 'canonical-injected', frozenManifest: manifest.domainId };
  const geometries = new Set<BufferGeometry>();
  const materials = new Set<Material>();
  const geometry = <T extends BufferGeometry>(value: T): T => { geometries.add(value); return value; };
  const material = (color: string, options: { transparent?: boolean; opacity?: number; metalness?: number; emissive?: string } = {}) => {
    const value = new MeshStandardMaterial({ color, roughness: .78, metalness: options.metalness ?? .08,
      transparent: options.transparent ?? false, opacity: options.opacity ?? 1, emissive: options.emissive ?? '#000000' });
    materials.add(value); return value;
  };
  const stone = material('#858d82');
  const frame = material('#a89a70', { metalness: .28 });
  const glass = material('#8fd3c7', { transparent: true, opacity: .28, metalness: .12 });
  glass.side=DoubleSide;glass.depthWrite=false;
  const leaf = material('#567b55');
  const bloom = material('#b8d1a0', { emissive: '#152b13' });
  const crystal = material('#68c9c4', { metalness: .34, emissive: '#103c3b' });
  const water = material('#4aaeb1', { transparent: true, opacity: .68, metalness: .15 });
  const warmTimber = material('#936747');
  const addBox = (name: string, east: number, north: number, y: number, width: number, height: number, depth: number,
    mat: Material, rotationY = 0) => {
    const mesh = new Mesh(geometry(new BoxGeometry(width, height, depth)), mat);
    mesh.name = name; mesh.position.set(east, y + height / 2, -north); mesh.rotation.y = rotationY; group.add(mesh); return mesh;
  };
  const addCylinder = (name: string, east: number, north: number, y: number, radius: number, height: number,
    mat: Material, radialSegments = 8) => {
    const mesh = new Mesh(geometry(new CylinderGeometry(radius, radius * 1.08, height, radialSegments)), mat);
    mesh.name = name; mesh.position.set(east, y + height / 2, -north); group.add(mesh); return mesh;
  };

  // Arrival and return are actual fixtures on canonical support. The return
  // frame faces the existing route from (140,140), not across its walkway.
  const entryPoint=goalBFloatingGardenDomeAnchors.entry,returnPoint=goalBFloatingGardenDomeAnchors.return;
  const arrivalY=sampleSupport(options,entryPoint.east,entryPoint.north,'arrival');
  const returnY=sampleSupport(options,returnPoint.east,returnPoint.north,'return');
  const headingLength=Math.hypot(60,76),tx=-76/headingLength,tn=60/headingLength;
  const posts=[-1,1].map(side=>({east:returnPoint.east+side*1.55*tx,north:returnPoint.north+side*1.55*tn}));
  const postBases=posts.map(p=>sampleSupport(options,p.east,p.north,'return frame post'));
  if(postBases.some(y=>Math.abs(y-returnY)>.35))throw new Error('Return frame requires a supported, level apron.');
  for(const [i,p] of posts.entries()){
    const base=postBases[i]!;
    addCylinder('dome-return-stone-base-'+i,p.east,p.north,base,.30,.24,stone);
    addCylinder('dome-return-brass-column-'+i,p.east,p.north,base+.24,.19,returnY+2.65-base-.24,frame);
    addCylinder('dome-return-crystal-cap-'+i,p.east,p.north,returnY+2.65,.20,.27,crystal,6);
  }
  addBox('dome-return-lintel',returnPoint.east,returnPoint.north,returnY+2.52,3.55,.22,.30,frame,Math.atan2(tn,tx));
  addBox('dome-return-route-marker',returnPoint.east,returnPoint.north,returnY+2.80,1.12,.20,.22,crystal,Math.atan2(tn,tx));
  const markerPoint={east:entryPoint.east-1.32,north:entryPoint.north};
  const markerBase=sampleSupport(options,markerPoint.east,markerPoint.north,'arrival marker');
  addCylinder('dome-arrival-waystone',markerPoint.east,markerPoint.north,markerBase,.25,1.15,stone);
  addCylinder('dome-arrival-crystal',markerPoint.east,markerPoint.north,markerBase+1.15,.17,.36,crystal,6);

  // 48 × 32 m conservatory. North and south central bays are open;
  // the injected terrain remains the only floor.
  const cx = greenhouse.east; const cn = greenhouse.north;
  const halfW = 24; const halfD = 16; const wallHeight = 5.2;
  // Each perimeter footing terminates at a sampled GA21 triangle. The raised
  // sill uses those real piers while the native terrain itself remains the
  // interior walking floor, including its authored grade.
  for(let edge=0;edge<=6;edge++)for(const [side,name] of [[-1,'north'],[1,'south']] as const){
    const east=cx-24+edge*8,north=cn+side*16,base=sampleSupport(options,east,north,'greenhouse pier footing');
    const pier=addCylinder(`greenhouse-terrain-pier-${name}-${edge}`,east,north,base,.24,Math.max(.18,greenhouseY-base),frame,6);
    pier.userData={support:true,collision:true,source:'GA21 canonical footing',owner:'goal-b'};
  }
  for(let edge=1;edge<4;edge++)for(const [side,name] of [[-1,'west'],[1,'east']] as const){
    const east=cx+side*24,north=cn-16+edge*8,base=sampleSupport(options,east,north,'greenhouse pier footing');
    const pier=addCylinder(`greenhouse-terrain-pier-${name}-${edge}`,east,north,base,.24,Math.max(.18,greenhouseY-base),frame,6);
    pier.userData={support:true,collision:true,source:'GA21 canonical footing',owner:'goal-b'};
  }
  for (const [index, eastSign, northSign] of [
    [0, -1, -1], [1, -1, 1], [2, 1, -1], [3, 1, 1],
  ] as const) {
    const e = cx + eastSign * halfW; const n = cn + northSign * halfD;
    addCylinder(`greenhouse-frame-pylon-${index}`, e, n, greenhouseY, .28, wallHeight + 1.1, frame, 6);
  }
  // Low stone plinth sides. Both north/south center bays are open so the
  // canonical route can cross the greenhouse without clipping its frame.
  addBox('greenhouse-plinth-north-west', cx - 16, cn - halfD, greenhouseY, 16, .46, .45, stone);
  addBox('greenhouse-plinth-north-east', cx + 16, cn - halfD, greenhouseY, 16, .46, .45, stone);
  addBox('greenhouse-plinth-west', cx - halfW, cn, greenhouseY, .45, .46, 32, stone);
  addBox('greenhouse-plinth-east-north', cx + halfW, cn - 8.5, greenhouseY, .45, .46, 15, stone);
  addBox('greenhouse-plinth-east-south', cx + halfW, cn + 8.5, greenhouseY, .45, .46, 15, stone);
  // Transparent glazing panels. North/south divide into bays; the south center
  // bay is omitted to keep the entry physically open.
  for (const side of [-1, 1]) {
    for (let bay = 0; bay < 6; bay++) {
      if (bay === 2 || bay === 3) continue;
      const east = cx - 20 + bay * 8;
      addBox(`greenhouse-glass-south-${bay}`, east, cn + halfD, greenhouseY + .46, 7.6, wallHeight, .16, glass);
      addBox(`greenhouse-glass-north-${bay}`, east, cn - halfD, greenhouseY + .46, 7.6, wallHeight, .16, glass);
    }
  }
  for (const side of [-1, 1]) for (let bay = 0; bay < 4; bay++) {
    const north = cn - 12 + bay * 8;
    addBox(`greenhouse-glass-side-${side}-${bay}`, cx + side * halfW, north, greenhouseY + .46, .16, wallHeight, 7.6, glass);
  }
  // Two true pitched roof surfaces and repeated trusses, rather than flat
  // transparent plates. Structural details remain above headroom or on the
  // existing exterior collider envelopes; the canonical floor is unchanged.
  const eave=greenhouseY+wallHeight+.46,rise=3.2,slope=Math.atan2(rise,halfD),slopeLen=Math.hypot(halfD,rise);
  addBox('greenhouse-ridge-beam',cx,cn,eave+rise-.10,48.5,.23,.28,frame);
  for(const side of [-1,1]){
    addBox('greenhouse-eave-beam-'+side,cx,cn+side*halfD,eave-.10,48.4,.24,.26,frame);
    for(let bay=0;bay<6;bay++){
      const roof=addBox('greenhouse-roof-glass-'+(side<0?bay:bay+6),cx-20+bay*8,cn+side*halfD/2,eave+rise/2-.05,7.7,.10,slopeLen,glass);
      roof.rotation.x=-side*slope;
    }
    for(let rib=-3;rib<=3;rib++){
      const east=cx+rib*8;
      const beam=addBox('greenhouse-roof-rafter-'+side+'-'+rib,east,cn+side*halfD/2,eave+rise/2-.14,.22,.28,slopeLen,frame);
      beam.rotation.x=-side*slope;
      if(Math.abs(rib)===3){
        // Gable glazing uses true triangular geometry bounded by the end wall.
        const x=east, z=-cn;
        const g=geometry(new BufferGeometry());
        g.setAttribute('position',new Float32BufferAttribute([x,eave,z,x,eave,z-side*halfD,x,eave+rise,z],3));
        g.setIndex([0,1,2]);g.computeVertexNormals();
        const mesh=new Mesh(g,glass);mesh.name='greenhouse-gable-glass-'+side+'-'+rib;group.add(mesh);
      }
    }
    for(let rib=-2;rib<=2;rib++){
      const east=cx+rib*8;
      // Keep the large center entry bays clear at player height.
      if(Math.abs(rib)>=2)addBox('greenhouse-wall-mullion-'+side+'-'+rib,east,cn+side*halfD,greenhouseY,.20,wallHeight+.46,.22,frame);
    }
  }
  for(let rib=-3;rib<=3;rib++){
    const east=cx+rib*8;
    addBox('greenhouse-truss-tie-'+rib,east,cn,eave-.20,.18,.20,32,frame);
    addBox('greenhouse-king-post-'+rib,east,cn,eave,.16,rise,.17,frame);
  }
  for(const side of [-1,1])for(let bay=-1;bay<=1;bay++)
    addBox('greenhouse-side-mullion-'+side+'-'+bay,cx+side*halfW,cn+bay*8,greenhouseY,.22,wallHeight+.46,.20,frame);
  for (let bed = 0; bed < 6; bed++) {
    const east = cx - 17 + bed * 6.8;
    addBox(`greenhouse-raised-bed-${bed}`, east, cn - 2, greenhouseY + .55, 2.5, .38, 10.5, stone);
    // Raised growing trays gain actual support legs and segmented soil beds.
    for(const offset of [-4.7,0,4.7]){
      for(const side of [-1,1])addBox('greenhouse-bed-leg-'+bed+'-'+offset+'-'+side,east+side*.95,cn-2+offset,greenhouseY,.19,.55,.19,warmTimber);
      addBox('greenhouse-bed-crossbrace-'+bed+'-'+offset,east,cn-2+offset,greenhouseY+.24,2.1,.12,.18,frame);
    }
    for(const side of [-1,1])addBox('greenhouse-bed-rim-'+bed+'-'+side,east+side*1.17,cn-2,greenhouseY+.91,.12,.13,10.45,warmTimber);
    for(let i=0;i<5;i++)addBox('greenhouse-soil-cell-'+bed+'-'+i,east,cn-6+i*2,greenhouseY+.92,2.15,.06,1.75,warmTimber);
    for (let plant = 0; plant < 5; plant++) {
      const north = cn - 6 + plant * 2;
      addCylinder(`greenhouse-specimen-${bed}-${plant}`, east, north, greenhouseY + .93, .25, .55, leaf, 6);
      const bud = addCylinder(`greenhouse-bloom-${bed}-${plant}`, east, north, greenhouseY + 1.42, .13, .28, bloom, 5);
      bud.rotation.z = .35;
    }
  }
  addBox('greenhouse-sample-workbench', cx + 15, cn + 3, greenhouseY + .6, 2.1, .9, .8, frame);
  // Warm timber subframe and a divided specimen shelf make the sample station
  // read as usable field furniture. All pieces stay inside the existing
  // workbench prop bound; they add no new support or collision footprint.
  for (const [index, offset] of [-.82, .82].entries()) {
    const leg = addBox(`greenhouse-sample-workbench-leg-${index}`, cx + 15 + offset, cn + 3,
      greenhouseY + .08, .16, .52, .18, warmTimber);
    leg.userData = { visualOnly: true, support: false, collision: false, owner: 'goal-b-floating-garden' };
  }
  const shelf = addBox('greenhouse-sample-workbench-lower-shelf', cx + 15, cn + 3,
    greenhouseY + .13, 1.55, .1, .42, warmTimber);
  shelf.userData = { visualOnly: true, support: false, collision: false, owner: 'goal-b-floating-garden' };
  for (let drawer = 0; drawer < 2; drawer++) {
    const front = addBox(`greenhouse-sample-workbench-drawer-${drawer}`, cx + 14.58 + drawer * .84,
      cn + 3.36, greenhouseY + .31, .68, .2, .06, warmTimber);
    front.userData = { visualOnly: true, support: false, collision: false, owner: 'goal-b-floating-garden' };
  }
  addBox('greenhouse-open-entry-marker', cx - 8.1, cn + halfD, greenhouseY, .45, 2.1, .45, frame);
  addBox('greenhouse-open-entry-marker-east', cx + 8.1, cn + halfD, greenhouseY, .45, 2.1, .45, frame);
  addBox('greenhouse-north-entry-marker', cx - 8.1, cn - halfD, greenhouseY, .45, 2.1, .45, frame);
  addBox('greenhouse-north-entry-marker-east', cx + 8.1, cn - halfD, greenhouseY, .45, 2.1, .45, frame);

  // Crystal-root garden: shallow visual pool and low ring path surround a
  // branching sculpture. Ground and route are still sampled from Goal-A.
  const pool = new Mesh(geometry(new CylinderGeometry(7.8, 8.2, .14, 16)), water);
  pool.name = 'crystal-root-shallow-pool-visual-only';
  pool.position.set(rootGarden.east, gardenY + .12, -rootGarden.north); group.add(pool);
  // Low, moss-toned stones form a quiet transition from the water rim to the
  // outer path. They sit on injected ground, inside the sampled garden pad,
  // and remain visual only so no new support/collision boundary is implied.
  const poolEdgeStoneGeometry = geometry(new DodecahedronGeometry(.7, 0));
  const poolEdgeStoneMaterial = material('#74877b');
  for (let index = 0; index < 8; index++) {
    const angle = index * Math.PI / 4 + Math.PI / 8;
    const radius = index % 2 === 0 ? 9.15 : 9.65;
    const stone = new Mesh(poolEdgeStoneGeometry, poolEdgeStoneMaterial);
    stone.name = `crystal-root-pool-edge-stone-${index}`;
    stone.position.set(rootGarden.east + Math.cos(angle) * radius, gardenY + .3,
      -(rootGarden.north + Math.sin(angle) * radius));
    stone.scale.set(index % 2 === 0 ? .9 : .72, .42, index % 2 === 0 ? .62 : .82);
    stone.rotation.set(.04 * (index % 3), -angle, .025 * (index % 2));
    stone.userData = { visualOnly: true, support: false, collision: false, owner: 'goal-b-floating-garden' };
    group.add(stone);
  }
  const ringGeo=geometry(new BoxGeometry(1,.18,.58));
  const ringGroup=new Group();ringGroup.name='crystal-root-ring-path-visual-only';group.add(ringGroup);
  for(let i=0;i<48;i++){
    const a=i*Math.PI/24,b=(i+1)*Math.PI/24,mid=(a+b)/2,r=12.2;
    const e=rootGarden.east+Math.cos(mid)*r,n=rootGarden.north+Math.sin(mid)*r;
    const h=sampleSupport(options,e,n,'crystal-root ring stone');
    const tile=new Mesh(ringGeo,stone);tile.name=`crystal-root-ring-path-${i}`;
    tile.position.set(e,h+.09,-n);tile.rotation.y=-mid+Math.PI/2;
    tile.userData={visualOnly:true,support:false,collision:false,terrainSupport:'GA21 triangle'};ringGroup.add(tile);
  }
  for (let branch = 0; branch < 7; branch++) {
    const angle = branch * Math.PI * 2 / 7;
    const e = rootGarden.east + Math.cos(angle) * (1.1 + branch % 2 * .35);
    const n = rootGarden.north + Math.sin(angle) * (1.1 + branch % 2 * .35);
    const root = addCylinder(`crystal-root-branch-${branch}`, e, n, gardenY + .12, .34, 4.8 + branch % 3 * .7, branch % 2 ? frame : crystal, 6);
    root.rotation.z = Math.cos(angle) * .22;
    root.rotation.x = Math.sin(angle) * .22;
    const tip = addCylinder(`crystal-root-tip-${branch}`, e + Math.cos(angle) * .7, n + Math.sin(angle) * .7,
      gardenY + 4.7 + branch % 3 * .7, .21, .65, crystal, 5);
    tip.rotation.z = Math.cos(angle) * .4;
    const canopy = new Mesh(geometry(new DodecahedronGeometry(1.15 + branch % 3 * .18, 0)), branch % 3 ? leaf : crystal);
    canopy.name = `crystal-root-canopy-${branch}`;
    canopy.position.set(e + Math.cos(angle) * 1.35, gardenY + 5.7 + branch % 3 * .45,
      -(n + Math.sin(angle) * 1.35));
    canopy.scale.set(1.45, .62, 1.2);
    canopy.rotation.y = angle; group.add(canopy);
  }
  // Organic radial limbs extend from the existing trunk cluster. Their roots
  // stay within the pool, while the 12.2m pedestrian ring remains untouched.
  const limbGeo=geometry(new CylinderGeometry(.10,.32,1,6));
  const canopyGeo=geometry(new DodecahedronGeometry(1,0));
  const up=new Vector3(0,1,0);
  const limb=(name:string,from:Vector3,to:Vector3,mat:Material,thickness=1)=>{
    const axis=to.clone().sub(from),mesh=new Mesh(limbGeo,mat);mesh.name=name;
    mesh.position.copy(from).addScaledVector(axis,.5);mesh.quaternion.copy(new Quaternion().setFromUnitVectors(up,axis.clone().normalize()));
    mesh.scale.set(thickness,axis.length(),thickness);group.add(mesh);
  };
  const base=new Vector3(rootGarden.east,gardenY,-rootGarden.north);
  for(let i=0;i<9;i++){
    const a=i*Math.PI*2/9+.12,c=Math.cos(a),s=Math.sin(a);
    const start=base.clone().add(new Vector3(c*.8,.35,s*.8));
    const elbow=base.clone().add(new Vector3(c*2.8,2.25+i%3*.36,s*2.8));
    const tip=base.clone().add(new Vector3(c*4.9,4.5+i%3*.65,s*4.9));
    limb('crystal-root-main-limb-'+i,start,elbow,frame,1.2);
    limb('crystal-root-outer-limb-'+i,elbow,tip,i%3?frame:crystal,.72);
    for(let j=0;j<3;j++){
      const angle=a+(j-1)*.45,end=tip.clone().add(new Vector3(Math.cos(angle)*1.0,.48+j*.23,Math.sin(angle)*1.0));
      limb('crystal-root-fine-limb-'+i+'-'+j,tip,end,frame,.28);
      const tuft=new Mesh(canopyGeo,(i+j)%4===0?crystal:(j%2?bloom:leaf));tuft.name='crystal-root-foliage-'+i+'-'+j;
      tuft.position.copy(end);tuft.scale.set(1.08,.66,1.16);tuft.rotation.y=angle;group.add(tuft);
    }
    const groundTip=base.clone().add(new Vector3(c*5.7,.22,s*5.7));
    limb('crystal-root-pool-root-'+i,start,groundTip,i%2?frame:crystal,.95);
  }
  addCylinder('crystal-root-heart', rootGarden.east, rootGarden.north, gardenY + .1, .65, 5.6, crystal, 6);
  for (let marker = 0; marker < 4; marker++) {
    const angle = marker * Math.PI / 2 + Math.PI / 4;
    const e = rootGarden.east + Math.cos(angle) * 14.4;
    const n = rootGarden.north + Math.sin(angle) * 14.4;
    addCylinder(`crystal-root-path-marker-${marker}`, e, n, sampleSupport(options, e, n, 'root-garden path marker'), .18, .8, frame, 6);
  }

  const propBounds: Array<{ east: number; north: number; halfEast: number; halfNorth: number; minY: number; maxY: number }> = [];
  const bound = (east: number, north: number, halfEast: number, halfNorth: number, minY: number, maxY: number) => {
    propBounds.push({ east, north, halfEast, halfNorth, minY, maxY });
  };
  for(const [i,p] of posts.entries())bound(p.east,p.north,.30,.30,postBases[i]!,returnY+2.92);
  bound(markerPoint.east,markerPoint.north,.25,.25,markerBase,markerBase+1.51);
  // Corner pylons and panel runs mirror the visible greenhouse walls. South
  // doorway is centered at E208/N208 and remains a clear 8 m opening.
  for (const eastSign of [-1, 1]) for (const northSign of [-1, 1]) {
    bound(cx + eastSign * halfW, cn + northSign * halfD, .32, .32, greenhouseY, greenhouseY + wallHeight + 1.1);
  }
  bound(cx - 16, cn - halfD, 8, .24, greenhouseY, greenhouseY + wallHeight + .46);
  bound(cx + 16, cn - halfD, 8, .24, greenhouseY, greenhouseY + wallHeight + .46);
  bound(cx - halfW, cn, .24, halfD, greenhouseY, greenhouseY + wallHeight + .46);
  bound(cx + halfW, cn, .24, halfD, greenhouseY, greenhouseY + wallHeight + .46);
  bound(cx - 16, cn + halfD, 8, .24, greenhouseY, greenhouseY + wallHeight + .46);
  bound(cx + 16, cn + halfD, 8, .24, greenhouseY, greenhouseY + wallHeight + .46);
  // Raised beds and specimen clusters are tangible, but their 4 m aisles stay clear.
  for (let bed = 0; bed < 6; bed++) bound(cx - 17 + bed * 6.8, cn - 2, 1.35, 5.4, greenhouseY, greenhouseY + 1.5);
  bound(cx + 15, cn + 3, 1.1, .5, greenhouseY, greenhouseY + 1.5);
  bound(cx - 8.1, cn + halfD, .3, .3, greenhouseY, greenhouseY + 2.1);
  bound(cx + 8.1, cn + halfD, .3, .3, greenhouseY, greenhouseY + 2.1);
  bound(cx - 8.1, cn - halfD, .3, .3, greenhouseY, greenhouseY + 2.1);
  bound(cx + 8.1, cn - halfD, .3, .3, greenhouseY, greenhouseY + 2.1);
  // Central root structure is collidable; the surrounding 24 m diameter ring
  // remains open for the route and viewing.
  bound(rootGarden.east, rootGarden.north, 1.1, 1.1, gardenY, gardenY + 6.5);
  // The branching root mass is tangible inside the pool, not across its path.
  for(let i=0;i<9;i++){
    const a=i*Math.PI*2/9+.12;
    for(const r of [1.5,2.6,3.7,4.8,5.5])bound(rootGarden.east+Math.cos(a)*r,rootGarden.north-Math.sin(a)*r,.62,.62,gardenY,gardenY+(.65+(r<3?1.7:0)));
  }
  let disposed = false;
  return Object.freeze({
    group,
    anchors: Object.freeze({
      entry: Object.freeze({ ...goalBFloatingGardenDomeAnchors.entry, height: sampleSupport(options, goalBFloatingGardenDomeAnchors.entry.east, goalBFloatingGardenDomeAnchors.entry.north, 'entry') }),
      return: Object.freeze({ ...goalBFloatingGardenDomeAnchors.return, height: sampleSupport(options, goalBFloatingGardenDomeAnchors.return.east, goalBFloatingGardenDomeAnchors.return.north, 'return') }),
      greenhouse: Object.freeze({ ...greenhouse, height: greenhouseY }),
      crystalRootGarden: Object.freeze({ ...rootGarden, height: gardenY }),
    }),
    route: Object.freeze(routeSamples.map(sample => Object.freeze({ ...sample }))),
    sourceBounds:()=>structuredClone(propBounds),
    surfaceAt(east: number, north: number, feet: number) {
      if (disposed || ![east, north, feet].every(Number.isFinite)) return undefined;
      const height = options.supportAt(east, north);
      if (height === undefined || !Number.isFinite(height) || Math.abs(height - feet) > .55) return undefined;
      return Object.freeze({ height, kind: 'canonical-ground' as const });
    },
    blocked(east: number, north: number, feet: number, radius = BODY_RADIUS, bodyHeight = BODY_HEIGHT) {
      if (disposed || ![east, north, feet, radius, bodyHeight].every(Number.isFinite) || radius < 0 || bodyHeight <= 0) return true;
      if (options.blocked(east, north, feet, radius, bodyHeight)) return true;
      return propBounds.some(bounds => {
        const withinPlan = Math.abs(east - bounds.east) <= bounds.halfEast + radius &&
          Math.abs(north - bounds.north) <= bounds.halfNorth + radius;
        return withinPlan && feet < bounds.maxY && feet + bodyHeight > bounds.minY;
      });
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      geometries.forEach(value => value.dispose());
      materials.forEach(value => value.dispose());
      group.removeFromParent(); group.clear();
    },
  });
}
