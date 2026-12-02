import { BoxGeometry, Group, Mesh, MeshStandardMaterial } from 'three';

export type ForgePracticeStatus = 'idle' | 'active' | 'success';
export type ForgePracticeState = Readonly<{ status: ForgePracticeStatus; step: number; selected: 0 | 1 | 2; message: string }>;
export type ForgePracticeAction = 'start' | 'left' | 'right' | 'strike' | 'reset' | 'cancel';
const temperatures = Object.freeze(['冷却', '锻烧', '淬火'] as const);
const required = Object.freeze([0, 1, 2] as const);

/** A-only repeatable visual practice; it never calls the U7 forge authority or inventory. */
export function createWarriorForgePractice(parent: Group) {
  const group = new Group();
  group.name = 'goal-a/warrior-city/ax04-forge-practice';
  group.position.set(-2.32, 1.2, -5.08);
  const ingotMaterials = temperatures.map((_, i) => new MeshStandardMaterial({
    color: ['#547da2', '#c99b4d', '#d66a43'][i],
    emissive: ['#163350', '#684714', '#6c2516'][i], emissiveIntensity: 0.42, roughness: 0.47, metalness: 0.28,
  }));
  const ingot = new Mesh(new BoxGeometry(0.72, 0.18, 0.36), ingotMaterials[0]!);
  ingot.name = 'ax04-practice-ingot';
  ingot.userData.assetDescriptor = Object.freeze({ id: 'goal-a/warrior-city/ax04/practice-ingot', owner: 'goal-a', domainId: 'underground/warrior-city', spaceId: 'forge/anvil-top', state: 'S0-SX', prototypeId: 'warrior-forge-practice/temperature-ingot', kind: 'discrete-visual', states: temperatures, resourceOwner: 'goal-a/warrior-city/ax04' });
  group.add(ingot);
  const hitMaterial = new MeshStandardMaterial({ color: '#929ba2', metalness: 0.66, roughness: 0.32 });
  const hits: Mesh[] = [];
  for (let i = 0; i < 3; i++) {
    const hit = new Mesh(new BoxGeometry(0.18, 0.045, 0.07), hitMaterial);
    hit.name = `ax04-practice-hit-${i}`;
    hit.position.set(-0.2 + i * 0.2, 0.12, 0.12);
    hit.visible = false;
    hit.userData.assetDescriptor = Object.freeze({ id: `goal-a/warrior-city/ax04/hit-${i}`, owner: 'goal-a', domainId: 'underground/warrior-city', spaceId: 'forge/anvil-top', state: 'S0-SX', prototypeId: 'warrior-forge-practice/hammer-mark', kind: 'discrete-visual', states: ['unstruck', 'struck'], resourceOwner: 'goal-a/warrior-city/ax04' });
    group.add(hit); hits.push(hit);
  }
  const statusMaterial = new MeshStandardMaterial({ color: '#54746f', emissive: '#14332d', emissiveIntensity: 0.25 });
  const status = new Mesh(new BoxGeometry(0.56, 0.055, 0.045), statusMaterial);
  status.name = 'ax04-practice-status-strip';
  status.position.set(0, 0.14, -0.2);
  group.add(status);
  parent.add(group);
  let state: ForgePracticeState = Object.freeze({ status: 'idle', step: 0, selected: 1, message: '练习待机：按开始后依次冷却、锻烧、淬火。' });
  const expected = [0, 1, 2] as const;
  function update(action: ForgePracticeAction): ForgePracticeState {
    if (action === 'reset' || action === 'cancel') {
      state = Object.freeze({ status: 'idle', step: 0, selected: 1, message: action === 'reset' ? '练习已复位，可再次开始。' : '练习已取消，可再次开始。' });
    } else if (action === 'start' && state.status === 'idle') {
      state = Object.freeze({ status: 'active', step: 0, selected: 1, message: '开始练习：A/D 选择温窗，E 检查锻造节奏。' });
    } else if ((action === 'left' || action === 'right') && state.status === 'active') {
      const selected = ((state.selected + (action === 'left' ? 2 : 1)) % 3) as 0 | 1 | 2;
      state = Object.freeze({ ...state, selected, message: `当前温窗：${temperatures[selected]}，按 E 检查。` });
    } else if (action === 'strike' && state.status === 'active') {
      if (state.selected !== expected[state.step]) {
        state = Object.freeze({ status: 'active', step: 0, selected: 1, message: '温窗错位：练习已重置，请从冷却重新来。' });
      } else {
        const step = state.step + 1;
        state = Object.freeze({ status: step === 3 ? 'success' : 'active', step, selected: state.selected,
          message: step === 3 ? '练习完成：三段温窗与锤击节奏吻合。按 R 重复。' : `第 ${step}/3 段完成：下一段 ${temperatures[expected[step]!] }。` });
      }
    }
  const band = state.status === 'success' ? 2 : state.selected;
    ingot.material = ingotMaterials[state.status === 'success' ? 2 : band]!;
    hits.forEach((hit, index) => { hit.visible = index < state.step; });
    statusMaterial.color.copy(ingotMaterials[band]!.color);
    statusMaterial.emissive.copy(ingotMaterials[band]!.emissive);
    statusMaterial.emissiveIntensity = state.status === 'success' ? 1.25 : 0.55;
    return state;
  }
  return Object.freeze({ group, getState: () => state, press: update,
    dispose() {
      group.removeFromParent();
      ingot.geometry.dispose();
      for (const hit of hits) hit.geometry.dispose();
      status.geometry.dispose();
      for (const material of [...ingotMaterials, hitMaterial, statusMaterial]) material.dispose();
      group.clear();
    },
  });
}
