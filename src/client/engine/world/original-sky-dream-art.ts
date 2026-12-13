import type {Entity} from 'playcanvas';
const names=['sky-city-dream-falling-petals','sky-city-dormitory-dream-windows','sky-city-dream-street-lanterns','sky-city-dream-resident-echoes'];
const previous=new WeakMap<Entity,boolean>();
/** Only the original exact GLB nodes. All dream-only visuals fail closed
 * until the authenticated current-domain snapshot arrives. */
export function syncOriginalSkyDream(roots:readonly Entity[],active:boolean){
 for(const root of roots){
  if(previous.get(root)===active)continue;
  // enabled getter includes parent hierarchy. Set the local flag even on a
  // staged/disabled root so the first mounted frame cannot expose stale art.
  for(const name of names){const node=root.findByName(name);if(node)node.enabled=active;}
  previous.set(root,active);
 }
}
