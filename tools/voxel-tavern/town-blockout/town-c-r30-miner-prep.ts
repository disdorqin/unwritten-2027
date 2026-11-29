import { BoxGeometry, Group, Mesh, MeshStandardMaterial } from 'three';
import type { UndergroundMainlinePoint } from '../../../src/shared/underground-mainline-track.js';

export type MinerPrepState = Readonly<{ status: 'idle' | 'active' | 'success'; step: number; message: string }>;
export type MinerPrepItem = 'boots' | 'lamp' | 'pick';
const order: readonly MinerPrepItem[] = Object.freeze(['boots', 'lamp', 'pick']);

/** A-owned local preparation activity; it does not grant inventory or mining authority. */
export function mountR30MinerPrep(parent: Group, camp: UndergroundMainlinePoint,
  supports: (point: UndergroundMainlinePoint, radius: number, height: number) => boolean) {
  const places = [4, -4, 5, -5].map((east) => ({ east: camp.east + east, north: camp.north, height: camp.height }));
  const site = places.find((point) => supports(point, .27, 1.8));
  if (!site) return { kind: 'blocked' as const, reason: 'no supported miner-prep bay beside the camp rail' };
  const group = new Group();
  group.name = 'goal-a/underground/mine/ax01-miner-prep';
  group.position.set(site.east, site.height, -site.north);
  const wood = new MeshStandardMaterial({ color: '#634b35', roughness: .93 });
  const iron = new MeshStandardMaterial({ color: '#59636a', metalness: .42, roughness: .58 });
  const inactive = new MeshStandardMaterial({ color: '#41474b', emissive: '#14191b', roughness: .7 });
  const active = new MeshStandardMaterial({ color: '#82c6a3', emissive: '#205d41', emissiveIntensity: .85, roughness: .5 });
  const geo = new BoxGeometry();
  const add = (name: string, material: MeshStandardMaterial, position: readonly [number, number, number], size: readonly [number, number, number], id: string, kind: string) => {
    const mesh = new Mesh(geo, material);
    mesh.name = name; mesh.position.set(...position); mesh.scale.set(...size);
    mesh.userData.assetDescriptor = Object.freeze({ id, owner: 'goal-a', domainId: 'underground/mine', spaceId: 'camp/miner-prep-bay', state: 'S0-SX', prototypeId: `miner-prep/${kind}`, kind: 'discrete-visual', states: ['unprepared', 'prepared'], resourceOwner: 'goal-a/underground/mine/ax01' });
    group.add(mesh); return mesh;
  };
  add('ax01-prep-bench', wood, [0, .48, 0], [2.7, .95, 1.05], 'goal-a/mine/ax01/bench', 'voxel-prep-bench');
  add('ax01-shelf', wood, [0, 1.35, -.34], [2.6, .12, .36], 'goal-a/mine/ax01/shelf', 'voxel-tool-shelf');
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
  return Object.freeze({ kind: 'ready' as const, group, site: Object.freeze(site), getState: () => state, press,
    dispose() { group.removeFromParent(); geo.dispose(); for (const material of [wood, iron, inactive, active]) material.dispose(); group.clear(); },
  });
}
