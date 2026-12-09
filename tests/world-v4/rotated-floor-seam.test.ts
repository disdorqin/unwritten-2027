import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {parseCollisionSidecar,toSupportColliders} from '../../src/client/engine/physics/collision-sidecar';
import {SupportIndex} from '../../src/client/engine/physics/support';
import type {CompiledRegistry} from '../../src/client/engine/world/domain-loader';
test('exact rotated city dogleg seam belongs to original tile without expanding footprint',()=>{
 const reg=JSON.parse(readFileSync('public/models/world-v4/underground/runtime/c-aperture-city-review.registry.json','utf8')) as CompiledRegistry;
 const e=JSON.parse(readFileSync('public/models/world-v4/underground/runtime/c-aperture-city-review.envelope.json','utf8'));
 const index=new SupportIndex(),domainId='underground/warrior-city';
 const instance=reg.chunks[0].instances.find(x=>x.assetId.includes('dogleg-r2.shell.floor-6'))!;
 const asset=reg.sharedAssets![instance.assetId],raw=JSON.parse(readFileSync('public'+asset.collision.uri,'utf8'));
 for(const f of toSupportColliders(parseCollisionSidecar(raw,instance.assetId),instance.instanceId,instance.transform,{domainId}).floors)index.insert(f);
 const [east,north,height]=e.links[0].point;
 const theta=2*Math.atan2(instance.transform.rotation[2],instance.transform.rotation[3]),dx=-Math.sin(theta),dn=Math.cos(theta);
 const query=(offset:number)=>index.query({east:east+dx*offset,north:north+dn*offset,heightH:height+.02,maxDrop:.04,domainId});
 assert.ok(query(0));assert.ok(query(-.00001));assert.equal(query(.00001),null);
 assert.equal(index.query({east,north,heightH:height+.02,maxDrop:.04,domainId:'underground/mine'}),null);
});
