// Test against the frozen bytes, including historic checkout encoding.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {exactPinnedJson} from '../../../src/server/c-p01-pinned-json.mjs';
export function assertPinned(file, sha256, bytes) {
 const raw=readFileSync(file);
 let checked=raw;
 if(file.endsWith('.json')){
  try{checked=exactPinnedJson(raw,sha256,bytes);}
  catch(error){
   if(bytes!==undefined)throw error;
   checked=exactPinnedJson(Buffer.from(raw.toString('utf8').replace(/\r?\n/g,'\r\n')),sha256);
  }
 }
 if(bytes!==undefined)assert.equal(checked.length,bytes,file);
 assert.equal(createHash('sha256').update(checked).digest('hex'),sha256,file);
}
