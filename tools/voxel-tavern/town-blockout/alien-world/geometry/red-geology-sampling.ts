import { CylinderGeometry, Group, Mesh, MeshStandardMaterial } from 'three';

export const RED_GEOLOGY_SEQUENCE = Object.freeze([2, 0, 1] as const);
export const RED_GEOLOGY_SAMPLES = Object.freeze(['玄武岩芯', '氧化层片', '玻璃质砾'] as const);
export const RED_GEOLOGY_LENSES = Object.freeze(['裂隙', '色带', '密度'] as const);
export type RedGeologyState = Readonly<{ status: 'idle' | 'active' | 'success'; sample: number; lens: 0 | 1 | 2; message: string }>;
export type RedGeologyAction = 'start' | 'left' | 'right' | 'analyze' | 'reset' | 'cancel';

/** Pure AX06 local activity state; does not create ore, inventory, rewards or persistent records. */
export function createRedGeologyState(): RedGeologyState { return Object.freeze({ status: 'idle', sample: 0, lens: 1, message: '地质采样待机：按 E 开始分辨三枚露头样本。' }); }
export function stepRedGeology(state: RedGeologyState, action: RedGeologyAction) {
  if (action === 'reset') return Object.freeze({ state: createRedGeologyState(), outcome: 'reset' as const });
  if (action === 'cancel') return Object.freeze({ state: Object.freeze({ ...createRedGeologyState(), message: '练习已取消，可重新开始。' }), outcome: 'cancelled' as const });
  if (action === 'start') return state.status === 'idle'
    ? Object.freeze({ state: Object.freeze({ ...state, status: 'active' as const, message: `样本 1/3：${RED_GEOLOGY_SAMPLES[0]}。A/D 选择分析镜，E 记录观察。` }), outcome: 'started' as const })
    : Object.freeze({ state, outcome: 'ignored' as const });
  if (state.status !== 'active') return Object.freeze({ state, outcome: 'ignored' as const });
  if (action === 'left' || action === 'right') {
    const lens = ((state.lens + (action === 'left' ? 2 : 1)) % 3) as 0 | 1 | 2;
    return Object.freeze({ state: Object.freeze({ ...state, lens, message: `样本 ${state.sample + 1}/3 · ${RED_GEOLOGY_SAMPLES[state.sample]}：当前${RED_GEOLOGY_LENSES[lens]}镜。` }), outcome: 'adjusted' as const });
  }
  if (state.lens !== RED_GEOLOGY_SEQUENCE[state.sample]) return Object.freeze({
    state: Object.freeze({ status: 'active' as const, sample: 0, lens: 1 as const, message: '观测特征不符：样本清单复位，请重新辨认。' }), outcome: 'retry' as const,
  });
  const sample = state.sample + 1;
  return Object.freeze({ state: Object.freeze({ status: sample === 3 ? 'success' as const : 'active' as const, sample, lens: state.lens,
    message: sample === 3 ? '采样完成：三枚岩芯特征已对照。按 R 可重复练习。' : `样本已记录；下一枚 ${sample + 1}/3：${RED_GEOLOGY_SAMPLES[sample]}。` }), outcome: sample === 3 ? 'success' as const : 'recorded' as const });
}

/** Actual visible three-specimen tray on the quarry station; all pieces are static local presentation. */
export function mountRedGeologySampleTray(parent: Group) {
  const group = new Group(); group.name = 'goal-a/red-quarry/ax06-sample-tray'; group.position.set(-8.1, .82, -5.35);
  const colors = ['#6a7071', '#a45d3e', '#b89463'];
  const materials = colors.map((color, i) => new MeshStandardMaterial({ color, roughness: .92, flatShading: true, emissive: color, emissiveIntensity: .05 + i * .025 }));
  const cores: Mesh[] = [];
  for (let i = 0; i < 3; i++) {
    const sample = new Mesh(new CylinderGeometry(.26, .34, .42 + i * .04, 6, 1), materials[i]!);
    sample.name = `ax06-rock-sample-${i}`; sample.rotation.z = (i - 1) * .13; sample.position.set(-.68 + i * .68, .18, 0);
    sample.userData.assetDescriptor = Object.freeze({ id: `goal-a/red-quarry/ax06/specimen-${i}`, owner: 'goal-a', domainId: 'alien-red-quarry', spaceId: 'power-station/geology-bench', state: 'S0', prototypeId: ['red-geology/basalt-core', 'red-geology/oxide-shard', 'red-geology/glass-gravel'][i], kind: 'static', resourceOwner: 'goal-a/red-quarry/ax06' });
    group.add(sample); cores.push(sample);
  }
  const lights = cores.map((_, i) => {
    const material = new MeshStandardMaterial({ color: '#5c6a69', emissive: '#182526', emissiveIntensity: .12 });
    const light = new Mesh(new CylinderGeometry(.09, .09, .055, 6), material);
    light.name = `ax06-sample-light-${i}`; light.position.set(-.68 + i * .68, -.05, .3);
    light.userData.assetDescriptor = Object.freeze({ id: `goal-a/red-quarry/ax06/indicator-${i}`, owner: 'goal-a', domainId: 'alien-red-quarry', spaceId: 'power-station/geology-bench', state: 'S0-SX', prototypeId: 'red-geology/sample-status-light', kind: 'discrete-visual', states: ['unseen', 'recorded'], resourceOwner: 'goal-a/red-quarry/ax06' });
    group.add(light); return light;
  });
  parent.add(group);
  const setState = (state: RedGeologyState) => {
    lights.forEach((light, i) => {
      const material = light.material as MeshStandardMaterial;
      const done = state.status === 'success' || i < state.sample;
      material.color.set(done ? '#9ce5c1' : state.sample === i && state.status === 'active' ? '#f2c66d' : '#5c6a69');
      material.emissive.set(done ? '#3d9066' : state.sample === i && state.status === 'active' ? '#9a6a1f' : '#182526');
      material.emissiveIntensity = done ? 1.2 : state.sample === i && state.status === 'active' ? .8 : .12;
    });
  };
  return Object.freeze({ group, setState, dispose() { group.removeFromParent(); for (const core of cores) core.geometry.dispose(); for (const light of lights) { light.geometry.dispose(); (light.material as MeshStandardMaterial).dispose(); } for (const material of materials) material.dispose(); group.clear(); } });
}

export function updateRedGeologyTrayState(group: Group, state: RedGeologyState): void {
  for (let i = 0; i < 3; i++) {
    const light = group.getObjectByName(`ax06-sample-light-${i}`);
    if (!(light instanceof Mesh) || !(light.material instanceof MeshStandardMaterial)) continue;
    const done = state.status === 'success' || i < state.sample;
    light.material.color.set(done ? '#9ce5c1' : state.sample === i && state.status === 'active' ? '#f2c66d' : '#5c6a69');
    light.material.emissive.set(done ? '#3d9066' : state.sample === i && state.status === 'active' ? '#9a6a1f' : '#182526');
    light.material.emissiveIntensity = done ? 1.2 : state.sample === i && state.status === 'active' ? .8 : .12;
  }
}
