import { BoxGeometry, Group, Mesh, MeshStandardMaterial } from 'three';
import type { R30LayerFrame, R30Point } from './town-c-r30-deep-layer-contract.js';
import { r30LayerWorld } from './town-c-r30-deep-layer-contract.js';
import { makeCampGrain } from './town-c-r30-camp-art.js';
type PalacePassage = Readonly<{ floor: number; clearance: number }>;

export type PalacePatternState = Readonly<{ status: 'idle' | 'active' | 'success'; slot: number; selected: 0 | 1 | 2; message: string }>;
export type PalacePatternAction = 'start' | 'left' | 'right' | 'confirm' | 'reset' | 'cancel';
const expected = Object.freeze([1, 2, 0] as const);
const motifs = Object.freeze(['裂纹石', '双脊石', '涡纹石'] as const);

/** A-owned sibling prop and local practice; it does not attach to or mutate C2 palace geometry/authority. */
export function mountR30PalacePatternPractice(parent: Group, frame: R30LayerFrame,
  passageAt: (east: number, north: number, radius?: number, height?: number) => PalacePassage | undefined) {
  const candidates = [{ east: -4, north: 42 }, { east: 4, north: 42 }, { east: -6, north: 48 }, { east: 6, north: 48 }];
  const local = candidates.map((p) => ({ ...p, passage: passageAt(p.east, p.north, .27, 1.8) }))
    .find((p) => p.passage && Number.isFinite(p.passage.floor) && p.passage.clearance >= 1.8);
  if (!local?.passage) return { kind: 'blocked' as const, reason: 'no supported side alcove for the A-owned pattern board' };
  const point: R30Point = { east: local.east, north: local.north, height: local.passage.floor };
  const world = r30LayerWorld(frame, point);
  if (!world || ![world.east, world.north, world.height].every(Number.isFinite)) return { kind: 'blocked' as const, reason: 'palace candidate frame cannot place practice board' };
  const group = new Group(); group.name = 'goal-a/underground/palace/ax05-pattern-practice';
  group.position.set(world.east, world.height, -world.north); group.rotation.y = frame.yaw;
  const rockMap=makeCampGrain('rock'),woodMap=makeCampGrain('wood'),ironMap=makeCampGrain('iron');
  const stone = new MeshStandardMaterial({ color: '#777d79',map:rockMap,roughness: .95, flatShading: true });
  const dark = new MeshStandardMaterial({ color: '#39434a',map:ironMap, roughness: .88, flatShading: true });
  const frameMaterial=new MeshStandardMaterial({color:'#644a34',map:woodMap,roughness:.93,flatShading:true});
  const reliefMaterial=new MeshStandardMaterial({color:'#242b2e',map:ironMap,roughness:.8,metalness:.12});
  const ridgeMaterial=new MeshStandardMaterial({color:'#b9ae8a',map:rockMap,roughness:.93,flatShading:true});
  const markMaterials = ['#66776f', '#ad8950', '#74869a'].map((color) => new MeshStandardMaterial({ color,map:rockMap,emissive: color, emissiveIntensity: .18, roughness: .72 }));
  const board = new Mesh(new BoxGeometry(1.7, 1.42, .18), stone); board.name = 'ax05-stone-pattern-board'; board.position.set(0, .95, 0);
  board.userData.assetDescriptor = Object.freeze({ id: 'goal-a/palace/ax05/pattern-board', owner: 'goal-a', domainId: 'underground/palace', spaceId: 'palace/side-alcove', state: 'S0', prototypeId: 'warrior-palace/stone-pattern-board', kind: 'static', resourceOwner: 'goal-a/palace/ax05' }); group.add(board);
  const framePieces:Mesh[]=[],motifParts:Mesh[]=[];
  for(const [name,pos,size] of [['top',[0,1.70,.10],[1.9,.12,.30]],['bottom',[0,.20,.10],[1.9,.12,.30]],['left',[-.88,.95,.10],[.12,1.58,.30]],['right',[.88,.95,.10],[.12,1.58,.30]]] as const){
    const piece=new Mesh(new BoxGeometry(size[0],size[1],size[2]),frameMaterial);piece.name=`ax05-board-frame-${name}`;piece.position.set(pos[0],pos[1],pos[2]);piece.userData.assetDescriptor=Object.freeze({id:`goal-a/palace/ax05/frame-${name}`,owner:'goal-a',domainId:'underground/palace',spaceId:'palace/side-alcove',state:'S0',prototypeId:'warrior-palace/timber-board-frame',kind:'static',resourceOwner:'goal-a/palace/ax05'});group.add(piece);framePieces.push(piece);
  }
  const addRelief=(tile:Mesh,kind:string,index:number,pos:readonly [number,number,number],size:readonly [number,number,number],material:MeshStandardMaterial)=>{const part=new Mesh(new BoxGeometry(...size),material);part.name=`ax05-motif-${kind}-${index}`;part.position.set(...pos);part.userData.assetDescriptor=Object.freeze({id:`goal-a/palace/ax05/motif-${kind}-${index}`,owner:'goal-a',domainId:'underground/palace',spaceId:'palace/side-alcove',state:'S0',prototypeId:`warrior-palace/${kind}-relief`,kind:'static-visual',resourceOwner:'goal-a/palace/ax05'});tile.add(part);motifParts.push(part);return part;};
  const tiles = motifs.map((_, i) => {
    const tile = new Mesh(new BoxGeometry(.32, .34, .09), markMaterials[i]!); tile.name = `ax05-stone-motif-${i}`;
    tile.position.set((i - 1) * .42, .98, .13);
    tile.userData.assetDescriptor = Object.freeze({ id: `goal-a/palace/ax05/motif-${i}`, owner: 'goal-a', domainId: 'underground/palace', spaceId: 'palace/side-alcove', state: 'S0-SX', prototypeId: `warrior-palace/${['crack', 'double-ridge', 'whorl'][i]}`, kind: 'discrete-visual', states: ['unselected', 'selected', 'locked'], resourceOwner: 'goal-a/palace/ax05' }); group.add(tile);
    if(i===0){for(const [j,[x,y,angle]] of [[-.055,.08,-.42],[-.015,.02,.52],[.035,-.035,-.44],[.075,-.09,.38]].entries()){const p=addRelief(tile,'crack',j,[x,y,.055],[.035,.145,.035],reliefMaterial);p.rotation.z=angle;}}
    if(i===1){for(const [j,x] of [-.075,.075].entries())addRelief(tile,'double-ridge',j,[x,.02,.055],[.045,.24,.045],ridgeMaterial);}
    if(i===2){for(const [j,[x,y]] of [[-.075,.09],[-.015,.09],[.045,.09],[.045,.03],[.045,-.03],[-.015,-.03],[-.015,.03]].entries())addRelief(tile,'whorl',j,[x,y,.055],[.055,.05,.045],ridgeMaterial);}
    return tile;
  });
  const lamps = expected.map((_, i) => {
    const lamp = new Mesh(new BoxGeometry(.14, .07, .045), dark); lamp.name = `ax05-lock-indicator-${i}`;
    lamp.position.set((i - 1) * .3, .25, .13);
    lamp.userData.assetDescriptor = Object.freeze({ id: `goal-a/palace/ax05/lock-${i}`, owner: 'goal-a', domainId: 'underground/palace', spaceId: 'palace/side-alcove', state: 'S0-SX', prototypeId: 'warrior-palace/pattern-slot-light', kind: 'discrete-visual', states: ['unlocked', 'locked'], resourceOwner: 'goal-a/palace/ax05' }); group.add(lamp); return lamp;
  });
  parent.add(group);
  let state: PalacePatternState = Object.freeze({ status: 'idle', slot: 0, selected: 0, message: '石纹复位台：按开始后依次重排三枚纹样。' });
  const lockedRotations=[0,0,0];
  let disposed = false;
  function update(action: PalacePatternAction, foot: (R30Point & { domainId: string }) | undefined, aimed: boolean): PalacePatternState | false {
    if (disposed || !foot || foot.domainId !== 'underground/palace' || ![foot.east, foot.north, foot.height].every(Number.isFinite) ||
        Math.hypot(foot.east - world.east, foot.north - world.north, foot.height - world.height) > 2.4 || aimed !== true) return false;
    if (action === 'reset' || action === 'cancel') {lockedRotations.fill(0);state = Object.freeze({ status: 'idle', slot: 0, selected: 0, message: action === 'reset' ? '石纹已复位，可重排。' : '石纹练习已取消。' });}
    else if (action === 'start' && state.status === 'idle') state = Object.freeze({ status: 'active', slot: 0, selected: 0, message: `第1/3枚：${motifs[0]}，A/D旋转纹样，E确认。` });
    else if ((action === 'left' || action === 'right') && state.status === 'active') {
      const selected = ((state.selected + (action === 'left' ? 2 : 1)) % 3) as 0 | 1 | 2;
      state = Object.freeze({ ...state, selected, message: `第${state.slot + 1}/3枚 ${motifs[state.slot]}：旋至${motifs[selected]}后按E。` });
    } else if (action === 'confirm' && state.status === 'active') {
      if (state.selected !== expected[state.slot]) {lockedRotations.fill(0);state = Object.freeze({ status: 'active', slot: 0, selected: 0, message: '纹样不合：三枚次序复位，请重新对照。' });}
      else { lockedRotations[state.slot]=state.selected;const slot = state.slot + 1; state = Object.freeze({ status: slot === 3 ? 'success' : 'active', slot, selected: state.selected,
        message: slot === 3 ? '石纹复位完成：侧廊三枚纹样已对齐。按R重复。' : `纹样已确认，继续第${slot + 1}/3枚。` }); }
    }
    tiles.forEach((tile, i) => { tile.rotation.z = i < state.slot || state.status === 'success' ? lockedRotations[i]! * Math.PI / 3 : state.status === 'active' && i === state.slot ? state.selected * Math.PI / 3 : 0; });
    lamps.forEach((lamp, i) => { lamp.material = i < state.slot || state.status === 'success' ? markMaterials[1]! : dark; });
    return state;
  }
  return Object.freeze({ kind: 'ready' as const, group, local: Object.freeze(point), world: Object.freeze(world), getState: () => state,
    press: update,
    dispose() { if (disposed) return; disposed = true; group.removeFromParent(); board.geometry.dispose(); tiles.forEach((tile) => tile.geometry.dispose());framePieces.forEach(piece=>piece.geometry.dispose());motifParts.forEach(part=>part.geometry.dispose()); lamps.forEach((lamp) => lamp.geometry.dispose()); stone.dispose(); dark.dispose();frameMaterial.dispose();reliefMaterial.dispose();ridgeMaterial.dispose(); markMaterials.forEach((material) => material.dispose());for(const map of [rockMap,woodMap,ironMap])map.dispose(); group.clear(); },
  });
}
