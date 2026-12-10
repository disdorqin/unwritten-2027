import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {createHash} from 'node:crypto';import {BufferAttribute,BufferGeometry,Mesh,MeshBasicMaterial,DoubleSide,Raycaster,Vector3} from 'three';
import {loadOriginalSecondShaft,secondShaftChunk,syncSecondShaftRoots} from '../../src/client/engine/world/original-second-shaft';
import {originalSecondShaftPins as p} from '../../src/shared/original-second-shaft-pins';
const bytes=async(uri:string)=>new Uint8Array(await readFile('public'+uri.split('?')[0])).buffer;
const load=await loadOriginalSecondShaft(new AbortController().signal,bytes),sur=load.sourceGridSurfaces.get(secondShaftChunk)!,s=JSON.parse(new TextDecoder().decode(await bytes(p.support.uri))),lo=s.lower,hi=s.upper;
const {DomainLoader}=await import("../../src/client/engine/world/domain-loader");const {ChunkStreamPlanner}=await import("../../src/client/engine/world/streaming");const dl=new DomainLoader({app:{root:{}},planner:new ChunkStreamPlanner()} as any);dl.indexVerifiedSelection(load);assert.ok(dl.getSpatialScopeAt(s.frame.domainId,lo.east,lo.north,lo.height));
assert.equal(lo.east,hi.east);assert.equal(lo.north,hi.north);assert.equal(hi.height-lo.height,49);
assert.equal(sur.walkSupport!({east:lo.east,north:lo.north,radius:.4,standH:-140,maxStep:.25}),-140);
assert.equal(sur.sample(lo.east+148,lo.north),null);await assert.rejects(loadOriginalSecondShaft(new AbortController().signal,async()=>new Uint8Array(4).buffer),/pin/);
function cast(b:Buffer,up:boolean){const n=b.readUInt32LE(12),j=JSON.parse(b.subarray(20,20+n).toString()),data=b.subarray(28+n);
 const a=(id:number)=>{const x=j.accessors[id],v=j.bufferViews[x.bufferView],o=(v.byteOffset??0)+(x.byteOffset??0),k=x.type==='VEC3'?3:1,N=x.count*k;
 const read=x.componentType===5126?((i:number)=>data.readFloatLE(o+i*4)):x.componentType===5125?((i:number)=>data.readUInt32LE(o+i*4)):((i:number)=>data.readUInt16LE(o+i*2));
 return new BufferAttribute(x.componentType===5126?Float32Array.from({length:N},(_,i)=>read(i)):Uint32Array.from({length:N},(_,i)=>read(i)),k)};
 const m=new MeshBasicMaterial({side:DoubleSide}),meshes=j.meshes.flatMap((mesh:any)=>mesh.primitives.map((prim:any)=>{let g=new BufferGeometry().setAttribute('position',a(prim.attributes.POSITION));if(prim.indices!=null)g.setIndex(a(prim.indices));return new Mesh(g,m)}));
 return new Raycaster(new Vector3(0,up?1.6:.25,-2),new Vector3(0,up?1:-1,0)).intersectObjects(meshes).map(h=>h.point.y);}
for(const v of Object.values(p)){const b=Buffer.from(await bytes(v.uri));assert.equal(b.length,v.bytes);assert.equal(createHash('sha256').update(b).digest('hex'),v.sha256)}
const station=Buffer.from(await bytes(p.station.uri)),plate=Buffer.from(await bytes(p.plate.uri));
assert.ok(cast(station,false).some(y=>Math.abs(y)<.026));assert.ok(!cast(station,true).some(y=>y<5.3));assert.ok(cast(plate,true).some(y=>y>=4.9&&y<5.3));
const roots=['plate','cage'].map(k=>({name:secondShaftChunk+'.'+k,enabled:true})),t={kind:'lift',tripId:1,sourceRevision:4,sourceDomain:'underground/mine',targetDomain:'underground/mine-2',travelMs:25000,elapsedMs:123} as const;
for(const [trip,receipt,want] of [[undefined,false,[true,false]],[t,false,[false,false]],[{...t,elapsedMs:25000},false,[true,false]],[{...t,elapsedMs:25000},true,[true,true]]] as const){syncSecondShaftRoots(roots,trip,receipt);assert.deepEqual(roots.map(r=>r.enabled),want)}
console.log('PASS: four pins; source grid/docks; serialized station floor, aperture and plate rays; guarded docked lift presentation');
const {secondShaftArrivalMounted}=await import('../../src/client/engine/world/original-second-shaft');
const entities=['station','plate','cage'].map(k=>({name:secondShaftChunk+'.'+k,enabled:k==='station'}));
assert.equal(secondShaftArrivalMounted([],entities),false);assert.equal(secondShaftArrivalMounted([secondShaftChunk],undefined),false);
assert.equal(secondShaftArrivalMounted([secondShaftChunk],entities.slice(1)),false);assert.equal(secondShaftArrivalMounted([secondShaftChunk],entities),true);
