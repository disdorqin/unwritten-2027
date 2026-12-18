import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { pathToFileURL } from 'node:url';
const DEFAULT_INPUT = 'assets-source/world-v4/legacy/glb/uw.town.town-street.original-town-walk.01.glb';

export function readGlb(bytes) {
  if (bytes.toString('ascii', 0, 4) !== 'glTF' || bytes.readUInt32LE(4) !== 2 || bytes.readUInt32LE(8) !== bytes.length) throw Error('invalid GLB v2');
  let offset = 12, json, bin;
  while (offset < bytes.length) {
    const length = bytes.readUInt32LE(offset), kind = bytes.toString('ascii', offset + 4, offset + 8);
    const body = bytes.subarray(offset + 8, offset + 8 + length);
    if (kind === 'JSON') json = JSON.parse(body.toString('utf8').trimEnd());
    else if (kind === 'BIN\0') bin = body;
    else throw Error(`unknown GLB chunk ${kind}`);
    offset += 8 + length;
  }
  if (!json || !bin || json.buffers?.length !== 1 || json.buffers[0].byteLength > bin.length) throw Error('GLB missing JSON/BIN buffer');
  return { json, bin };
}

export function writeGlb(json, bin) {
  const jsonBytes = Buffer.from(JSON.stringify(json));
  const jsonLength = Math.ceil(jsonBytes.length / 4) * 4, binLength = Math.ceil(bin.length / 4) * 4;
  const out = Buffer.alloc(12 + 8 + jsonLength + 8 + binLength);
  out.write('glTF', 0); out.writeUInt32LE(2, 4); out.writeUInt32LE(out.length, 8);
  out.writeUInt32LE(jsonLength, 12); out.write('JSON', 16); jsonBytes.copy(out, 20); out.fill(0x20, 20 + jsonBytes.length, 20 + jsonLength);
  const binAt = 20 + jsonLength; out.writeUInt32LE(binLength, binAt); out.write('BIN\0', binAt + 4); bin.copy(out, binAt + 8);
  return out;
}

const COMPONENTS = new Map([[5120, [1, 'readInt8']], [5121, [1, 'readUInt8']], [5122, [2, 'readInt16LE']],
  [5123, [2, 'readUInt16LE']], [5125, [4, 'readUInt32LE']], [5126, [4, 'readFloatLE']]]);
