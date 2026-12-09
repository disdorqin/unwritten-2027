import {readFile,realpath} from 'node:fs/promises';
import {resolve,sep} from 'node:path';
import {createHash} from 'node:crypto';
import {exactPinnedJson} from './c-p01-pinned-json.mjs';
type Pin={uri:string;sha256:string;bytes?:number};
const base='/models/world-v4/legacy/';
const prefixes=[base+'c/crater-r1/',base+'q1/crater/',base+'original-town-west-seam-r1/'];
export const isWestCraterUri=(uri:string)=>prefixes.some(p=>uri.startsWith(p));
export async function createWestCraterStatic(root:string){
 root=await realpath(root);
 const pins=new Map<string,Pin>();
 async function read(p:Pin){
  if(!isWestCraterUri(p.uri)||!/^\/models\/[a-zA-Z0-9./_-]+$/.test(p.uri)||p.uri.split('/').some(x=>x==='.'||x==='..')||!/^[a-f0-9]{64}$/.test(p.sha256))throw Error('west resource identity');
  const file=await realpath(resolve(root,p.uri.slice('/models/'.length)));
  if(!file.startsWith(root+sep))throw Error('west resource path escape');
  const raw=await readFile(file),binary=p.uri.endsWith('.glb');
  const bytes=binary?raw:exactPinnedJson(raw,p.sha256,p.bytes);
  if((p.bytes!==undefined&&bytes.length!==p.bytes)||createHash('sha256').update(bytes).digest('hex')!==p.sha256)throw Error('west resource pin mismatch');
  return {bytes,mime:binary?'model/gltf-binary':p.uri.endsWith('.gltf')?'model/gltf+json':'application/json',etag:'"'+p.sha256+'"'};
 }
 const add=(p:Pin)=>{if(pins.has(p.uri))throw Error('duplicate west pin');pins.set(p.uri,p);};
 const envelope={uri:prefixes[0]+'envelope.json',sha256:'3150e7d89d7e2c669738ba72fef28dc65a33d792e2b418652842217fb8d73898'};
 const manifest={uri:prefixes[2]+'manifest.json',sha256:'8bab7890653f16ecd660c96e4df0a8eb0834fb018aee8a37da4a2f3826e17203'};
 const [e,m]=await Promise.all([read(envelope),read(manifest)]);
 const data=JSON.parse(e.bytes.toString()),seam=JSON.parse(m.bytes.toString());
 if(data.entryAllowed!==false||data.authority!=='none'||data.resources.length!==200||data.domains.join()!=='crater')throw Error('west C envelope scope');
 add(envelope);add(manifest);add({uri:data.registryUri,sha256:data.registrySha256,bytes:data.registryBytes});
 for(const p of data.resources)add(p);add(seam.visual);add(seam.collision);
 // Async reads preserve the Node authority event loop and do not retain all GLBs.
 return {size:pins.size,read:(uri:string)=>{const p=pins.get(uri);return p?read(p):Promise.resolve(undefined)}};
}
