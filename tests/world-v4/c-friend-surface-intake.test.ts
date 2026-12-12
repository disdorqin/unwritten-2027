import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {existsSync,readFileSync} from 'node:fs';
import test from 'node:test';
import type {CompiledAsset,CompiledRegistry} from '../../src/client/engine/world/domain-loader';
import {selectOriginalMirrorTown} from '../../src/client/engine/world/original-mirror-town';
import {loadOriginalWestCraterWalk} from '../../src/client/engine/world/original-west-crater-walk';
import {loadQ1RearArt} from '../../src/client/engine/world/rear-art-intake';
import {loadMountedMountainRoute} from '../../src/client/engine/world/mounted-mountain-route';
import {loadOriginalTourSelection,retireMisplacedTourStation} from '../../src/client/engine/world/original-tour-intake';
import {originalTourRoutePin,originalTourStationAsset} from '../../src/shared/world-v4/original-tour-package';
import {exactPinnedJson} from '../../src/server/c-p01-pinned-json.mjs';
import {createRearArtStatic} from '../../src/server/rear-art-static';
import {createWestCraterStatic} from '../../src/server/west-crater-static';

// Static intake only. A verified byte range or transform is not a frame,
// an installed physical owner or a successful player transfer.
const legacy='assets-source/world-v4/legacy/';
const sha=(b:Buffer)=>createHash('sha256').update(b).digest('hex');
const read=(path:string)=>JSON.parse(readFileSync(legacy+path,'utf8'));
const registry=()=>JSON.parse(exactPinnedJson(readFileSync(legacy+'legacy-world.registry.json'),
  '67e6a9c94f40d7297f6a93bf1f3a670ec99b444aa0ea77c54cba8e614fe4bd55',120625).toString()) as CompiledRegistry;
const asBuffer=(bytes:Buffer)=>Uint8Array.from(bytes).buffer;
const local=async(url:string)=>{
  const [path,pin]=url.split('?v=');
  const file=path===originalTourRoutePin.uri?legacy+originalTourRoutePin.source:'public'+path;
  const raw=readFileSync(file);
  return asBuffer(path.endsWith('.json')?exactPinnedJson(raw,pin):raw);
};

test('surface registry separates original files, visual-only companions and outstanding physical owners',t=>{
  const source=registry(),owners=new Set<string>(),pending:string[]=[];
  const chunks=source.chunks.filter(c=>c.domainId!=='underground');
  assert.equal(chunks.length,37);
  for(const chunk of chunks)for(const i of chunk.instances){
    assert.equal(i.chunkId,chunk.chunkId);
    assert.equal(i.domainId,chunk.domainId);
    assert(!owners.has(i.instanceId),i.instanceId);
    owners.add(i.instanceId);
    const a=source.sharedAssets![i.assetId] as CompiledAsset & {source:{path:string}};
    assert(existsSync(a.source.path),a.source.path);
    for(const v of a.visual.lods){
      const bytes=readFileSync(legacy+v.uri);
      assert.equal(bytes.length,v.byteLength,v.uri);
      assert.equal(sha(bytes),v.sha256,v.uri);
    }
    if(a.collision.uri.startsWith('unresolved://')){
      if(a.collision.supportRequired)pending.push(i.assetId);
      else assert.match(a.collision.uri,/^unresolved:\/\/(original-r31-visual-only|town-walk-subtree\/\d+)$/);
    }else assert.equal(read(a.collision.uri).assetId,i.assetId);
  }
  assert.equal(owners.size,42);
  // Never turn a missing dynamic provider into a visual-only empty sidecar.
  // An original row can also have an independent, corrected runtime selection.
  const known=new Set(['uw.mountain.main-summit.cloud-terrace-art.01','uw.mountain.main-summit.wing-rack.01',
    'uw.crater.meteor-crater.interior-dressing.01','uw.starport.starport.carry-formation.01','uw.starport.starport.flight-site.01']);
  for(const id of pending)assert(known.has(id),'unreviewed support gap '+id);
  t.diagnostic('Legacy rows requiring a separate owner or selection: '+pending.join(', '));
});

