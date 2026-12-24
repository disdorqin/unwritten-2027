import {craterGroundDetailManifest,craterGroundDetailTexture,craterGroundDetailVisuals} from '../shared/original-crater-ground-detail-pins.js';
import {readFile,realpath} from 'node:fs/promises';
import {resolve,sep} from 'node:path';
import {createHash} from 'node:crypto';
import {exactPinnedJson} from './c-p01-pinned-json.mjs';
import {waterlineVisual,waterlineSupport,waterlineOrePins,workfaceOrePins,workfaceSupport,workfaceVisual,originalSnakeVisual,originalSnakePose} from '../shared/original-workface-pins.js';
import {minerArt,snowArt,snowSiteVisual} from '../shared/original-mine-encounter-pins.js';
import {craterWorkshopSplitManifest,craterWorkshopSplitPins} from '../shared/original-crater-workshop-split-r3-pins.js';
import {mineWinchArt} from '../shared/original-crystal-winch.js';
import {originalCrystalPins,originalCrystalMineGatePin} from '../shared/original-crystal-pins.js';
import {originalMineProductionRockPin,originalMineGalleryFramePin} from '../shared/original-mine-production-rock-pin.js';
type Pin={uri:string;sha256:string;bytes?:number};
const base='/models/world-v4/legacy/';
const prefixes=[base+'c/crater-r1/',base+'q1/crater/',base+'original-town-west-seam-r1/',base+'original-first-shaft-r1/',base+'original-return-r1/',base+'original-upper-tile-r1/',base+'original-mine-camp-recovery-r1/'];
const encounterPins=[craterGroundDetailManifest,craterGroundDetailTexture,...craterGroundDetailVisuals,originalMineProductionRockPin,originalMineGalleryFramePin,craterWorkshopSplitManifest,...craterWorkshopSplitPins,mineWinchArt,...originalCrystalPins.visual,originalCrystalPins.support,originalCrystalMineGatePin,originalSnakeVisual,originalSnakePose,snowSiteVisual,snowArt.visual,snowArt.pose,...Object.values(minerArt).flatMap(({visual,pose})=>[visual,pose])];
export const isWestCraterUri=(uri:string)=>encounterPins.some(p=>p.uri===uri)||uri===waterlineVisual.uri||uri===waterlineSupport.uri||waterlineOrePins.some(p=>p.uri===uri)||uri===workfaceSupport.uri||uri===workfaceVisual.uri||workfaceOrePins.some(p=>p.uri===uri)||prefixes.some(p=>uri.startsWith(p));
export async function createWestCraterStatic(root:string){
 root=await realpath(root);
 const pins=new Map<string,Pin>();
 async function read(p:Pin){
  if(!isWestCraterUri(p.uri)||!/^\/models\/[a-zA-Z0-9./_-]+$/.test(p.uri)||p.uri.split('/').some(x=>x==='.'||x==='..')||!/^[a-f0-9]{64}$/.test(p.sha256))throw Error('west resource identity');
  const file=await realpath(resolve(root,p.uri.slice('/models/'.length)));
  if(!file.startsWith(root+sep))throw Error('west resource path escape');
  const raw=await readFile(file),binary=/\.(?:glb|png)$/.test(p.uri);
  const bytes=binary?raw:exactPinnedJson(raw,p.sha256,p.bytes);
  if((p.bytes!==undefined&&bytes.length!==p.bytes)||createHash('sha256').update(bytes).digest('hex')!==p.sha256)throw Error('west resource pin mismatch');
  return {bytes,mime:p.uri.endsWith('.png')?'image/png':binary?'model/gltf-binary':p.uri.endsWith('.gltf')?'model/gltf+json':'application/json',etag:'"'+p.sha256+'"'};
 }
 const add=(p:Pin)=>{if(pins.has(p.uri))throw Error('duplicate west pin');pins.set(p.uri,p);};
 const envelope={uri:prefixes[0]+'envelope.json',sha256:'cf48fe1d800af69e469c4e4ffa54d955251c2506988eb6065eac0f802507b8f3'};
 const manifest={uri:prefixes[2]+'manifest.json',sha256:'8bab7890653f16ecd660c96e4df0a8eb0834fb018aee8a37da4a2f3826e17203'};
 const shaft={uri:prefixes[3]+'manifest.json',sha256:'9473ea4028a9e0e2cbdd7e46a7d62fe6688cf68881b05a82139cf5f8a434e396'};
 const [e,m,s]=await Promise.all([read(envelope),read(manifest),read(shaft)]);
 const data=JSON.parse(e.bytes.toString()),seam=JSON.parse(m.bytes.toString());
 if(data.entryAllowed!==false||data.authority!=='none'||data.resources.length!==200||data.domains.join()!=='crater')throw Error('west C envelope scope');
 // Serve original V/S bytes only. Client scene ownership and server travel gates remain independent.
 const well=JSON.parse(s.bytes.toString());
 if(well.mountAllowed!==false||well.entryAllowed!==false||well.authority!=='none'||!well.candidateOnly)throw Error('first shaft source scope');
 add(shaft);for(const v of well.assets)add(v);add(well.sourceClock);
 add({uri:prefixes[3]+'support-r1.json',sha256:'efa799edbafc0899787cad87e47c64457711cd59de2fbde18494f4f896d6ce34',bytes:780775});
 const lower={uri:prefixes[4]+'manifest.json',sha256:'ea468e1f3a29922e0ae76f16868bf1d4158cb85eafcd9fe75a84140063c506a9'};
 const room=JSON.parse((await read(lower)).bytes.toString());
 if(room.mountAllowed!==false||room.entryAllowed!==false||room.authority!=='none'||!room.candidateOnly)throw Error('return shaft source scope');
 add(lower);for(const v of room.assets)if(v.id==='mine-cut'||v.id==='receiving-room'||v.id==='shaft-headframe')add(v);
 const top={uri:prefixes[5]+'manifest.json',sha256:'aec27c9a11ab3a7fb9ea3272ace3107a59435a994d79f8668147182095da5c4f'};
 const cut=JSON.parse((await read(top)).bytes.toString());if(cut.authority!=='none'||cut.entryAllowed!==false||cut.dependencies.length!==4)throw Error('return upper cut scope');
 add(top);for(const row of cut.dependencies)add(row);
 add({uri:prefixes[6]+'camp.glb',sha256:'ff3f1fd9d5b2122a74358b741921caf36be85ebedcbb330a4f3232be4a5f3c54',bytes:149756});
 add({uri:prefixes[6]+'support.json',sha256:'dddd36b390f31ff7838d5ab64fb90d92d592438cf5686278adbc3b2479253238',bytes:5151});
 add(waterlineSupport);add(waterlineVisual);for(const p of waterlineOrePins)add(p);
 add(workfaceSupport);add(workfaceVisual);for(const p of workfaceOrePins)add(p);
 for(const p of encounterPins)add(p);
 add(envelope);add(manifest);add({uri:data.registryUri,sha256:data.registrySha256,bytes:data.registryBytes});
 for(const p of data.resources)add(p);add(seam.visual);add(seam.collision);
 // Async reads preserve the Node authority event loop and do not retain all GLBs.
 return {size:pins.size,read:(uri:string)=>{const p=pins.get(uri);return p?read(p):Promise.resolve(undefined)}};
}