const TYPE_WIDTH = new Map([['SCALAR',1],['VEC2',2],['VEC3',3],['VEC4',4],['MAT2',4],['MAT3',9],['MAT4',16]]);
function readAccessorRows(source, id) {
  const accessor = source.json.accessors[id], view = source.json.bufferViews[accessor.bufferView], [size, getter] = COMPONENTS.get(accessor.componentType) ?? [];
  const width = TYPE_WIDTH.get(accessor.type);
  if (!accessor || !view || !size || !width || accessor.sparse) throw Error(`unsupported transform accessor ${id}`);
  const stride = view.byteStride ?? size * width, offset = (view.byteOffset ?? 0) + (accessor.byteOffset ?? 0);
  const result = [];
  for (let row=0; row<accessor.count; row++) {
    const values=[];
    for(let col=0;col<width;col++){
      let value=source.bin[getter](offset+row*stride+col*size,true);
      if(accessor.normalized){
        if(accessor.componentType===5120)value=Math.max(value/127,-1);
        else if(accessor.componentType===5121)value/=255;
        else if(accessor.componentType===5122)value=Math.max(value/32767,-1);
        else if(accessor.componentType===5123)value/=65535;
      }
      values.push(value);
    }
    result.push(values);
  }
  return result;
}
function identity(){return [1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]}
function multiply(a,b){const o=Array(16).fill(0);for(let c=0;c<4;c++)for(let r=0;r<4;r++)for(let k=0;k<4;k++)o[c*4+r]+=a[k*4+r]*b[c*4+k];return o}
function nodeMatrix(node){
  if(node.matrix)return node.matrix;
  const [x,y,z,w]=node.rotation??[0,0,0,1],[sx,sy,sz]=node.scale??[1,1,1],[tx,ty,tz]=node.translation??[0,0,0];
  const xx=x*x,yy=y*y,zz=z*z,xy=x*y,xz=x*z,yz=y*z,wx=w*x,wy=w*y,wz=w*z;
  return [(1-2*(yy+zz))*sx,(2*(xy+wz))*sx,(2*(xz-wy))*sx,0,
    (2*(xy-wz))*sy,(1-2*(xx+zz))*sy,(2*(yz+wx))*sy,0,
    (2*(xz+wy))*sz,(2*(yz-wx))*sz,(1-2*(xx+yy))*sz,0,tx,ty,tz,1];
}
function transformPoint(m,p){const [x,y,z]=p;return [m[0]*x+m[4]*y+m[8]*z+m[12],m[1]*x+m[5]*y+m[9]*z+m[13],m[2]*x+m[6]*y+m[10]*z+m[14]]}
function quaternionMatrix(q=[0,0,0,1],s=[1,1,1],t=[0,0,0]){const m=nodeMatrix({rotation:q,scale:s,translation:t});if(!m.every(Number.isFinite))throw Error(`bad instancing transform q=${JSON.stringify(q)} s=${JSON.stringify(s)} t=${JSON.stringify(t)}`);return m}
function measureRootBounds(source,rootId){
  const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];let samples=0,ignoredDegenerateInstances=0;
  const includePoint=p=>{samples++;if(!p.every(Number.isFinite))throw Error(`non-finite subtree transform ${rootId}: ${JSON.stringify(p)}`);for(let a=0;a<3;a++){min[a]=Math.min(min[a],p[a]);max[a]=Math.max(max[a],p[a])}};
  const include=(meshId,matrix)=>{
    for(const primitive of source.json.meshes[meshId].primitives){
      const pos=source.json.accessors[primitive.attributes?.POSITION];
      if(!pos?.min||!pos?.max)throw Error(`missing POSITION bounds under root ${rootId}`);
      for(const x of [pos.min[0],pos.max[0]])for(const y of [pos.min[1],pos.max[1]])for(const z of [pos.min[2],pos.max[2]]){const p=transformPoint(matrix,[x,y,z]);if(!p.every(Number.isFinite))throw Error(`non-finite subtree matrix ${rootId}: ${JSON.stringify(matrix)}`);includePoint(p)}
    }
  };
  const visit=(nodeId,parent)=>{
    const node=source.json.nodes[nodeId],world=multiply(parent,nodeMatrix(node));
    if(node.mesh!==undefined){
      const ext=node.extensions?.EXT_mesh_gpu_instancing?.attributes;
      if(ext){
        const ts=ext.TRANSLATION===undefined?undefined:readAccessorRows(source,ext.TRANSLATION),rs=ext.ROTATION===undefined?undefined:readAccessorRows(source,ext.ROTATION),ss=ext.SCALE===undefined?undefined:readAccessorRows(source,ext.SCALE);
        const count=source.json.accessors[ext.TRANSLATION??ext.ROTATION??ext.SCALE].count;
        for(let i=0;i<count;i++){
          const q=rs?.[i]??[0,0,0,1],s=ss?.[i]??[1,1,1],t=ts?.[i]??[0,0,0];
          // The source clock-face instancing array contains NaN quaternions
          // only alongside an exact zero scale: those authored instances are
          // non-rendering placeholders. Preserve the bytes in split GLBs, but
          // do not contaminate spatial bounds with their undefined transforms.
          if(s.every(x=>x===0)&&q.some(x=>!Number.isFinite(x))){ignoredDegenerateInstances++;continue;}
          try{include(node.mesh,multiply(world,quaternionMatrix(q,s,t)))}catch(error){throw Error(`invalid instancing node ${nodeId} row ${i} attrs=${JSON.stringify(ext)}: ${String(error)}`)}
        }
      }else include(node.mesh,world);
    }
    for(const child of node.children??[])visit(child,world);
  };
  const scene=source.json.scenes[source.json.scene??0];
  if(scene.nodes.length!==1)throw Error('town subtree probe requires one authored scene-root transform');
  visit(rootId,nodeMatrix(source.json.nodes[scene.nodes[0]]));
  if(!Number.isFinite(min[0]))throw Error(`subtree has no measurable geometry: ${rootId}; samples=${samples}; min=${JSON.stringify(min)}; max=${JSON.stringify(max)}`);
  return {bounds:{min,max},ignoredDegenerateInstances};
}
function gltfBoundsToEnh({min,max}){
  return {min:[min[0],-max[2],min[1]],max:[max[0],-min[2],max[1]]};
}