test('Q1 supplemental surface GLBs retain exact visual and state bindings outside the base registry',t=>{
  type Resource={id:string;path:string;sha256:string};
  const ledger=read('q1/q1-current-ledger.json') as {
    builders:{associatedChunks:string[];deliveredResources:Resource[]}[];supplementalVisuals:Resource[];
  };
  const resources=ledger.builders.filter(b=>b.associatedChunks.includes('starport'))
    .flatMap(b=>b.deliveredResources).concat(ledger.supplementalVisuals);
  const donor=read('q1/q1-builder-geometry.json'),tiger=read('q1/q1-cave-vault-tiger.json');
  assert.deepEqual(resources.map(r=>r.id).sort(),
    ['mirror-tiger-cue-instance','starport-rack-empty','starport-rack-fitted','starport-staging']);
  for(const r of resources){
    const source=donor.assets[r.id]??tiger.assets[r.id];
    const bytes=readFileSync(r.path);
    assert.equal(sha(bytes),r.sha256,r.path);
    assert.equal(source.sha256,r.sha256);
    assert.equal(source.bytes,bytes.length);
    if(r.id.startsWith('starport-rack-')){
      const gltf=JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)).toString());
      assert.deepEqual(source.rootMatrix.slice(12,15),[324,347,-657]);
      assert.deepEqual(gltf.nodes.find((n:{name:string})=>n.name==='starport-assembly-rack').matrix,source.rootMatrix);
      if(r.id===donor.rackStateBinding.resource){
        for(const part of source.nativeState.installed){
          assert.equal(gltf.nodes[donor.rackStateBinding.parts[part].visibleNode]?.name,part);
        }
      }
    }
  }
  assert.equal(donor.mountAllowed,false);
  assert.equal(tiger.mountAllowed,false);
  t.diagnostic('Source-only candidates. The rack needs one live state owner and the tiger cue is projected separately.');
});

test('Mirror Lake and optional original railway replace a placement exactly once',async()=>{
  const selected=selectOriginalMirrorTown(registry());
  const mirror=selected.registry.chunks.filter(c=>['mirror-lake-core','ice-palace'].includes(c.chunkId));
  assert.equal(mirror.length,2);
  assert.equal(selected.visualDependencies.size,3);
  for(const c of mirror)for(const i of c.instances){
    assert.equal(i.domainId,'town');
    const a=selected.registry.sharedAssets![i.assetId];
    const file='runtime/'+a.collision.uri.split('/').at(-1);
    const bytes=exactPinnedJson(readFileSync(legacy+file),a.collision.sha256!,a.collision.byteLength);
    assert.equal(JSON.parse(bytes.toString()).assetId,i.assetId);
    assert.equal(selected.visualDependencies.get(a.visual.lods[0].uri)?.[0].sha256,a.visual.lods[0].sha256);
  }
  const tour=await loadOriginalTourSelection(undefined,local);
  const town=retireMisplacedTourStation(selected.registry,tour.registry);
  const combined=[...town.chunks,...tour.registry.chunks].flatMap(c=>c.instances);
  assert.equal(combined.filter(i=>i.assetId===originalTourStationAsset).length,1);
  assert.equal(new Set(combined.map(i=>i.instanceId)).size,combined.length);
});

test('mountain and west selectors resolve the corrected resources without a legacy proxy',async()=>{
  const mountain=await loadMountedMountainRoute({fetchBytes:local});
  assert.equal(mountain.registry.chunks.filter(c=>c.chunkId.startsWith('original-rear-ground/')).length,104);
  assert(!mountain.registry.chunks.some(c=>c.instances.some(i=>i.assetId.includes('ridge-proxy'))));
  for(const [uri,pins] of mountain.pins){
    const pin=pins.find(p=>p.uri===uri)!;
    const bytes=readFileSync('public'+uri);
    assert.equal(sha(bytes),pin.sha256,uri);
    assert.equal(bytes.length,pin.bytes,uri);
  }
  const server=await createWestCraterStatic('public/models');
  const get=async(url:string)=>{
    const resource=await server.read(url.split('?')[0]);
    assert(resource,url);
    return asBuffer(resource.bytes);
  };
  const west=await loadOriginalWestCraterWalk({fetchBytes:get});
  assert.equal(west.registry.chunks.filter(c=>c.chunkId.startsWith('original-west/q1-crater/')).length,50);
  for(const c of west.registry.chunks)for(const i of c.instances){
    const a=west.registry.sharedAssets![i.assetId];
    if(a.collision.uri)assert.equal(sha(Buffer.from(await get(a.collision.uri))),a.collision.sha256,a.assetId);
    for(const v of a.visual.lods){
      assert.equal(west.visualDependencies.get(v.uri)?.[0].sha256,v.sha256);
      assert.equal(sha(Buffer.from(await get(v.uri))),v.sha256,v.uri);
    }
  }
});

