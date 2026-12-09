import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createHash} from 'node:crypto';
import {createCP01PinnedJson,createCFullPinnedJson,createOriginalPolicyPinnedJson,exactPinnedJson,cP01EnvelopeUri,cP01EnvelopeSha} from '../../src/server/c-p01-pinned-json.mjs';
const sha=b=>createHash('sha256').update(b).digest('hex');
test('exact content pin restores either checkout ending without admitting changed JSON or a wrong length',()=>{
 const original=Buffer.from('{"x":1}\n'),crlf=Buffer.from('{"x":1}\r\n');
 assert.deepEqual(exactPinnedJson(crlf,sha(original),original.length),original);
 assert.deepEqual(exactPinnedJson(crlf,sha(crlf),crlf.length),crlf);
 assert.deepEqual(exactPinnedJson(original,sha(crlf),crlf.length),crlf);
 assert.throws(()=>exactPinnedJson(Buffer.from('{"x":2}\n'),sha(crlf),crlf.length),/pin mismatch/);
 assert.throws(()=>exactPinnedJson(original,sha(crlf),crlf.length+1),/pin mismatch/);
 assert.throws(()=>exactPinnedJson(Buffer.from('{"x":2}\r\n'),sha(original),original.length),/pin mismatch/);
 assert.throws(()=>exactPinnedJson(original,sha(original),999),/pin mismatch/);
});
test('original sky and return room policies survive CRLF checkout with exact frozen identities',()=>{
 const f=createOriginalPolicyPinnedJson('assets-source/world-v4/legacy');assert.equal(f.size,2);
 for(const [name,hash,bytes] of [['sky-core','b284f9bb63b03c0d9c37984ea71075b1b09bfdb2cab89d7da92ae369414ab9d5',39958],['return-room','6b609fc68c0ebffd8e23349134c9f1094d6024d5370ccf69b2ad2a6bf8c16ce8',15245]]){
  const value=f.get('/vertical-slice/runtime/c-original-'+name+'-policy-r1.json');assert.equal(value.length,bytes);assert.equal(sha(value),hash);assert.equal(JSON.parse(value).entryAllowed,false);
 }
});
test('actual C checkout yields all 70 pinned JSON resources with exact source identity',()=>{
 const files=createCP01PinnedJson('public/models');
 assert.equal(files.size,70);assert.equal(sha(files.get(cP01EnvelopeUri)),cP01EnvelopeSha);
 const e=JSON.parse(files.get(cP01EnvelopeUri));
 assert.equal(sha(files.get(e.registryUri)),e.registrySha256);
 for(const r of e.resources.filter(x=>x.kind==='S')){
  const bytes=files.get(r.uri);assert.equal(bytes.length,r.bytes);assert.equal(sha(bytes),r.sha256);
 }
 const extended=createCP01PinnedJson('public/models',true);assert.equal(extended.size,72);
 const raw=extended.get('/models/world-v4/underground/runtime/c-p01-closed.hlod-verified.json');
 const compressed=extended.get('/models/world-v4/underground/runtime/c-p01-closed.hlod-meshopt.json');
 assert.equal(sha(raw),'7f5fb7b13a9ddbc4a41a1da607b45d26376c5ac7729831bd34beaa65f9d5883e');
 assert.equal(sha(compressed),'e6744106bf55f76ae31c7280eeadc161fa351fa52d8e921e7c26a7a6694c99d4');
 assert.equal(JSON.parse(compressed).uncompressedCompanionSha256,sha(raw));
});
test('full closed-r2 exact JSON closure and v3 pin',()=>{
 const f=createCFullPinnedJson('public/models');assert.equal(f.size,803);
 const e=JSON.parse(f.get('/models/world-v4/underground/runtime/c-full-closed-r2.envelope.json'));
 for(const r of e.resources.filter(x=>x.kind==='S')){assert.equal(f.get(r.uri).length,r.bytes);assert.equal(sha(f.get(r.uri)),r.sha256);}
 const p=JSON.parse(f.get('/models/world-v4/underground/runtime/c-full-closed-r2.partition-v3.json'));assert.equal(p.rooms.length,209);assert.equal(p.portals.length,178);assert.ok(p.portals.every(x=>x.authority==='none'&&x.prefetchOnly&&!x.transferAllowed));
});