export function splitRoot(source, rootId) {
  const { json: src, bin } = source;
  if (src.animations?.length || src.skins?.length) throw Error('town subtree probe requires explicit animation/skin remapping before splitting');
  const nodeIds = new Set();
  const visit = id => { if (nodeIds.has(id)) throw Error(`node reused in source tree: ${id}`); nodeIds.add(id); for (const child of src.nodes[id].children ?? []) visit(child); };
  visit(rootId);
  const nodeMap = new Map([...nodeIds].sort((a, b) => a - b).map((id, index) => [id, index]));
  const meshIds = new Set([...nodeIds].flatMap(id => src.nodes[id].mesh === undefined ? [] : [src.nodes[id].mesh]));
  const meshMap = new Map([...meshIds].sort((a, b) => a - b).map((id, index) => [id, index]));
  const accessorIds = new Set();
  const addAccessor = id => { if (id !== undefined) accessorIds.add(id); };
  for (const id of nodeIds) {
    const n = src.nodes[id];
    for (const a of Object.values(n.extensions?.EXT_mesh_gpu_instancing?.attributes ?? {})) addAccessor(a);
  }
  for (const id of meshIds) for (const p of src.meshes[id].primitives) {
    for (const a of Object.values(p.attributes ?? {})) addAccessor(a);
    addAccessor(p.indices);
    for (const target of p.targets ?? []) for (const a of Object.values(target)) addAccessor(a);
  }
  // Sparse metadata points at bufferViews, not accessors; keep these separate.
  const viewIds = new Set();
  for (const id of accessorIds) {
    const a = src.accessors[id];
    if (a.bufferView !== undefined) viewIds.add(a.bufferView);
    if (a.sparse) { viewIds.add(a.sparse.indices.bufferView); viewIds.add(a.sparse.values.bufferView); }
  }
  for (const image of src.images ?? []) if (image.bufferView !== undefined) viewIds.add(image.bufferView);
  const viewMap = new Map(), blocks = []; let size = 0;
  for (const id of [...viewIds].sort((a, b) => a - b)) {
    const v = src.bufferViews[id], start = v.byteOffset ?? 0, length = v.byteLength;
    if (!Number.isSafeInteger(length) || start < 0 || start + length > bin.length) throw Error(`bufferView out of range: ${id}`);
    size = Math.ceil(size / 4) * 4; viewMap.set(id, { index: blocks.length, byteOffset: size });
    blocks.push(bin.subarray(start, start + length)); size += length;
  }
  const newBin = Buffer.alloc(size); let cursor = 0;
  for (let i = 0; i < blocks.length; i++) { cursor = Math.ceil(cursor / 4) * 4; blocks[i].copy(newBin, cursor); cursor += blocks[i].length; }
  const accessorMap = new Map([...accessorIds].sort((a, b) => a - b).map((id, index) => [id, index]));
  const newViews = [...viewIds].sort((a, b) => a - b).map(id => {
    const v = src.bufferViews[id], m = viewMap.get(id); return { ...v, buffer: 0, byteOffset: m.byteOffset };
  });
  const newAccessors = [...accessorIds].sort((a, b) => a - b).map(id => {
    const a = structuredClone(src.accessors[id]);
    if (a.bufferView !== undefined) a.bufferView = viewMap.get(a.bufferView).index;
    if (a.sparse) { a.sparse.indices.bufferView = viewMap.get(a.sparse.indices.bufferView).index; a.sparse.values.bufferView = viewMap.get(a.sparse.values.bufferView).index; }
    return a;
  });
  const newNodes = [...nodeIds].sort((a, b) => a - b).map(id => {
    const n = structuredClone(src.nodes[id]);
    if (n.children) n.children = n.children.map(child => nodeMap.get(child));
    if (n.mesh !== undefined) n.mesh = meshMap.get(n.mesh);
    const attrs = n.extensions?.EXT_mesh_gpu_instancing?.attributes;
    if (attrs) for (const key of Object.keys(attrs)) attrs[key] = accessorMap.get(attrs[key]);
    return n;
  });
  const newMeshes = [...meshIds].sort((a, b) => a - b).map(id => {
    const mesh = structuredClone(src.meshes[id]);
    for (const primitive of mesh.primitives) {
      for (const key of Object.keys(primitive.attributes ?? {})) primitive.attributes[key] = accessorMap.get(primitive.attributes[key]);
      if (primitive.indices !== undefined) primitive.indices = accessorMap.get(primitive.indices);
      for (const target of primitive.targets ?? []) for (const key of Object.keys(target)) target[key] = accessorMap.get(target[key]);
    }
    return mesh;
  });
  const scene=src.scenes[src.scene??0],sceneRoots=scene.nodes;
  if(sceneRoots.length!==1)throw Error('town subtree probe requires one authored scene-root transform');
  const sceneRoot=structuredClone(src.nodes[sceneRoots[0]]);sceneRoot.children=[nodeMap.get(rootId)];
  const syntheticSceneRootId=newNodes.length;newNodes.push(sceneRoot);
  const json = { ...structuredClone(src), scenes: [{ ...structuredClone(scene), nodes: [syntheticSceneRootId] }], scene: 0,
    nodes: newNodes, meshes: newMeshes, accessors: newAccessors, bufferViews: newViews, buffers: [{ byteLength: newBin.length }] };
  const bytes = writeGlb(json, newBin), roundTrip = readGlb(bytes);
  if (roundTrip.json.nodes.length !== nodeIds.size+1 || roundTrip.json.meshes.length !== meshIds.size || roundTrip.json.accessors.length !== accessorIds.size) throw Error('split GLB reference closure mismatch');
  for (const oldId of [...viewIds].sort((a, b) => a - b)) {
    const oldView = src.bufferViews[oldId], newView = roundTrip.json.bufferViews[viewMap.get(oldId).index];
    const oldBytes = bin.subarray(oldView.byteOffset ?? 0, (oldView.byteOffset ?? 0) + oldView.byteLength);
    const newBytes = roundTrip.bin.subarray(newView.byteOffset ?? 0, (newView.byteOffset ?? 0) + newView.byteLength);
    if (!oldBytes.equals(newBytes)) throw Error(`split GLB changed bufferView bytes ${oldId}`);
  }
  return { bytes, nodeIds, meshIds, accessorIds, bufferViewIds: viewIds };
}

