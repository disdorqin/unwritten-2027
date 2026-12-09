/** D-owned frozen sky selection adapter; uses C's compiler, not a second pipeline.
 * This is an explicitly isolated resource preparation package. No player entry,
 * permission, domain registration or authoritative landing is granted here. */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { buildCompiledRegistry } from '../../tools/asset-pipeline/export-legacy/compile-legacy-world.mjs';
const base = 'assets-source/world-v4/review-d6-pre/';
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const sourcePin = 'e4cbbc3a6c1b4cf805e57be6af94beec1ee812792894371fbb25fbf80c953a16';
const receiptPin = '999f95f22b0a6d4063a85f9c40bf709e306a6412c8110df09a24b7e4e29fa590';
export const registryPin = '1f140fe2a938169fe90ff944551b414bf469e5ec77806afd08ef033f27b43ffa';
const variantPin = '9babede79fe3f3cbbbd8e0839d2808832748278585e9a47b8e21c9f407e1d182';
const variantRoot = 'assets-source/world-v4/sky/d-p01-closed-runtime-v1/';
export function createDP01ClosedPreparation(root = process.cwd()) {
  function pinned(path, expected) {
    const data = readFileSync(resolve(root, base + path));
    if (sha(data) !== expected) throw Error('D-P01 source pin mismatch: ' + path);
    return JSON.parse(data);
  }
  const source = pinned('registry-candidate.json', sourcePin);
  const receipt = pinned('d06-entry-closure-receipt.json', receiptPin);
  if (source.mountAllowed !== false || receipt.mountAllowed !== false) throw Error('D-P01 frozen source scope changed');
  const chunks = source.registryPayload.chunks.filter(c => receipt.requiredWholeChunks.includes(c.chunkId));
  if (chunks.length !== 8 || chunks.some(c=>c.domainId !== 'sky') || chunks.reduce((n,c)=>n+c.instances.length,0)!==174)
    throw Error('D-P01 closed selection mismatch');
  const variantBytes=readFileSync(resolve(root,variantRoot+'selection.json'));
  if(sha(variantBytes)!==variantPin)throw Error('D-P01 variant pin mismatch');
  const variant=JSON.parse(variantBytes);
  if(variant.entryAllowed!==false||variant.authority!=='none'||variant.frozenRegistrySha256!==sourcePin)
    throw Error('D-P01 variant admission changed');
  const variants=new Map(variant.converted.map(v=>[v.assetId,v]));
  if(variants.size!==41)throw Error('D-P01 variant count changed');
  const replaced=new Set();
  for(const a of chunks.flatMap(c=>c.assets)){
    const v=variants.get(a.assetId);
    if(!v)continue;
    if(v.path!==variantRoot+a.assetId+'.json'||sha(readFileSync(resolve(root,v.path)))!==v.sha256
      ||sha(readFileSync(resolve(root,a.collision.uri)))!==v.sourceSha256)throw Error('D-P01 sidecar pin mismatch '+a.assetId);
    a.collision.uri=v.path;
    a.revision=sha(a.revision+':'+v.sha256).slice(0,16);
    replaced.add(a.assetId);
  }
  if(replaced.size!==41)throw Error('D-P01 variant not exclusive');
  const registry = buildCompiledRegistry(chunks, {assetRoot:root, publicRoot:resolve(root,'public/models'),
    sidecarRoot:root, sidecarBaseUrl:'/d-p01-source', includeCollisionIntegrity:true});
  const bytes = Buffer.from(JSON.stringify(registry));
  if (sha(bytes)!==registryPin || Object.keys(registry.sharedAssets).length!==45) throw Error('D-P01 compiled content changed');
  const sourceFiles = new Map();
  const visualFiles = new Set();
  for (const a of Object.values(registry.sharedAssets)) {
    const uri=a.collision.uri;
    if (!/^assets-source\/world-v4\/(?:review-d6-pre\/collision-v2|review-d-r5\/housing|sky)\/[a-zA-Z0-9_./-]+\.json$/.test(uri) || uri.split('/').some(p=>p==='..'||p==='.')
        || !a.collision.sha256 || !a.collision.byteLength) throw Error('unapproved D-P01 S route');
    sourceFiles.set('/d-p01-source/'+uri, resolve(root,uri));
    for (const lod of a.visual.lods) {
      if (!lod.uri.startsWith('/models/world-v4/sky/') || !lod.sha256 || !lod.byteLength) throw Error('unapproved D-P01 V route');
      visualFiles.add(lod.uri);
    }
  }
  if(sourceFiles.size+visualFiles.size!==100)throw Error('D-P01 resource closure changed');
  return Object.freeze({bytes,sourceFiles,visualFiles,registry,entryAllowed:false,authority:'none'});
}
