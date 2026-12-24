// Native underground source-only image gate. No Host, player, mount or
// authority is instantiated. Verify the original closed and reviewed aperture
// JSON byte streams with production readers, then every distinct pinned V.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {realpathSync,readFileSync} from 'node:fs';
import {resolve,sep} from 'node:path';
import {createCFullPinnedJson} from '../src/server/c-p01-pinned-json.mjs';
import {createCJoinedPinnedJson} from '../src/server/c-joined-pinned-json.mjs';

const root=realpathSync(resolve('public/models'));
const full=createCFullPinnedJson(root),joined=createCJoinedPinnedJson(root);
assert.equal(full.size,803,'original closed JSON closure');
assert.equal(joined.size,907,'original joined aperture JSON closure');
const modelPrefix='/models/world-v4/underground/runtime/';
const groups=['mine','river','city','palace'];
const readPinned=(uri,from=joined)=>{const bytes=from.get(uri);assert(bytes,'unpinned underground JSON '+uri);return JSON.parse(bytes)};
const base=readPinned(modelPrefix+'c-full-closed-r2.envelope.json',full);
assert.equal(base.entryAllowed,false);assert.equal(base.authority,'none');assert.equal(base.counts.chunks,94);
assert.equal(base.counts.resources,1727);
const sha=b=>createHash('sha256').update(b).digest('hex'),v=new Map(),s=new Set();
function visual(p){
 assert(p&&/^\/models\/world-v4\/(underground|legacy)\/[a-zA-Z0-9_./-]+\.(glb|png)$/.test(p.uri)&&!p.uri.split('/').some(x=>x==='..'||x==='.'),'invalid original V URI');
 assert(/^[a-f0-9]{64}$/.test(p.sha256)&&Number.isSafeInteger(p.bytes)&&p.bytes>0,'invalid original V pin');
 const old=v.get(p.uri);if(old)assert.deepEqual([old.sha256,old.bytes],[p.sha256,p.bytes],'conflicting original V pin '+p.uri);
 else v.set(p.uri,p);
}
function collect(envelope){
 assert.equal(envelope.entryAllowed,false);assert.equal(envelope.authority,'none');
 for(const p of envelope.resources){
  if(p.kind==='V'){visual(p);continue;}
  assert.equal(p.kind,'S');const bytes=joined.get(p.uri);
  assert(bytes&&bytes.length===p.bytes&&sha(bytes)===p.sha256,'exact original S '+p.uri);s.add(p.uri);
 }
}
collect(base);assert.equal(v.size,931);assert.equal(s.size,796);
for(const g of groups)collect(readPinned(modelPrefix+'c-aperture-'+g+'-review.envelope.json'));
for(const f of ['original-return-r2-aperture','original-river-aperture-r2','original-city-aperture-r2','original-palace-aperture-r1']){
 const p=readPinned('/models/world-v4/legacy/'+f+'/support.json');
 assert.equal(p.authority,'none');assert.equal(p.entryAllowed,false);assert.equal(p.mountAllowed,false);
 visual(p.oldV);visual(p.newV);
}
assert.equal(v.size,1039,'all original + reviewed alternative visual pins');assert.equal(s.size,888,'all original + reviewed alternative support pins');
let visualBytes=0;
for(const p of v.values()){
 const file=realpathSync(resolve(root,p.uri.slice('/models/'.length)));assert(file.startsWith(root+sep),'original V path escape');
 const b=readFileSync(file);assert.equal(b.length,p.bytes,'original V byte length '+p.uri);assert.equal(sha(b),p.sha256,'original V digest '+p.uri);visualBytes+=b.length;
}
console.log(JSON.stringify({closed:{chunks:94,resources:1727,json:full.size},joined:{json:joined.size,distinctVisuals:v.size,distinctSupport:s.size,visualBytes},authority:'none',entryAllowed:false,scope:'immutable native underground source package only; not mount, gameplay, or deployment admission'}));
