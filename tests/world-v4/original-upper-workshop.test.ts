import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {SupportIndex} from '../../src/client/engine/physics/support';
import {decodeUpperWorkshopSurface,upperWorkshopPin} from '../../src/client/engine/physics/original-upper-workshop';

test('frozen workshop GLBs retain the actual static batches and separately named moving pieces',async()=>{
  const root='public'+upperWorkshopPin.uri.slice(0,upperWorkshopPin.uri.lastIndexOf('/')+1),receipt=await readFile(root+'receipt.json');
  assert.equal(createHash('sha256').update(receipt).digest('hex'),'d7664397fac18e06502f4a67d6f2b64dd56322591542cc00643a66fa4a83b9de');
  const p=JSON.parse(receipt.toString());assert.equal(p.mountAllowed,false);assert.equal(p.authority,'none');
  for(const [pin,expectedInstances] of [[p.staticV,238],[p.partsV,4]] as const){
    const b=await readFile('public'+pin.uri);assert.equal(b.length,pin.bytes);assert.equal(createHash('sha256').update(b).digest('hex'),pin.sha256);
    assert.equal(b.toString('ascii',0,4),'glTF');assert.equal(b.readUInt32LE(8),b.length);const g=JSON.parse(b.toString('utf8',20,20+b.readUInt32LE(12)));
    let instances=0;for(const n of g.nodes){const a=n.extensions?.EXT_mesh_gpu_instancing?.attributes;if(a){assert(!('_COLOR_0' in a));instances+=g.accessors[a.TRANSLATION].count;}}
    assert.equal(instances,expectedInstances);assert(g.buffers.every((b:{uri?:string})=>!b.uri));
    if(pin===p.partsV)assert.deepEqual(g.nodes.map((n:{name?:string})=>n.name).filter(Boolean),p.fixtures);
  }
});

test('only the pinned original summit room grants local support; door, four action stances, wall, floor height and unload',async()=>{
  const b=Uint8Array.from(await readFile('public'+upperWorkshopPin.uri)),index=new SupportIndex(),surface=await decodeUpperWorkshopSurface(b.buffer),off=index.registerSurface(surface);
  const H=347.065,blocked=(e:number,n:number,h=H)=>index.bodyBlocked({east:e,north:n,standH:h,radius:.27,domainId:'summit'}),at=(e:number,n:number,domainId='summit')=>index.query({east:e,north:n,heightH:H+.1,maxDrop:.2,domainId});
  for(const [e,n] of [[276.72,696.75],[280.25,696.75],[281.2,699.25],[276.2,698.8]]){assert.equal(at(e,n)?.topH,H);assert(!blocked(e,n));}
  assert(blocked(274.45,698));assert(!blocked(274.45,698,351));assert(!blocked(283.55,698));assert.equal(at(287,698),null);
  assert.equal(at(279,698,'town'),null);off();off();assert.equal(at(279,698),null);assert(!blocked(274.45,698));
  b[0]^=1;await assert.rejects(decodeUpperWorkshopSurface(b.buffer),/hash/);
});
