import { BoxGeometry, Group, Mesh, MeshStandardMaterial } from 'three';
import type { UndergroundMainlinePoint } from '../../../src/shared/underground-mainline-track.js';
import {makeCampGrain} from './town-c-r30-camp-art.js';

export type MinerPrepState = Readonly<{ status: 'idle' | 'active' | 'success'; step: number; message: string }>;
export type MinerPrepItem = 'boots' | 'lamp' | 'pick';
const order: readonly MinerPrepItem[] = Object.freeze(['boots', 'lamp', 'pick']);

/** A-owned local preparation activity; it does not grant inventory or mining authority. */
export function mountR30MinerPrep(parent: Group, camp: UndergroundMainlinePoint,
  supports: (point: UndergroundMainlinePoint, radius: number, height: number) => boolean) {
  const places = [4, -4, 5, -5].map((east) => ({ east: camp.east + east, north: camp.north, height: camp.height }));
  const site = places.find((point) => supports(point, .27, 1.8));
  if (!site) return { kind: 'blocked' as const, reason: 'no supported miner-prep bay beside the camp rail' };
  const crateSites=[-1,1].map(side=>({side,east:site.east+side*1.75,north:site.north+2,height:site.height,localZ:-2}))
    .filter(point=>supports(point,.43,.62));
  const group = new Group();
  group.name = 'goal-a/underground/mine/ax01-miner-prep';
  group.position.set(site.east, site.height, -site.north);
  const woodMap=makeCampGrain('wood'),ironMap=makeCampGrain('iron'),neutralMap=makeCampGrain('neutral');
  // Local material contrast lets the existing headlamp/workbench read at the
  // low ambient levels used by the mine; geometry, light budget and gameplay
  // state stay unchanged.
  const wood = new MeshStandardMaterial({ color: '#806447',map:woodMap, roughness: .93 });
  const iron = new MeshStandardMaterial({ color: '#82929a',map:ironMap, metalness: .34, roughness: .58 });
  const inactive = new MeshStandardMaterial({ color: '#596267',map:neutralMap, emissive: '#20282b', emissiveIntensity:.35, roughness: .7 });
  const active = new MeshStandardMaterial({ color: '#82c6a3',map:ironMap, emissive: '#205d41', emissiveIntensity: .85, roughness: .5 });
  const geo = new BoxGeometry();
  const add = (name: string, material: MeshStandardMaterial, position: readonly [number, number, number], size: readonly [number, number, number], id: string, kind: string, assetState:'S0'|'S2'='S2') => {
    const mesh = new Mesh(geo, material);
    mesh.name = name; mesh.position.set(...position); mesh.scale.set(...size);
    mesh.userData.assetDescriptor = Object.freeze({ id, owner: 'goal-a', domainId: 'underground/mine', spaceId: 'camp/miner-prep-bay', state:assetState, renderClass:assetState, prototypeId: `miner-prep/${kind}`, kind:assetState==='S0'?'static-visual':'discrete-visual', states:assetState==='S0'?['fixed']:['unprepared','prepared'], resourceOwner: 'goal-a/underground/mine/ax01' });
    group.add(mesh); return mesh;
  };
  add('ax01-prep-bench', wood, [0, .88, 0], [2.7, .20, 1.05], 'goal-a/mine/ax01/bench', 'voxel-prep-bench','S0');
  for(const x of [-1.16,1.16])for(const z of [-.39,.39])
    add(`ax01-bench-leg-${x}-${z}`,wood,[x,.43,z],[.18,.86,.18],`goal-a/mine/ax01/bench-leg-${x}-${z}`,'voxel-bench-leg','S0');
  add('ax01-bench-front-stretcher',wood,[0,.28,.39],[2.22,.12,.12],'goal-a/mine/ax01/bench-front-stretcher','voxel-bench-stretcher','S0');
  add('ax01-bench-side-stretcher-left',wood,[-1.16,.28,0],[.12,.12,.72],'goal-a/mine/ax01/bench-side-stretcher-left','voxel-bench-stretcher','S0');
  add('ax01-bench-side-stretcher-right',wood,[1.16,.28,0],[.12,.12,.72],'goal-a/mine/ax01/bench-side-stretcher-right','voxel-bench-stretcher','S0');
  add('ax01-shelf', wood, [0, 1.35, -.34], [2.6, .12, .36], 'goal-a/mine/ax01/shelf', 'voxel-tool-shelf','S0');
  for(const x of [-1.12,1.12])add(`ax01-shelf-bracket-${x}`,iron,[x,1.18,-.32],[.09,.34,.12],`goal-a/mine/ax01/shelf-bracket-${x}`,'voxel-shelf-bracket','S0');
  for(const point of crateSites){
    const x=point.side*1.75,z=point.localZ,id=point.side<0?'left':'right';
    add(`ax01-supply-crate-${id}`,wood,[x,.30,z],[.58,.60,.58],`goal-a/mine/ax01/supply-crate-${id}`,'voxel-supply-crate','S0');
    for(const offset of [-.20,.20])add(`ax01-supply-crate-${id}-iron-band-${offset}`,iron,[x+offset,.30,z-.294],[.055,.62,.045],`goal-a/mine/ax01/supply-crate-${id}-band-${offset}`,'voxel-crate-band','S0');
  }
  // Wall-tied lean-to roof turns the station into a repair shed without
  // adding ground posts to the narrow supported haulage bay.
  for(const x of [-1.22,1.22])add(`ax01-shed-upright-${x}`,wood,[x,1.83,-.53],[.12,1.02,.13],`goal-a/mine/ax01/shed-upright-${x}`,'voxel-shed-upright','S0');
  add('ax01-shed-wall-beam',wood,[0,2.31,-.53],[2.76,.14,.16],'goal-a/mine/ax01/shed-wall-beam','voxel-shed-beam','S0');
  // Compact wall-mounted boot locker and three iron tool hooks make the
  // existing shelf read as storage, while remaining above the standing sweep.
  add('ax01-boot-locker-case',wood,[-.84,1.70,-.34],[.48,.54,.36],'goal-a/mine/ax01/boot-locker-case','voxel-boot-locker','S0');
  for(const side of [-1,1]){
    add(`ax01-boot-locker-door-${side}`,wood,[-.84+side*.115,1.70,-.145],[.215,.49,.035],`goal-a/mine/ax01/boot-locker-door-${side}`,'voxel-boot-locker-door','S0');
    add(`ax01-boot-locker-handle-${side}`,iron,[-.84+side*.115,1.70,-.115],[.035,.12,.035],`goal-a/mine/ax01/boot-locker-handle-${side}`,'voxel-boot-locker-handle','S0');
  }
  for(const x of [.18,.48,.78]){
    add(`ax01-tool-hook-${x}`,iron,[x,1.67,-.58],[.06,.20,.08],`goal-a/mine/ax01/tool-hook-${x}`,'voxel-tool-hook','S0');
    add(`ax01-tool-hook-tip-${x}`,iron,[x,1.57,-.51],[.06,.05,.16],`goal-a/mine/ax01/tool-hook-tip-${x}`,'voxel-tool-hook-tip','S0');
  }
  for(const x of [-1.02,0,1.02])add(`ax01-shed-roof-plank-${x}`,wood,[x,2.25,.10],[.98,.11,1.36],`goal-a/mine/ax01/shed-roof-plank-${x}`,'voxel-shed-roof','S0');
  // Supported rest surface, shift card and cup atop the existing right supply crate.
  if(crateSites.some(point=>point.side===1)){
    add('ax01-rest-table-top',wood,[1.75,.66,-2],[.56,.08,.56],'goal-a/mine/ax01/rest-table-top','voxel-rest-table','S0');
    for(const x of [1.51,1.99])add(`ax01-rest-table-edge-${x}`,iron,[x,.66,-2],[.035,.10,.56],`goal-a/mine/ax01/rest-table-edge-${x}`,'voxel-table-edge','S0');
    add('ax01-rest-table-cup',iron,[1.62,.75,-2],[.10,.10,.10],'goal-a/mine/ax01/rest-table-cup','voxel-rest-cup','S0');
    add('ax01-rest-table-shift-card',wood,[1.84,.71,-2],[.18,.025,.26],'goal-a/mine/ax01/rest-table-shift-card','voxel-shift-card','S0');
  }
  for(const x of [-1.02,0,1.02])add(`ax01-shed-roof-iron-cap-${x}`,iron,[x,2.32,-.50],[.09,.04,.18],`goal-a/mine/ax01/shed-roof-iron-cap-${x}`,'voxel-shed-strap','S0');
  // An open stone-sample tray sits on the work surface; it is dressing, not loot.
  add('ax01-ore-tray-base',iron,[1.02,1.02,.24],[.52,.08,.40],'goal-a/mine/ax01/ore-tray-base','voxel-ore-tray','S0');
  for(const [x,z] of [[.77,.24],[1.27,.24],[1.02,.42],[1.02,.06]] as const)
    add(`ax01-ore-tray-rim-${x}-${z}`,wood,[x,1.10,z],[.035,.12,x===1.02?.40:.035],'goal-a/mine/ax01/ore-tray-rim','voxel-ore-tray-rim','S0');
  for(const [i,x] of [-.12,0,.12].entries())add(`ax01-ore-sample-${i}`,iron,[1.02+x,1.11,.24],[.085,.06,.09],`goal-a/mine/ax01/ore-sample-${i}`,'voxel-ore-sample','S0');
  const props: Record<MinerPrepItem, Mesh> = {
    boots: add('ax01-item-boots', iron, [-.72, 1.05, -.04], [.42, .24, .55], 'goal-a/mine/ax01/boots', 'work-boots'),
    lamp: add('ax01-item-lamp', inactive, [0, 1.05, -.04], [.34, .34, .34], 'goal-a/mine/ax01/lamp', 'head-lamp'),
    pick: add('ax01-item-pick', iron, [.72, 1.05, -.04], [.62, .08, .12], 'goal-a/mine/ax01/pick', 'survey-pick'),
  };
  const markers: Record<MinerPrepItem, Mesh> = {
    boots: add('ax01-slot-boots', inactive, [-.72, 1.45, -.3], [.3, .07, .06], 'goal-a/mine/ax01/slot-boots', 'slot-indicator'),
    lamp: add('ax01-slot-lamp', inactive, [0, 1.45, -.3], [.3, .07, .06], 'goal-a/mine/ax01/slot-lamp', 'slot-indicator'),
    pick: add('ax01-slot-pick', inactive, [.72, 1.45, -.3], [.3, .07, .06], 'goal-a/mine/ax01/slot-pick', 'slot-indicator'),
  };
  parent.add(group);
  let state: MinerPrepState = Object.freeze({ status: 'idle', step: 0, message: '矿工准备站：开始后依次归位靴具、头灯、探矿镐。' });
  function press(action: 'start' | 'place' | 'reset' | 'cancel', item?: MinerPrepItem): MinerPrepState {
    if (action === 'reset' || action === 'cancel') state = Object.freeze({ status: 'idle', step: 0, message: action === 'reset' ? '准备站已复位，可重复体验。' : '准备已取消，可重新开始。' });
    else if (action === 'start' && state.status === 'idle') state = Object.freeze({ status: 'active', step: 0, message: '准备中：先归位靴具。' });
    else if (action === 'place' && state.status === 'active') {
      if (item !== order[state.step]) state = Object.freeze({ status: 'active', step: 0, message: '顺序不对：清单复位，从靴具开始。' });
      else {
        const step = state.step + 1;
        state = Object.freeze({ status: step === order.length ? 'success' : 'active', step,
          message: step === order.length ? '准备完成：靴具、头灯、探矿镐均已检查。按 R 重复。' : `已检查 ${item}；下一件 ${order[step]}。` });
      }
    }
    for (let i = 0; i < order.length; i++) {
      const key = order[i]!;
      const done = state.status === 'success' || i < state.step;
      markers[key]!.material = done ? active : inactive;
      props[key]!.material = done ? active : iron;
    }
    return state;
  }
  const colliders=Object.freeze(crateSites.map(point=>Object.freeze({
    min:Object.freeze([point.east-.29,point.height,-point.north-.29]),
    max:Object.freeze([point.east+.29,point.height+(point.side===1&&crateSites.some(candidate=>candidate.side===1)?.70:.60),-point.north+.29]),
  })));
  function blocks(east:number,north:number,y:number,radius:number,height:number){
    if(![east,north,y,radius,height].every(Number.isFinite)||radius<=0||height<=0)return true;
    for(const box of colliders){
      if(box.max[1]!>y+.025&&box.min[1]!<y+height&&Math.hypot(
        Math.max(0,box.min[0]!-east,east-box.max[0]!),Math.max(0,box.min[2]!+north,-north-box.max[2]!))<radius)return true;
    }
    return false;
  }
  return Object.freeze({ kind: 'ready' as const, group, site: Object.freeze(site),colliders,blocks, getState: () => state, press,
    dispose() { group.removeFromParent(); geo.dispose(); for (const material of [wood, iron, inactive, active]) material.dispose();for(const map of [woodMap,ironMap,neutralMap])map.dispose(); group.clear(); },
  });
}
