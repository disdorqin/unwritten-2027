import test from 'node:test';
import assert from 'node:assert/strict';
import {decodeBase64Bytes} from '../../src/client/engine/assets/decode-base64-bytes';

test('verified envelope base64 uses native decode if present and keeps older browser fallback',()=>{
 const previous=Object.getOwnPropertyDescriptor(Uint8Array,'fromBase64');
 try{
  for(const native of [false,true]){
   let calls=0;
   Object.defineProperty(Uint8Array,'fromBase64',{configurable:true,value:native?(s:string)=>{
    calls++;return Uint8Array.from(atob(s),c=>c.charCodeAt(0));
   }:undefined});
   assert.deepEqual([...decodeBase64Bytes('AP+A')],[0,255,128]);
   assert.deepEqual([...decodeBase64Bytes('')],[]);
   assert.throws(()=>decodeBase64Bytes('%%%'));
   assert.equal(calls,native?3:0);
  }
 }finally{if(previous)Object.defineProperty(Uint8Array,'fromBase64',previous);else Reflect.deleteProperty(Uint8Array,'fromBase64')}
});
