/** Serve only exact C-pinned JSON bytes in the isolated D candidate.
 * Checkout line endings may be restored only if frozen pins reproduce the
 * original frozen bytes. Never waive a content identity or modify C files. */
import {readFileSync,realpathSync} from 'node:fs';
import {resolve,sep} from 'node:path';
import {createHash} from 'node:crypto';
const sha=b=>createHash('sha256').update(b).digest('hex');
export const cP01EnvelopeUri='/models/world-v4/underground/runtime/c-p01-closed.envelope.json';
export const cP01EnvelopeSha='5f9194fa48f118aae437fc7df4ba916156abe01c88bb4866e0cc876f776479ce';
export function exactPinnedJson(raw,expectedSha,expectedBytes){
  const matches=b=>(expectedBytes===undefined||b.length===expectedBytes)&&sha(b)===expectedSha;
  if(matches(raw))return raw;
  const lf=Buffer.from(raw.toString('utf8').replaceAll('\r\n','\n'));
  if(matches(lf))return lf;
  if(expectedBytes!==undefined&&expectedBytes>lf.length){
    const crlf=Buffer.from(lf.toString('utf8').replaceAll('\n','\r\n'));
    if(matches(crlf))return crlf;
  }
  throw Error('candidate JSON content pin mismatch');
}
/** Exact legacy policies only; no resource or player admission is implied. */
export function createOriginalPolicyPinnedJson(root){
  root=realpathSync(root);
  const files=new Map();
  for(const [name,hash,bytes] of [
    ['c-original-sky-core-policy-r1.json','b284f9bb63b03c0d9c37984ea71075b1b09bfdb2cab89d7da92ae369414ab9d5',39958],
    ['c-original-return-room-policy-r1.json','6b609fc68c0ebffd8e23349134c9f1094d6024d5370ccf69b2ad2a6bf8c16ce8',15245],
  ]){
    const path=realpathSync(resolve(root,'runtime',name));
    if(!path.startsWith(root+sep))throw Error('original policy path escape');
    const canonical=exactPinnedJson(readFileSync(path),hash,bytes);
    const p=JSON.parse(canonical);
    if(p.schemaVersion!==1||p.candidateOnly!==true||p.mountAllowed!==false||p.entryAllowed!==false||p.authority!=='none')throw Error('original policy scope mismatch');
    files.set('/vertical-slice/runtime/'+name,canonical);
  }
  return files;
}
export function createCP01PinnedJson(root,includeVerifiedHlod=false){
  root=realpathSync(root);
  const files=new Map();
  const read=(uri,hash,bytes)=>{
    if(!/^\/models\/world-v4\/underground\/[a-zA-Z0-9_./-]+\.json$/.test(uri)||uri.split('/').some(p=>p==='..'||p==='.'))
      throw Error('unapproved C-P01 JSON resource');
    const p=realpathSync(resolve(root,uri.slice('/models/'.length)));
    if(!p.startsWith(root+sep))throw Error('C-P01 path escape');
    const canonical=exactPinnedJson(readFileSync(p),hash,bytes);
    files.set(uri,canonical);return JSON.parse(canonical);
  };
  const e=read(cP01EnvelopeUri,cP01EnvelopeSha);
  if(e.selectionId!=='c-p01-closed'||e.entryAllowed!==false||e.authority!=='none'||e.counts.chunks!==9||e.counts.instances!==322)
    throw Error('C-P01 admission mismatch');
  read(e.registryUri,e.registrySha256,e.registryBytes);
  for(const r of e.resources.filter(x=>x.kind==='S'))read(r.uri,r.sha256,r.bytes);
  if(files.size!==69)throw Error('C-P01 pinned JSON closure mismatch');
  const dependencies=read('/models/world-v4/underground/runtime/c-p01-closed.visual-dependencies.json','0de8582bac6916e5f8d48017c63cf03fcd44fc352289d75c7097ca658e334cc8');
  if(dependencies.selectionId!==e.selectionId||dependencies.registrySha256!==e.registrySha256||dependencies.authority!=='none'||dependencies.glbCount!==76||dependencies.pngCount!==24)throw Error('C-P01 dependency scope mismatch');
  if(includeVerifiedHlod){
    const m=read('/models/world-v4/underground/runtime/c-p01-closed.hlod-verified.json','7f5fb7b13a9ddbc4a41a1da607b45d26376c5ac7729831bd34beaa65f9d5883e',128946);
    if(m.selectionId!==e.selectionId||m.registrySha256!==e.registrySha256||m.candidateOnly!==true||m.authority!=='none'||m.groups.length!==12)throw Error('C-P01 verified HLOD scope mismatch');
    const compressed=read('/models/world-v4/underground/runtime/c-p01-closed.hlod-meshopt.json','e6744106bf55f76ae31c7280eeadc161fa351fa52d8e921e7c26a7a6694c99d4',131810);
    if(compressed.selectionId!==e.selectionId||compressed.registrySha256!==e.registrySha256||compressed.authority!=='none'||compressed.candidateOnly!==true||compressed.groups.length!==12||compressed.uncompressedCompanionSha256!=='7f5fb7b13a9ddbc4a41a1da607b45d26376c5ac7729831bd34beaa65f9d5883e')throw Error('C-P01 compressed HLOD scope mismatch');
  }
  return files;
}

