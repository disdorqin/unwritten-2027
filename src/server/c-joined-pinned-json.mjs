/** Exact reviewed C aperture JSON for the isolated candidate server.
 * No admission grant, owner replacement, or source file mutation. */
import {readFileSync,realpathSync} from 'node:fs';
import {resolve,sep} from 'node:path';
import {createCFullPinnedJson,exactPinnedJson} from './c-p01-pinned-json.mjs';
const groups=[
 ['mine','edebe77aa8e1d0932ff2bd5fa9b7311d5d6c9141559a08a7dd246b081c0ecbb4','original-return-r2-aperture','9c44eeaf2e30b75bc98ae415142c92f647d779cfe5495302ba758a2d48e09d1d',16648,'underground/mine'],
 ['river','fc13187fdad490dea1ca86260e6d9eed7b44e6287ad7a23035ae2c3898731eca','original-river-aperture-r2','43ed33d498e399db645163392457dae9c17d8e442da57844b23f59f19257d4d7',74649,'underground/mine-2'],
 ['city','ec81d971823e351c85f37d0b9a059a5defb257e5b158c991c99f083e166dd253','original-city-aperture-r2','e62adc45e273d4ebff91da7570dc24467f6ffe2c28c72fcbb82481b470b0b525',35101,'underground/warrior-city'],
 ['palace','02465502af6b03ef7df1f36bae04729e49641341dd7cd37b3093f7d149ce8332','original-palace-aperture-r1','1c1ebbc3862c2ca5817b720316a7e3d6db6fab8f37bc542959573727009d9a2a',83219,'underground/palace']
];
export const cJoinedApertureSpecs=Object.freeze(Object.fromEntries(groups.map(([group,envelopeSha256,folder,supportSha256,supportBytes,domainId])=>[group,Object.freeze({group,envelopeSha256,folder,supportSha256,supportBytes,domainId})])));
export function createCJoinedPinnedJson(root){
 root=realpathSync(root);
 const files=createCFullPinnedJson(root);
 const read=(uri,hash,bytes)=>{
  if(!/^\/models\/world-v4\/(?:underground|legacy)\/[a-zA-Z0-9_./-]+\.json$/.test(uri)||uri.split('/').some(p=>p==='.'||p==='..'))throw Error('unapproved joined JSON');
  if(!/^[a-f0-9]{64}$/.test(hash))throw Error('invalid joined JSON pin');
  const p=realpathSync(resolve(root,uri.slice('/models/'.length)));
  if(!p.startsWith(root+sep))throw Error('joined JSON path escape');
  const canonical=exactPinnedJson(readFileSync(p),hash,bytes),old=files.get(uri);
  if(old&&!old.equals(canonical))throw Error('conflicting joined JSON pin');
  files.set(uri,canonical);return JSON.parse(canonical);
 };
 for(const [group,hash,folder,sSha,sBytes,domain] of groups){
  const prefix='/models/world-v4/underground/runtime/c-aperture-'+group+'-review';
  const e=read(prefix+'.envelope.json',hash);
  if(e.selectionId!=='c-aperture-'+group+'-review'||e.group!==group||e.domainId!==domain||e.baseSelectionId!=='c-full-closed-r2'||e.candidateOnly!==true||e.entryAllowed!==false||e.authority!=='none'||e.defaultClosed!==true||e.requiresAtomicOldVAndSReplacement!==true||e.registryUri!==prefix+'.registry.json')throw Error('joined envelope scope mismatch '+group);
  read(e.registryUri,e.registrySha256,e.registryBytes);
  for(const r of e.resources.filter(x=>x.kind==='S'))read(r.uri,r.sha256,r.bytes);
  const s=read('/models/world-v4/legacy/'+folder+'/support.json',sSha,sBytes);
  if(s.apertureEnvelopeSha256!==hash||s.ownerChunk!==e.ownerChunk||s.domainId!==domain||s.authority!=='none'||s.mountAllowed!==false||s.entryAllowed!==false)throw Error('joined original S scope mismatch '+group);
 }
 return files;
}
