/** Single portable canonical Cosmos kernel. Node and browser share this file.
 * Same locked upstream WASM and unchanged height/native sampling equations. */
import {regionAddress} from './vendor/inertialref/packages/universe/src/address.ts';
import {regionDirection} from './vendor/inertialref/packages/universe/src/regions.ts';
import * as cj from './vendor/cosmos-terrain/pkg/terrain_generation_bg.js';
import {digest} from './byte-hash.ts';
export const CJ='10d95a4bb477e03b532bb0da8b4ddf492a323554';
declare const __UW_COSMOS_WASM_SHA__:string;
export const WASM_SHA=typeof __UW_COSMOS_WASM_SHA__==='string'?__UW_COSMOS_WASM_SHA__:'5527114c5ab508e692b5028f6d08bd12bde431ce8fa2d4087f38418c49c80a9d';
export const planets=[
 {id:'red-gravel',oldSeed:20270101,seed:41001,radius:500000,relief:8000,temperature:240,density:3500,wet:false},
 {id:'floating-garden',oldSeed:20270102,seed:43003,radius:500000,relief:4000,temperature:288,density:5000,wet:true},
 {id:'silent-signal',oldSeed:20270103,seed:45005,radius:500000,relief:3000,temperature:160,density:3000,wet:false},
] as const;
export type Planet=typeof planets[number];
export type Region={face:number;level:number;i:number;j:number};
export type Dir={x:number;y:number;z:number};
export const direction=(r:Region,u:number,v:number)=>regionDirection(regionAddress(r.face,r.level,r.i,r.j),u,v);
let initialized:Promise<void>|undefined;
export function initCosmosBytes(input:Uint8Array){
 const bytes=new Uint8Array(input);if(bytes.length!==50954||digest(bytes)!==WASM_SHA)throw Error('Cosmos fixed binary mismatch');
 if(!initialized)initialized=(async()=>{
  const module=await WebAssembly.compile(bytes);
  const imports=Object.fromEntries([...new Set(WebAssembly.Module.imports(module).map(i=>i.module))].map(k=>[k,cj]));
  const instance=await WebAssembly.instantiate(module,imports);
  cj.__wbg_set_wasm(instance.exports);(instance.exports.__wbindgen_start as Function)();
 })().catch(e=>{initialized=undefined;throw e;});
 return initialized;
}
export function makeCJ(p:Planet){
 const settings=()=>{const s=new cj.TerrainSettings();
 s.planet_diameter=p.radius*2;s.seed=p.seed;s.continent_base_height=p.relief*.35;s.max_mountain_height=p.relief*.55;s.max_bump_height=p.relief*.1;s.continents_frequency=4;s.bumps_frequency=48;s.mountains_frequency=16;s.continents_fragmentation=p.wet?.65:.25;return s;};const s=settings();
 return {id:'cosmos',revision:CJ,planet:p,heights:(ds:Dir[])=>{const coords=new Float64Array(ds.length*2),h=new Float32Array(ds.length);ds.forEach((d,i)=>{coords[2*i]=Math.asin(Math.max(-1,Math.min(1,d.y)));coords[2*i+1]=Math.atan2(d.z,d.x)});cj.compute_heights(s,coords,h);return h;},native:(r:Region,res:number)=>{const n=2**r.level,u=(r.i+.5)*2/n-1,v=(r.j+.5)*2/n-1;const cube=[[1,v,-u],[-1,v,u],[u,1,-v],[u,-1,v],[u,v,1],[-u,v,-1]][r.face].map(x=>x*p.radius);const face=[3,2,0,1,4,5][r.face];const b=new cj.BuildData(r.level,face,...cube,res,settings());const positions=new Float32Array(res*res*3),normals=new Float32Array(positions.length),indices=new Uint16Array((res-1)**2*6);const out=cj.build_chunk_vertex_data(b,positions,indices,normals,new Float32Array(0),0);out.free();b.free();return {positions,normals,indices}},dispose:()=>s.free()};
}
