import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createHash} from 'node:crypto';
import {createCP01PinnedJson,exactPinnedJson,cP01EnvelopeUri,cP01EnvelopeSha} from '../../src/server/c-p01-pinned-json.mjs';
const sha=b=>createHash('sha256').update(b).digest('hex');
test('exact content pin admits LF checkout recovery only when bytes reproduce the frozen SHA',()=>{
 const original=Buffer.from('{"x":1}\n'),crlf=Buffer.from('{"x":1}\r\n');
 assert.deepEqual(exactPinnedJson(crlf,sha(original),original.length),original);
 assert.deepEqual(exactPinnedJson(crlf,sha(crlf),crlf.length),crlf);
 assert.throws(()=>exactPinnedJson(Buffer.from('{"x":2}\r\n'),sha(original),original.length),/pin mismatch/);
 assert.throws(()=>exactPinnedJson(original,sha(original),999),/pin mismatch/);
});
test('actual C checkout yields all 69 pinned JSON resources with exact source identity',()=>{
 const files=createCP01PinnedJson('public/models');
 assert.equal(files.size,69);assert.equal(sha(files.get(cP01EnvelopeUri)),cP01EnvelopeSha);
 const e=JSON.parse(files.get(cP01EnvelopeUri));
 assert.equal(sha(files.get(e.registryUri)),e.registrySha256);
 for(const r of e.resources.filter(x=>x.kind==='S')){
  const bytes=files.get(r.uri);assert.equal(bytes.length,r.bytes);assert.equal(sha(bytes),r.sha256);
 }
});