/** Explicit full C candidate closure, separate from the ordinary P01 route.
 * Read exact canonical JSON; never bless a modified sidecar. */
export function createCFullPinnedJson(root){
  root=realpathSync(root);
  const files=new Map();
  const read=(uri,hash,bytes)=>{
    if(!/^\/models\/world-v4\/underground\/[a-zA-Z0-9_./-]+\.json$/.test(uri)||uri.split('/').some(p=>p==='..'||p==='.'))throw Error('unapproved C-full JSON');
    const p=realpathSync(resolve(root,uri.slice('/models/'.length)));
    if(!p.startsWith(root+sep))throw Error('C-full path escape');
    const canonical=exactPinnedJson(readFileSync(p),hash,bytes);
    const old=files.get(uri);
    if(old&&!old.equals(canonical))throw Error('conflicting C-full JSON pin');
    files.set(uri,canonical);return JSON.parse(canonical);
  };
  const e=read('/models/world-v4/underground/runtime/c-full-closed-r2.envelope.json','9a1f894376db386284c9ba7c24a411994099774fcd5151a9f32f640418bb08d8',375079);
  if(e.selectionId!=='c-full-closed-r2'||e.entryAllowed!==false||e.authority!=='none'||e.counts.chunks!==94||e.counts.instances!==3533||e.counts.resources!==1727)throw Error('C-full envelope scope mismatch');
  read(e.registryUri,e.registrySha256,e.registryBytes);
  for(const r of e.resources.filter(x=>x.kind==='S'))read(r.uri,r.sha256,r.bytes);
  const partition=read('/models/world-v4/underground/runtime/c-full-closed-r2.partition-v3.json','640e959017865171048ca155bfcb2212548cdb30f171c886e36c448472953e35',233941);
  if(partition.selectionId!==e.selectionId||partition.registrySha256!==e.registrySha256||partition.authority!=='none'||partition.rooms.length!==209||partition.portals.length!==178||partition.unresolved.length!==4||files.size!==799)throw Error('C-full partition closure mismatch');
  const doors=read('/models/world-v4/underground/runtime/c-full-closed-r2.door-states.json','0c6ea29d0f9ea0a2c0c4bf19fc338d18ce284d92aa0a00b6fe048db7f1dc0ce9',29930);
  if(doors.selectionId!==e.selectionId||doors.registrySha256!==e.registrySha256||doors.authority!=='none'||doors.candidateOnly!==true||doors.rows.length!==25||files.size!==800)throw Error('C-full door closure mismatch');
  const dependencies=read('/models/world-v4/underground/runtime/c-full-closed-r2.visual-dependencies.json','6536e32784e7a709bcef0a043ade6064c88bdb477bf22b323831bf5b76d07a91');
  if(dependencies.selectionId!==e.selectionId||dependencies.registrySha256!==e.registrySha256||dependencies.authority!=='none'||dependencies.glbCount!==899||dependencies.pngCount!==32||files.size!==801)throw Error('C-full dependency scope mismatch');
  for(const [name,sha,bytes,count,held] of [['scale','9703c9055931344fb166637cd1ce21cc017fcdbfe36a2c788e9db70048f0ac9f',531958,100,0],['legacy','103c7997a4cdb67fdc1fef33dc684be124aad2a6cccbde1faa1764754bec5ca0',79945,15,5]]){
    const m=read('/models/world-v4/underground/runtime/c-full-closed-r2.'+name+'-hlod-verified.json',sha,bytes);
    if(m.selectionId!==e.selectionId||m.registrySha256!==e.registrySha256||m.candidateOnly!==true||m.authority!=='none'||m.groups.length!==count||m.heldGroups.length!==held)throw Error('C-full verified HLOD scope mismatch '+name);
  }
  return files;
}
