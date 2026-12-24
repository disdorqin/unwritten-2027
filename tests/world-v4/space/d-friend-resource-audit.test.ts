/** Offline source audit only. No launch authority, live provider or mounted V/S claim. */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import artifacts from '../../../src/client/engine/world/cosmos-runtime-artifacts.generated.json';

type Pin = {bytes:number; sha256:string};
type Resource = Pin & {path:string; uri:string; externalDependencies?:string[]};
type Placement = {assetId:string; package:string; sourceChunk:string; sourceInstanceId:string;
  compiledTransform:{position:number[]}};
type Registry = {
  candidateOnly:boolean; mountAllowed:boolean;
  domainPartitions:Record<string,string[]>;
  placements:Record<string,Placement>;
  assetDefinitions:Record<string,{assetId:string; visual:{lods:{level:number;uri:string}[]}; collision:{uri:string}}>;
  resourceIndex:Record<string,Resource>;
  sidecarIndex:Record<string,{source:Resource; category:string; mountAllowed:boolean; sourceReferences:string[]}>;
};

function checked(path:string, pin:Pin) {
  const data=readFileSync(path);
  assert.equal(data.length,pin.bytes,path);
  assert.equal(createHash('sha256').update(data).digest('hex'),pin.sha256,path);
  return data;
}

test('Cosmos candidate worker embeds the exact distributed WASM digest',()=>{
  const {worker,wasm}=artifacts;
  assert.equal(artifacts.authority,'none');
  assert.equal(artifacts.candidateOnly,true);
  assert.equal(worker.uri,'/models/world-v4/terrain/cosmos-worker-'+worker.sha256.slice(0,16)+'.js');
  assert.equal(wasm.uri,'/models/world-v4/terrain/cosmos-'+wasm.sha256.slice(0,16)+'.wasm');
  assert.ok(checked('public'+worker.uri,worker).includes(wasm.sha256));
  assert.ok(WebAssembly.validate(checked('public'+wasm.uri,wasm)));
});

test('X01–X06 candidate placements resolve to pinned orbital, terrain, pad and facility sources',t=>{
  const base='assets-source/world-v4/review-d6-pre/';
  const registry:Registry=JSON.parse(readFileSync(base+'registry-candidate.json','utf8'));
  const seams=JSON.parse(readFileSync(base+'d18-authored-site-seams-receipt.json','utf8'));
  for(const record of [registry,seams]) {
    assert.equal(record.candidateOnly,true);
    assert.equal(record.mountAllowed,false);
  }
  const resources=new Set<string>(), assets=new Map<string,Buffer>();
  function verifyResource(uri:string) {
    if(resources.has(uri))return;
    const pin=registry.resourceIndex[uri];
    assert.ok(pin,uri);
    assert.equal(pin.path,'public'+uri);
    checked(pin.path,pin);
    resources.add(uri);
    for(const dep of pin.externalDependencies??[])verifyResource(dep);
  }
  function verifyAsset(id:string) {
    const cached=assets.get(id);
    if(cached)return cached;
    const def=registry.assetDefinitions[id], side=registry.sidecarIndex[id];
    assert.equal(def.assetId,id);
    assert.equal(side.mountAllowed,false,id);
    assert.ok(def.visual.lods.some(l=>l.level===0),id);
    for(const lod of def.visual.lods)verifyResource(lod.uri);
    for(const ref of side.sourceReferences)assert.ok(def.visual.lods.some(l=>l.uri===ref),ref);
    // Only the original sidecar is audited. Orbit proxies have no terrain support.
    if(side.category!=='explicit-visual-only')assert.equal(def.collision.uri,side.source.path,id);
    // The historical D receipts were emitted from a Windows CRLF checkout. Only
    // source JSON may reproduce those exact pinned bytes; runtime V stays strict.
    const raw=readFileSync(side.source.path);
    const crlf=Buffer.from(raw.toString('utf8').replace(/\r?\n/g,'\r\n'));
    const source=[raw,crlf].find(b=>b.length===side.source.bytes&&createHash('sha256').update(b).digest('hex')===side.source.sha256);
    assert.ok(source,side.source.path+' historical source byte pin');
    assets.set(id,source);
    return source;
  }
  const bodies=['red','red','garden','garden','silent','silent'];
  assert.equal(seams.rows.length,bodies.length);
  for(const [i,body] of bodies.entries()) {
    const domain='candidate-x0'+(i+1), row=seams.rows[i];
    assert.equal(row.candidate,domain);
    assert.equal(row.body,body);
    const orbit='uw.alien.orbital-proxies-r3.'+body;
    assert.equal(registry.sidecarIndex[orbit].category,'explicit-visual-only');
    verifyAsset(orbit);
    const chunks=new Set(registry.domainPartitions[domain]);
    const placements=Object.values(registry.placements).filter(p=>chunks.has(p.sourceChunk));
    const pad=placements.filter(p=>p.sourceInstanceId==='landing-pad');
    assert.equal(pad.length,1,domain);
    const site=pad[0].package, prefix='uw.'+site.replace('/','.')+'.';
    assert.equal(pad[0].assetId,prefix+'landing-pad');
    const [east,north,height]=pad[0].compiledTransform.position;
    assert.deepEqual([east,north],[row.pad.e,row.pad.n]);
    const support=JSON.parse(verifyAsset(pad[0].assetId).toString());
    assert.ok(support.polygon.length>=3);
    for(const [, ,z] of support.polygon)assert.ok(Math.abs(height+z-row.pad.h)<1e-6,domain);
    for(let x=0;x<8;x++)for(let y=0;y<8;y++) {
      const tile='terrain-'+x+'-'+y, id=prefix+tile;
      const p=registry.placements[site+':'+tile];
      assert.ok(chunks.has(p.sourceChunk),id);
      assert.equal(p.assetId,id);
      assert.deepEqual(p.compiledTransform.position,[x*64,y*64,0]);
      assert.equal(registry.sidecarIndex[id].category,'heightfield-provider-required');
      const surface=JSON.parse(verifyAsset(id).toString());
      const near=registry.assetDefinitions[id].visual.lods.find(l=>l.level===0)!;
      assert.equal(surface.nearSha256,registry.resourceIndex[near.uri].sha256,id);
      if(x===1&&y===1)assert.equal(surface.heightsEN[0][0],height,domain);
    }
    const facilities=placements.filter(p=>p.package===site&&p.sourceInstanceId.startsWith('facility-'));
    for(const part of ['entry-frame','entry-landing','entry-leaf'])
      assert.ok(facilities.some(p=>p.assetId==='uw.alien.shared-r2.'+part),domain+' '+part);
    for(const p of facilities)verifyAsset(p.assetId);
  }
  t.diagnostic(assets.size+' original sidecars, '+resources.size+' visual resources including dependencies');
});
