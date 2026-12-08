import type { Object3D } from 'three';
import type { mountMainSummitWingRack } from '../../../../../tools/voxel-tavern/town-blockout/main-summit-wing-rack';
import { createQ1SummitSourceProvider } from './q1-summit-source-provider';

/** A31's actual production chain. ZA22's direct extras rack is a different
 * owner; identical bounds do not make the two interchangeable. */
export const q1SummitWingOwnerPath = Object.freeze([
  'town-d2-r30-production', 'town-d2-r30-assembly',
  'town-d2-r30-summit-facilities', 'main-summit-wing-rack',
] as const);

type Rack = Pick<ReturnType<typeof mountMainSummitWingRack>, 'group' | 'blocked' | 'setClaimed'>;

/** D must supply the live native handle from its mounted facilities. This
 * adapter neither mounts another rack nor authorizes a claim. */
export function bindQ1SummitWingOwner(mountedScene: Object3D, production: Object3D, source: Rack) {
  let disposed = false, dirty = true, unique = false;
  let chain: Object3D[] = [];
  const observed = new Set<Object3D>();
  const invalidate = () => { dirty = true; };
  function removeListeners() {
    for (const node of observed) {
      node.removeEventListener('childadded', invalidate);
      node.removeEventListener('childremoved', invalidate);
    }
    observed.clear();
  }
  function rescan() {
    removeListeners();
    let racks = 0;
    mountedScene.traverse(node => {
      observed.add(node);
      node.addEventListener('childadded', invalidate);
      node.addEventListener('childremoved', invalidate);
      if (node.name === 'main-summit-wing-rack') racks++;
    });
    chain = [production];
    for (const name of q1SummitWingOwnerPath.slice(1)) {
      const children = chain.at(-1)!.children.filter(child => child.name === name);
      if (children.length !== 1) break;
      chain.push(children[0]!);
    }
    unique = racks === 1 && chain.length === q1SummitWingOwnerPath.length && chain.at(-1) === source.group;
    dirty = false;
  }
  function ownsSource() {
    if (disposed) return false;
    // Structural changes anywhere in the mounted scene invalidate the scan.
    // A stable collision query only walks the short owner/ancestor chains.
    if (dirty) rescan();
    if (!unique) return false;
    let root: Object3D | null = production;
    while (root && root !== mountedScene) root = root.parent;
    if (!root) return false;
    for (let index = 0; index < chain.length; index++) {
      if (chain[index]!.name !== q1SummitWingOwnerPath[index] ||
          index > 0 && chain[index]!.parent !== chain[index - 1]) return false;
    }
    return true;
  }
  if (!ownsSource()) { removeListeners(); return; }
  const provider = createQ1SummitSourceProvider(source);
  return {
    blocked(...args: Parameters<typeof provider.blocked>) {
      return ownsSource() ? provider.blocked(...args) : undefined;
    },
    /** Apply D's accepted state to the same native object used for collision. */
    applyClaimedState(claimed: boolean) {
      if (typeof claimed !== 'boolean' || !ownsSource()) return false;
      source.setClaimed(claimed);
      return true;
    },
    dispose() {
      disposed = true;
      removeListeners();
      chain = [];
    },
  };
}
