/* Make a world-captured GLB asset-local without changing its visual world pose.
 * Source Scene_tavern.glb embeds THREE world placement [159,16,-230]. The
 * generated root cancels that origin; the ENH instance transform then restores
 * it once in PlayCanvas. World-space v1 collision remains untransformed.
 */
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const source = resolve('assets-source/world-v4/legacy/runtime/Scene_tavern.glb');
const output = resolve('assets-source/world-v4/legacy/runtime/Scene_tavern-local.glb');
const input = readFileSync(source);
if (input.toString('ascii', 0, 4) !== 'glTF' || input.readUInt32LE(4) !== 2 || input.readUInt32LE(8) !== input.length) {
  throw new Error('invalid GLB2 header');
}

let offset = 12;
let gltf;
const chunks = [];
while (offset < input.length) {
  const length = input.readUInt32LE(offset);
  const type = input.readUInt32LE(offset + 4);
  const data = input.subarray(offset + 8, offset + 8 + length);
  if (type === 0x4e4f534a) {
    gltf = JSON.parse(data.toString('utf8').trim());
    chunks.push({ type, json: true });
  } else chunks.push({ type, data: Buffer.from(data) });
  offset += 8 + length;
}

const rootIndex = gltf?.scenes?.[0]?.nodes?.[0];
const root = gltf?.nodes?.[rootIndex];
if (root?.name !== 'b-legacy-capture' || root.translation || root.rotation || root.scale || root.matrix) {
  throw new Error('capture root changed; refuse to localize');
}
// ENH [159,230,16] == GLTF/render [159,16,-230]. This inverse root shift
// plus the matching instance transform preserves all 105 meshes/694 nodes.
root.translation = [-159, -16, 230];

const parts = [];
for (const chunk of chunks) {
  let data = chunk.json ? Buffer.from(JSON.stringify(gltf)) : chunk.data;
  if (chunk.json) {
    const pad = (4 - data.length % 4) % 4;
    if (pad) data = Buffer.concat([data, Buffer.alloc(pad, 0x20)]);
  }
  const header = Buffer.alloc(8);
  header.writeUInt32LE(data.length, 0);
  header.writeUInt32LE(chunk.type, 4);
  parts.push(header, data);
}
const body = Buffer.concat(parts);
const header = Buffer.alloc(12);
header.write('glTF', 0, 4, 'ascii');
header.writeUInt32LE(2, 4);
header.writeUInt32LE(header.length + body.length, 8);
const result = Buffer.concat([header, body]);
mkdirSync(dirname(output), { recursive: true });
writeFileSync(output, result);
console.log(JSON.stringify({ output, bytes: result.length, sha256: createHash('sha256').update(result).digest('hex'), rootTranslation: root.translation }));
