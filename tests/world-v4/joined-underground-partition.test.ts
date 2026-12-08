import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {loadJoinedUndergroundSelection} from '../../src/client/engine/world/joined-underground-selection';
import {loadJoinedUndergroundPartition} from '../../src/client/engine/world/joined-underground-partition';
import {WorldPartitionIndex} from '../../src/client/engine/world/world-partition';
import {parseCollisionSidecar,toSupportColliders} from '../../src/client/engine/physics/collision-sidecar';
import {SupportIndex} from '../../src/client/engine/physics/support';
const get=async(uri:string,s?:AbortSignal)=>{s?.throwIfAborted();return new Uint8Array(readFileSync('public'+uri.split('?')[0])).buffer};
const groups=['mine','river','city','palace'] as const;
const base=await loadJoinedUndergroundSelection([],{fetchBytes:get});
const closed=await loadJoinedUndergroundPartition(base,{fetchBytes:get});
const read=(p:string)=>JSON.parse(readFileSync(p,'utf8'));
test('all 16 selections preserve old room identities and recover exact selected connector floors and portals',async()=>{
 for(let mask=0;mask<16;mask++){
  const selected=groups.filter((_,i)=>mask&(1<<i)),s=await loadJoinedUndergroundSelection(selected,{fetchBytes:get}),p=await loadJoinedUndergroundPartition(s,{fetchBytes:get});
  const added=selected.length+(selected.includes('city')?6:0);
  assert.equal(p.rooms.length,209+added);assert.equal(p.portals.length,178+added);assert.equal(p.unresolved.length,4+selected.length);
  assert.deepEqual(p.rooms.slice(0,209),closed.rooms);assert.deepEqual(p.portals.slice(0,178),closed.portals);
  const index=new WorldPartitionIndex();for(const c of s.registry.chunks)index.registerChunk(c);index.attach(p);
  assert.deepEqual(index.counts,{chunks:94,rooms:209+added,portals:178+added});
  for(const source of s.oldSources){
   const chunk=s.registry.chunks.find(x=>x.chunkId===source.ownerChunk)!;
   const recipe=read('assets-source/world-v4/underground/native-fusion/r4-legacy-mouth-'+source.group+'/recipe.json'),t=chunk.instances.find(i=>i.assetId.includes('.r4-legacy-mouth-'+source.group+'.'))!.transform;
   const theta=2*Math.atan2(t.rotation[2],t.rotation[3]),cos=Math.cos(theta),sin=Math.sin(theta);
   const map=(v:number[])=>[t.position[0]+v[0]*cos-v[1]*sin,t.position[1]+v[0]*sin+v[1]*cos,t.position[2]+v[2]];
   // Independently verify preserved original mouth rooms against actual selected source recipe.
   for(const r of recipe.rooms){
    const room=p.rooms.find(x=>x.id===chunk.chunkId+'/'+r.id)!;assert.ok(room);
    assert.ok(room.origin.every((v,i)=>Math.abs(v-map(r.bounds[0])[i])<1e-6));
    assert.ok(room.size.every((v,i)=>Math.abs(v-(r.bounds[1][i]-r.bounds[0][i]))<1e-6));
   }
   const rooms=p.rooms.slice(209).filter(r=>r.chunkId===chunk.chunkId),ix=new SupportIndex();
   for(const inst of chunk.instances){
    const a=s.registry.sharedAssets![inst.assetId];
    const raw=read('public'+a.collision.uri);
    const c=toSupportColliders(parseCollisionSidecar(raw,a.assetId),inst.instanceId,inst.transform,{domainId:chunk.domainId});
    for(const f of c.floors)ix.insert(f);for(const b of c.blockers)ix.insert(b);
   }
   for(const r of rooms){
    const center=r.origin.map((v,k)=>v+r.axes[0][k]*r.size[0]/2+r.axes[1][k]*r.size[1]/2);
    const [east,north,height]=center;
    assert.ok(index.roomsAt(r.domainId,east,north,height+.1).some(x=>x.id===r.id));
    assert.ok(ix.query({east,north,heightH:height+.02,maxDrop:.04,domainId:r.domainId}),r.id);
    assert.ok(!ix.bodyBlocked({east,north,standH:height,radius:.27,bodyHeight:1.8,domainId:r.domainId}),r.id);
    assert.equal(index.roomsAt('other',east,north,height+.1).length,0);
    assert.equal(index.roomsAt(r.domainId,east,north,height+500).length,0);
   }
   const pack=source.group==='city'?'c08-city-dogleg-r2':'r4-legacy-bridge-'+source.group+'-0';
   const bridgeRecipe=read('assets-source/world-v4/underground/native-fusion/'+pack+'/recipe.json');
   for(const portal of p.portals.slice(178).filter(x=>x.id.startsWith('joined/'+source.group+'/'))){
    assert.equal(portal.transferAllowed,false);assert.equal(portal.prefetchOnly,true);
    const [east,north,height]=portal.point;
    assert.ok(ix.query({east,north,heightH:height+.02,maxDrop:.04,domainId:source.domainId}),portal.id);
    assert.ok(!ix.bodyBlocked({east,north,standH:height,radius:.27,bodyHeight:1.8,domainId:source.domainId}),portal.id);
    if(portal.id.includes('/internal-')){
     const n=Number(portal.id.split('-').at(-1)),expected=bridgeRecipe.portals.find((p:any)=>p.a==='walk-'+(n-1)&&p.b==='walk-'+n);
     const tr=chunk.instances.find(i=>i.assetId.includes('.'+pack+'.shell.floor-0'))!.transform;
     const ang=2*Math.atan2(tr.rotation[2],tr.rotation[3]),c=Math.cos(ang),s=Math.sin(ang),v=expected.point;
     const world=[tr.position[0]+c*v[0]-s*v[1],tr.position[1]+s*v[0]+c*v[1],tr.position[2]+v[2]];
     assert.ok(portal.point.every((x,i)=>Math.abs(x-world[i])<1e-6));
    }
   }
  }
 }
});
test('selected connector sidecar corruption and cancellation fail closed',async()=>{
 const s=await loadJoinedUndergroundSelection(['city'],{fetchBytes:get});
 await assert.rejects(loadJoinedUndergroundPartition(s,{fetchBytes:async(uri,signal)=>{const b=await get(uri,signal);if(uri.includes('dogleg-r2/floor-0.collider'))new Uint8Array(b)[0]^=1;return b}}),/hash mismatch/);
 const c=new AbortController();c.abort();await assert.rejects(loadJoinedUndergroundPartition(s,{fetchBytes:get,signal:c.signal}),{name:'AbortError'});
});