function srcMeshMaterialIds(json, meshId) { return json.meshes[meshId].primitives.map(p => p.material).filter(Number.isSafeInteger); }
function slug(name, id) { return `${String(name || 'unnamed').toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${id}`.replace(/^-|-$/g, ''); }

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
const args = process.argv.slice(2), inputArg = args.find(x => !x.startsWith('--'));
const writeSplit = args.includes('--write-split'), outDirArg = writeSplit ? process.env.DEVSPACE_MANAGED_TEMP && resolve(process.env.DEVSPACE_MANAGED_TEMP, 'town-street-split-probe') : undefined;
if (writeSplit && !outDirArg) throw Error('--write-split requires DEVSPACE_MANAGED_TEMP; run through managed_temp.py');
const input = resolve(inputArg ?? DEFAULT_INPUT);
const source = readGlb(readFileSync(input)), root = source.json.scenes[source.json.scene ?? 0];
const rootIds = root.nodes.flatMap(id => source.json.nodes[id].children ?? []);
const seen = new Set(root.nodes), rows = [];
for (const rootId of rootIds) {
  const node = source.json.nodes[rootId], part = splitRoot(source, rootId);
  for (const id of part.nodeIds) { if (seen.has(id)) throw Error(`duplicate split source node ${id}`); seen.add(id); }
  const sourceMaterialIds = new Set([...part.meshIds].flatMap(id => srcMeshMaterialIds(source.json, id)));
  const measured=measureRootBounds(source,rootId);
  const row = { rootId, name: node.name ?? `unnamed-${rootId}`, output: `${slug(node.name, rootId)}.glb`,
    sourceSceneRoot:structuredClone(source.json.nodes[source.json.scenes[source.json.scene??0].nodes[0]]),
    sourceRoot: structuredClone(node), localBounds: measured.bounds, enhBounds:gltfBoundsToEnh(measured.bounds), ignoredDegenerateInstances:measured.ignoredDegenerateInstances, sourceNodeIds: [...part.nodeIds].sort((a,b)=>a-b),
    sourceMeshIds: [...part.meshIds].sort((a,b)=>a-b), sourceAccessorIds: [...part.accessorIds].sort((a,b)=>a-b),
    sourceBufferViewIds: [...part.bufferViewIds].sort((a,b)=>a-b), sourceMaterialIds: [...sourceMaterialIds].sort((a,b)=>a-b),
    nodes: part.nodeIds.size, meshes: part.meshIds.size, accessors: part.accessorIds.size, sourceBytes: part.bytes.length,
    gzipBytes: gzipSync(part.bytes, { level: 3 }).length };
  if (outDirArg) { const out = resolve(outDirArg, row.output); mkdirSync(dirname(out), { recursive: true }); writeFileSync(out, part.bytes); row.path = out; }
  rows.push(row);
}
if (seen.size !== source.json.nodes.length) throw Error(`unassigned source nodes: ${source.json.nodes.length - seen.size}`);
const report = { source: basename(input), sourceBytes: readFileSync(input).length, sourceNodes: source.json.nodes.length,
  sourceMeshes: source.json.meshes.length, sourceEncodedBytes: gzipSync(readFileSync(input), { level: 3 }).length,
  splitNodes: seen.size, splitMeshReferences: rows.reduce((n, r) => n + r.meshes, 0), parts: rows,
  note: 'Probe only: preserves original node and mesh data by authored root; do not switch the runtime registry until V/S ownership, scene parity and boundary evidence are reviewed.' };
if (outDirArg) { const evidenceRoot = join(process.env.DEVSPACE_MANAGED_TEMP, 'evidence'); if (!process.env.DEVSPACE_MANAGED_TEMP) throw Error('managed temp directory missing'); mkdirSync(evidenceRoot, { recursive: true }); const path = resolve(evidenceRoot, 'town-street-glb-subtree-probe.json'); writeFileSync(path, JSON.stringify(report, null, 2)); console.log(JSON.stringify({ report: path, outputDirectory: outDirArg, parts: rows.length, sourceBytes: report.sourceBytes, splitMeshReferences: report.splitMeshReferences })); }
else console.log(JSON.stringify(report, null, 2));
}