type Placement={id:string;cluster:string;kind:string;east:number;north:number;height:number;
  rotation:number[];scale:number[];near:boolean;far:boolean};
type Prototype={lods:{file:string;sha256:string;bytes:number}[]};
test('Q1 rear intake preserves every source transform, both scopes, all 39 GLBs and empty physical providers',async()=>{
  const server=createRearArtStatic('public/models');
  const get=(url:string)=>{
    const resource=server.read(url.split('?')[0]);
    assert(resource,url);
    return resource.bytes;
  };
  const art=await loadQ1RearArt({fetchBytes:async url=>asBuffer(get(url))});
  const library:Record<string,Prototype>=read('q1/rear-art/prototypes.json').assets;
  const rows:Placement[]=read('q1/rear-art/placements.json').placements;
  const used=new Set(rows.map(p=>p.kind));
  assert.equal(Object.keys(library).length,13);
  // Zero source placements means no lease. The library also includes two
  // unused templates, whose existence alone cannot justify adding instances.
  assert.deepEqual(Object.keys(library).filter(k=>!used.has(k)).sort(),['ice-tower','shrub-cluster']);
  assert.equal(art.visualDependencies.size,used.size*3);
  for(const [kind,p] of Object.entries(library)){
    const a=art.registry.sharedAssets!['uw.summit.q1-rear-art.'+kind];
    assert.equal(p.lods.length,3);
    if(!used.has(kind)){
      assert.equal(a,undefined);
      for(const v of p.lods)assert.equal(sha(readFileSync(v.file)),v.sha256);
      continue;
    }
    assert.equal(a.collision.supportRequired,false);
    const s=JSON.parse(get(a.collision.uri).toString());
    assert.equal(s.assetId,a.assetId);
    assert.equal(s.floors.length+s.colliders.length+s.surfaces.length+(s.obstacles?.length??0),0);
    for(const [level,v] of p.lods.entries()){
      const lod=a.visual.lods[level];
      assert.equal('public'+lod.uri,v.file);
      assert.equal(art.visualDependencies.get(lod.uri)?.[0].sha256,v.sha256);
      assert.equal(sha(get(lod.uri)),v.sha256);
      assert.equal(get(lod.uri).length,v.bytes);
    }
  }
  const pending=new Map(rows.map(p=>[p.id,p]));
  assert.equal(pending.size,39348);
  const mm=(x:number)=>Math.round(x*1000)/1000||0;
  let near=0,far=0;
  for(const c of art.registry.chunks){
    const scopes=art.variants.get(c.chunkId)!;
    const n=new Set(scopes.near.map(i=>i.instanceId)),f=new Set(scopes.far.map(i=>i.instanceId));
    near+=n.size;far+=f.size;
    assert.equal(n.size+f.size,scopes.near.length+scopes.far.length);
    for(const i of c.instances){
      const p=pending.get(i.instanceId);
      assert(p,i.instanceId);
      pending.delete(i.instanceId);
      assert.equal(c.chunkId,'q1-rear-art/'+p.cluster);
      assert.equal(i.assetId,'uw.summit.q1-rear-art.'+p.kind);
      assert.equal(n.has(p.id),p.near);
      assert.equal(f.has(p.id),p.far);
      assert.deepEqual(i.transform.position,[mm(p.east+300),mm(p.north+676),mm(p.height)]);
      const [x,y,z,w]=p.rotation;
      assert.deepEqual(i.transform.rotation,[x,-z||0,y,w]);
      assert.deepEqual(i.transform.scale,[p.scale[0],p.scale[2],p.scale[1]]);
    }
  }
  assert.equal(pending.size,0);
  assert.deepEqual([near,far],[32876,15903]);
});
