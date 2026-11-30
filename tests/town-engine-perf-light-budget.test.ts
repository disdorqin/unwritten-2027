import { PointLight, PerspectiveCamera, Scene } from 'three';
import { createLightBudget } from '../tools/voxel-tavern/town-blockout/engine-perf/adapters/light-budget';

function assert(condition: unknown, message: string): void {
  if (!condition) throw new Error(message);
}

// 1. Padding holds the total at the budget from the first tick.
{
  const scene = new Scene();
  const camera = new PerspectiveCamera();
  const budget = createLightBudget(scene, camera, { budget: 5 });
  budget.tick();
  assert(budget.stats().total === 5, 'empty scene must pad to budget');
  assert(budget.stats().padding === 5, 'empty scene padding must equal budget');
  budget.dispose();
}

// 2. Real lights replace padding one for one: total never grows.
{
  const scene = new Scene();
  const camera = new PerspectiveCamera();
  const budget = createLightBudget(scene, camera, { budget: 4 });
  const added: PointLight[] = [];
  for (let index = 0; index < 3; index += 1) {
    const light = new PointLight(0xffffff, 0);
    light.position.set(index, 0, 0);
    scene.add(light);
    added.push(light);
    budget.tick();
    assert(budget.stats().total === 4, 'total must stay at the budget while lights arrive');
    assert(budget.stats().kept === index + 1, 'kept must track added lights');
  }
  for (const light of added) light.removeFromParent();
  budget.tick();
  assert(budget.stats().padding === 4, 'padding must refill after removals');
  budget.dispose();
}

// 3. Over budget: the farthest real lights are hidden, total stays at budget,
//    and the nearest light stays visible.
{
  const scene = new Scene();
  const camera = new PerspectiveCamera();
  camera.position.set(0, 0, 0);
  camera.updateMatrixWorld(true);
  const budget = createLightBudget(scene, camera, { budget: 3 });
  const lights: PointLight[] = [];
  for (let index = 0; index < 6; index += 1) {
    const light = new PointLight(0xffffff, 0);
    light.position.set(index * 10, 0, 0);
    scene.add(light);
    lights.push(light);
  }
  budget.tick();
  assert(budget.stats().kept === 3, 'kept must equal the budget');
  assert(budget.stats().hidden === 3, 'three far lights must be hidden');
  assert(budget.stats().total === 3, 'total must stay at the budget');
  assert(lights[0]!.visible === true, 'nearest light must stay visible');
  assert(lights[5]!.visible === false, 'farthest light must be hidden');
  budget.dispose();
  assert(lights.every((light) => light.visible), 'dispose must restore culled lights');
}

// 4. Dispose removes every pooled light and any hidden real light comes back.
{
  const scene = new Scene();
  const camera = new PerspectiveCamera();
  const before = scene.children.length;
  const budget = createLightBudget(scene, camera, { budget: 8 });
  budget.tick();
  assert(scene.children.length === before + 8, 'pool must be mounted');
  budget.dispose();
  assert(scene.children.length === before, 'dispose must unbind the pool');
}

console.log('town-engine-perf-light-budget: ok');
