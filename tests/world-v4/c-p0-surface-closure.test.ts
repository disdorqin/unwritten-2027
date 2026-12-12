import assert from 'node:assert/strict';
import test from 'node:test';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';

// C0 surface parity, static half of the closed chain:
//   3.6 authored builder root -> split GLB -> index sha -> registry sharedAsset
//   -> chunk instance placement. The browser half (HTTP GET -> loader/slot ->
//   entity/culled draw) is covered by the P0 specs and c-p0-residence-parity.
const LEGACY='assets-source/world-v4/legacy/';
const index=JSON.parse(readFileSync(LEGACY+'town-walk-subtrees.index.json','utf8'));
const registry=JSON.parse(readFileSync(LEGACY+'legacy-world.registry.json','utf8'));
const ST= 'uw.town.town-street.original-town-walk.01.';
const roots=[
 {rootId:51,name:'tavern'},
 {rootId:164,name:'post-office'},
 {rootId:201,name:'long-hall'},
 {rootId:204,name:'cabins'},
 {rootId:207,name:'lantern-workshop'},
 {rootId:242,name:'lighthouse'},
];

const sha=(p:string)=>createHash('sha256').update(readFileSync(LEGACY+p)).digest('hex');
const part=(rootId:number)=>index.parts.find((p:any)=>p.rootId===rootId);
const asset=(rootId:number)=>registry.sharedAssets[ST+'subtree-'+rootId];

test('source split index hashes every named root GLB byte-for-byte',()=>{
 assert.equal(index.split,'authored-glb-root');
 assert.equal(index.source.path,'assets-source/world-v4/legacy/glb/uw.town.town-street.original-town-walk.01.glb');
 for(const r of roots){
  const p=part(r.rootId)!;
  assert.ok(p,`missing split part ${r.name}`);
  assert.equal(p.name,r.name);
  assert.equal(sha(p.uri),p.sha256,`${r.name} index sha`);
  assert.ok(p.gzipBytes>0 && p.bytes>p.gzipBytes,`${r.name} gzip sanity`);
 }
});

test('every named root resolves from registry sharedAsset to a mounted town instance',()=>{
 const chunksByAsset=new Map<string,any[]>();
 for(const c of registry.chunks)for(const id of (c.assetIds??[])){
  const list=chunksByAsset.get(id)??[];list.push(c);chunksByAsset.set(id,list);
 }
 for(const r of roots){
  const a=asset(r.rootId)!;
  assert.ok(a,`missing sharedAsset for ${r.name}`);
  const lod=a.visual.lods[0];
  assert.equal(lod.uri,part(r.rootId).uri,`${r.name} lod uri`);
  assert.equal(lod.sha256,sha(lod.uri),`${r.name} lod sha matches disk`);
  assert.equal(lod.sha256,part(r.rootId).sha256,`${r.name} registry==index sha`);
  const aid=ST+'subtree-'+r.rootId;
  const owners=chunksByAsset.get(aid)??[];
  assert.ok(owners.length>0,`${r.name} has no chunk owner`);
  const instanceId=ST+'i01.node-'+r.rootId;
  const ownersWithInstance=owners.filter(c=>(c.instances??[]).some((i:any)=>i.instanceId===instanceId));
  assert.ok(ownersWithInstance.length>0,`${r.name} chunk has no ${instanceId}`);
  for(const c of ownersWithInstance){
   const inst=c.instances.find((i:any)=>i.instanceId===instanceId);
   assert.equal(inst.assetId,aid);
   assert.equal(c.domainId,'town');
   const [e,,n]=inst.transform.position;
   assert.ok(Number.isFinite(e)&&Number.isFinite(n));
  }
 }
});

test('P0 companion roots keep their exact authored placements, no duplicate identity',()=>{
 // The three roots the audit actually closed have companion wiring in the
 // formal host; assert the placement IDs are unique so no two physical owners
 // can claim the same source art (H2 failure mode).
 const seen=new Set<string>();
 for(const c of registry.chunks)for(const i of (c.instances??[])){
  if(!/node-(51|164|242)$/.test(i.instanceId))continue;
  assert.ok(!seen.has(i.instanceId),'duplicate instance '+i.instanceId);
  seen.add(i.instanceId);
 }
 assert.deepEqual([...seen].sort(),[51,164,242].map(r=>ST+'i01.node-'+r).sort());
});
