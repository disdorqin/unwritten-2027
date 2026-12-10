import test from 'node:test';import assert from 'node:assert/strict';import {createHash} from 'node:crypto';import {verify,manifest} from './beta-first-screen.mjs';
const bytes=Buffer.from('{"ok":1}'),row={url:'/v/s.json',mime:'application/json',bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')};
const body=(text,status=200,mime=row.mime)=>new Response(text,{status,headers:{'content-type':mime}});
test('real bytes mandatory; MIME parameters allowed',async()=>assert.deepEqual(await verify('http://127.0.0.1',[row],()=>body(bytes,200,'application/json;charset=utf-8')),{files:1,bytes:8}));
for(const [reason,b] of Object.entries({truncated:()=>body(''),sameSizeAltered:()=>body('{"ok":2}'),oversized:()=>body('123456789'),htmlFallback:()=>body(bytes,200,'text/html'),notFound:()=>body(bytes,404)}))test(reason,()=>assert.rejects(verify('http://127.0.0.1',[row],b)));
test('missing startup chunks is not an empty success',()=>assert.throws(()=>manifest(()=>Buffer.from('{"chunks":[]}'))));
