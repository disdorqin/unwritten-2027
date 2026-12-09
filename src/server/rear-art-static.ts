import {readFileSync,realpathSync} from 'node:fs';
import {resolve,sep} from 'node:path';
import {createHash} from 'node:crypto';
import {exactPinnedJson} from './c-p01-pinned-json.mjs';

const prefix='/models/world-v4/legacy/q1/rear-art/';
// Fixed C 969677ba3 intake: matching envelope identities, not an open model directory.
const envelopes=[
 ['south','6748b7d5b6a7a14eae43de93277a08e1568fac29455008ce8fad1dcfa87db83a','5239c91fadcb8a25332c33b7f7ba7ee6c5cb33e015aad4b39d68c43d07b27283'],
 ['west','f318e2b1eb35b6a7989b927a7952e896aa7d3d8da758b40aaa06f9e3f76b6dfa','f138d08003b56d5e349cc3e92361019908b7a40b7cf622968292a620249e0e7a'],
 ['east','af56bf4887570454c1b1651ee84a67d1132e09714e66b1e8636d968bdd3b63c3','2b8559a5b7c157539edd1a31f26155e0a5b8b301c3b0f7615e6d6666eec746fd'],
 ['central','a49ca2e731f95e24ca4567882a85b9481443c8cf91b26b23f508e5d0bb26582c','f2580de0759bc2e450356143bbe8256eea32ccde58c8dffb53c8b295aa394f4c']
] as const;
type Pin={uri:string;sha256:string;bytes?:number};
type Entry={bytes:Buffer;mime:string;etag:string};
export function createRearArtStatic(modelsRoot:string){
 const root=realpathSync(modelsRoot),pins=new Map<string,Pin>(),loaded=new Map<string,Entry>();
 function read(pin:Pin):Entry{
  if(!pin.uri.startsWith(prefix)||!/^[-a-z0-9.]+\.(json|glb)$/.test(pin.uri.slice(prefix.length))||!(/^[a-f0-9]{64}$/).test(pin.sha256))throw Error('rear-art URI or identity invalid');
  const file=realpathSync(resolve(root,pin.uri.slice('/models/'.length)));
  if(!file.startsWith(root+sep))throw Error('rear-art path escape');
  const raw=readFileSync(file),json=pin.uri.endsWith('.json');
  const bytes=json?exactPinnedJson(raw,pin.sha256,pin.bytes):raw;
  if((pin.bytes!==undefined&&bytes.length!==pin.bytes)||createHash('sha256').update(bytes).digest('hex')!==pin.sha256)throw Error('rear-art pin mismatch');
  return {bytes,mime:json?'application/json':'model/gltf-binary',etag:'"'+pin.sha256+'"'};
 }
 const add=(p:Pin)=>{
  const old=pins.get(p.uri);
  if(old&&(old.sha256!==p.sha256||old.bytes!==p.bytes))throw Error('rear-art conflicting pin');
  pins.set(p.uri,p);
 };
 for(const [sector,near,far] of envelopes)for(const [suffix,sha] of [['',near],['.far',far]] as const){
  const uri=prefix+sector+suffix+'.envelope.json',entry=read({uri,sha256:sha});
  const e=JSON.parse(entry.bytes.toString('utf8'));
  if(e.candidateOnly!==true||e.authority!=='none'||e.entryAllowed!==false||e.domains.length!==1||e.domains[0]!=='summit')throw Error('rear-art envelope scope');
  add({uri,sha256:sha,bytes:entry.bytes.length});loaded.set(uri,entry);
  add({uri:e.registryUri,sha256:e.registrySha256,bytes:e.registryBytes});
  for(const p of e.resources)add({uri:p.uri,sha256:p.sha256,bytes:p.bytes});
 }
 return {size:pins.size,read(uri:string):Entry|undefined{
  const p=pins.get(uri);if(!p)return;
  // Canonical pinned bytes cached only when requested; no mount or permission.
  const old=loaded.get(uri);if(old)return old;
  const entry=read(p);loaded.set(uri,entry);return entry;
 }};
}
