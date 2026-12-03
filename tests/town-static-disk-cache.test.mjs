import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import test from 'node:test';
import {makeTownStaticCacheManifest} from '../tools/voxel-tavern/town-static-cache-manifest.mjs';

const source=await readFile(new URL('../tools/voxel-tavern/public/town-static-cache-sw.js',import.meta.url),'utf8');
const module={exports:{}};
runInNewContext(source,{module,URL});
const {manifestFor,eligiblePath,responseAllowed,budgetFor,planEviction,verifyBytes}=module.exports;
const origin='https://town.example';
const release='a'.repeat(40),path='/assets/town-entry-A1b2C3d4.js';
const body='export const test=true';
const bytes=Buffer.byteLength(body);
const hex=createHash('sha256').update(body).digest('hex');
const signed={schema:1,release,assets:[{path,bytes,sha256:hex}],entry:[path]};
const rawManifest=JSON.stringify(signed);
const M=2**20;
const makeReq=(p,patch={})=>({url:origin+p,method:'GET',mode:'same-origin',destination:'script',headers:new Headers(),...patch});

function networkResponse(body,url,type='application/javascript',headers={}){
  const make=()=>{
    const r=new Response(body,{headers:{'content-type':type,...headers}});
    Object.defineProperties(r,{type:{value:'basic'},url:{value:url},clone:{value:make}});
    return r;
  };
  return make();
}

test('exact Vite allowlist never claims navigation, player/auth endpoints, queries, ranges or other origins',()=>{
  const index=manifestFor(signed,release);
  assert.ok(index);
  assert.equal(eligiblePath(makeReq(path),origin,index.assets),path);
  for(const bad of ['/','/town-blockout.html','/healthz','/releasez','/presence','/presence-sky/status','/login',
    '/models/tree.glb',path+'?x=1',path.replace('town-entry','unknown')]){
    assert.equal(eligiblePath(makeReq(bad),origin,index.assets),'');
  }
  for(const patch of [{mode:'navigate',destination:'document'},{destination:'iframe'},{method:'POST'},
    {headers:new Headers({Range:'bytes=0-5'})},{headers:new Headers({Authorization:'Bearer test'})},
    {url:'https://other.example'+path}]){
    assert.equal(eligiblePath(makeReq(path,patch),origin,index.assets),'');
  }
  assert.equal(manifestFor(signed,'b'.repeat(40)),null);
  assert.equal(manifestFor({...signed,assets:[...signed.assets,{path:'/healthz',bytes,sha256:hex}]},release),null);
});

test('origin response MIME, no-store and credential-dependent varying responses cannot be cached',()=>{
  assert.equal(responseAllowed(networkResponse(body,origin+path),origin+path),true);
  assert.equal(responseAllowed(networkResponse(body,origin+path,'text/html'),origin+path),false);
  assert.equal(responseAllowed(networkResponse(body,origin+path,'application/json'),origin+path),false);
  for(const headers of [{vary:'Accept-Encoding, Cookie'},{'cache-control':'public, no-store'},
    {'cache-control':'private, max-age=10'},{'content-range':'bytes 0-15/17'}]){
    assert.equal(responseAllowed(networkResponse(body,origin+path,'application/javascript',headers),origin+path),false);
  }
});

test('payload digest gate rejects mutated, oversized and truncated bytes',async()=>{
  const expected={bytes,sha256:hex};
  const good=networkResponse(body,origin+path);
  assert.equal(await verifyBytes(good,expected,crypto.subtle),true);
  assert.equal(await verifyBytes(networkResponse(body.slice(0,-1)+'z',origin+path),expected,crypto.subtle),false);
  assert.equal(await verifyBytes(networkResponse(body.slice(0,-1),origin+path),expected,crypto.subtle),false);
  await assert.rejects(verifyBytes(networkResponse(body+'extra',origin+path),expected,crypto.subtle),/Too many bytes/);
});

