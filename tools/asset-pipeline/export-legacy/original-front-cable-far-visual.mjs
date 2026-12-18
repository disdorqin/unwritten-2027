/** Far-view original cable supports only. Original transforms and source buffer bytes are immutable. */
import {createHash} from 'node:crypto';
import {readGlb,splitRoot} from './town-glb-subtree-probe.mjs';

export const sourcePath='assets-source/world-v4/legacy/runtime/Scene_d-r30-front-cable-facilities.glb';
const sourceSha='a312d5ae35b7741bb46a2832655cf3f904e92163078610a7e0d813ca98a13a24';
export const farNodes=[13,16,19,21,23,25,27];
const counts=[199,111,65,26,195,257,108];
const identity=node=>['translation','rotation','scale','matrix'].every(key=>node[key]===undefined);
export function originalFarCableTowerVisual(bytes){
  if(createHash('sha256').update(bytes).digest('hex')!==sourceSha)throw Error('original cable source pin');
  const source=readGlb(bytes),j=source.json;
  const scene=j.scenes[j.scene??0],root=j.nodes[0],group=j.nodes[1];
  if(scene.nodes.length!==1||scene.nodes[0]!==0||!root.children.includes(1)||!identity(root)||!identity(group)||
     group.name!=='d-r30-front-cable-facilities')throw Error('original cable grouping');
  for(const [idx,id] of farNodes.entries()){
    const node=j.nodes[id],attrs=node.extensions?.EXT_mesh_gpu_instancing?.attributes;
    if(!group.children.includes(id)||!identity(node)||node.mesh!==2||node.children?.length||
       !/^ridge-cable-\d+,\d+-far$/.test(node.name)||!attrs||
       Object.keys(attrs).sort().join()!=='ROTATION,SCALE,TRANSLATION,_COLOR_0'||
       Object.values(attrs).some(a=>j.accessors[a].count!==counts[idx]))throw Error('original cable far tier '+id);
  }
  // The source also packs station sign textures and lights, none referenced by
  // the single selected tower cube material. Do not ship that unrelated data.
  const primitives=j.meshes[2].primitives;
  const ids=new Set(primitives.map(p=>p.material));
  if(ids.size!==1)throw Error('original tower material count');
  const material=j.materials[ids.values().next().value];
  if(/Texture/.test(JSON.stringify(material)))throw Error('original tower material is not untextured');
  for(const primitive of primitives)primitive.material=0;
  j.materials=[material];
  for(const key of ['textures','images','samplers','extensions'])delete j[key];
  j.extensionsUsed=['EXT_mesh_gpu_instancing'];
  j.extensionsRequired=['EXT_mesh_gpu_instancing'];
  group.children=farNodes.slice();
  return splitRoot(source,1).bytes;
}