test('desktop and Android quotas remain bounded; oldest entries leave first',()=>{
  assert.equal(budgetFor('Chrome',{quota:2e9,usage:1e9}),250_000_000);
  assert.equal(budgetFor('Android Chrome',{quota:2e9,usage:1e9}),160*M);
  assert.equal(budgetFor('Android',undefined),12*M);
  assert.equal(budgetFor('Chrome',{quota:5e9,usage:0}),512*M);
  assert.equal(budgetFor('Chrome',{quota:100,usage:100}),0);
  const assets=new Map([['/a',{bytes:8}],['/b',{bytes:8}],['/c',{bytes:6}]]);
  assert.deepEqual(Array.from(planEviction(['/a','/b'],assets,'/c',16)),['/a']);
  assert.equal(planEviction(['/a','/b'],assets,'/c',4),null);
});

test('manifest builder only emits hashed product files; entry picks only explicit startup lazy imports',()=>{
  const e=path.slice(1),css='assets/town-A1b2C3d4.css',stage='assets/stage-E5f6G7h8.js',early='assets/viewer-J1k2L3m4.js';
  const bundle={
    [early]:{fileName:early,type:'chunk',name:'viewer',code:body,imports:[],dynamicImports:[]},
    [e]:{fileName:e,type:'chunk',name:'townBlockout',isEntry:true,code:body,imports:[],dynamicImports:[stage,early],viteMetadata:{importedCss:new Set([css])}},
    [stage]:{fileName:stage,type:'chunk',name:'stage',isEntry:false,code:body,imports:[]},
    [css]:{fileName:css,type:'asset',source:'body{}'},
    'healthz':{fileName:'healthz',type:'asset',source:'no'},
    'assets/plain-name.js':{fileName:'assets/plain-name.js',type:'asset',source:'not fingerprinted'},
  };
  const m=makeTownStaticCacheManifest(bundle,release);
  assert.ok(manifestFor(m,release));
  assert.deepEqual(m.entry,[path,'/'+css,'/'+early]);
  assert.equal(m.assets.find(x=>x.path===path).sha256,hex);
  assert.deepEqual(m.assets.map(x=>x.path).sort(),[path,'/'+css,'/'+stage,'/'+early].sort());
  assert.equal(makeTownStaticCacheManifest(bundle,'local'),null);
});

test('worker verifies, serves and reuses a disk entry; bypasses healthz; never claims clients',async()=>{
  const listeners={}, map=new Map(), network=[];
  const fakeCache={
    match:async u=>map.get(u)?.clone(),
    put:async(u,r)=>{map.set(u,r.clone());},
    keys:async()=>Array.from(map.keys(),url=>({url})),
    delete:async u=>map.delete(u),
  };
  const self={
    clients:{claim:()=>assert.fail('must not force takeover')},registration:{},location:{origin,href:origin+'/town-static-cache-sw.js?release='+release},
    caches:{open:async()=>fakeCache,keys:async()=>[],delete:async()=>{}},navigator:{userAgent:'Chrome'},crypto,
    addEventListener:(kind,listener)=>{listeners[kind]=listener;},
  };
  const fetch=async req=>{
    const url=typeof req==='string'?req:req.url;
    network.push([url,typeof req==='string'?undefined:req.credentials]);
    if(url===origin+'/town-static-cache-manifest.json')return networkResponse(rawManifest,url,'application/json');
    if(url===origin+path)return networkResponse(body,url);
    assert.fail('unexpected network '+url);
  };
  class FakeRequest{constructor(req,init){Object.assign(this,req,init);} }
  runInNewContext(source,{self,fetch,URL,Response,Request:FakeRequest,crypto,TextDecoder,AbortSignal});
  let ready;
  listeners.install({waitUntil:p=>{ready=p;}});
  await ready;
  async function request(req){
    let response;const pending=[];
    listeners.fetch({request:req,respondWith:r=>{response=r;},waitUntil:p=>pending.push(p)});
    const result=response?await (await response).text():undefined;
    await Promise.all(pending);
    return result;
  }
  assert.equal(await request(makeReq('/healthz')),undefined);
  assert.equal(await request(makeReq(path)),body);
  assert.equal(await request(makeReq(path)),body);
  assert.equal(network.filter(([u])=>u===origin+path).length,1);
  assert.equal(network.find(([u])=>u===origin+path)[1],'omit');
});
