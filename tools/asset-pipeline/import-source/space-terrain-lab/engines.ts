import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {seedFromNumber} from './vendor/inertialref/packages/procedural/src/seed.ts';
import {surfaceGrammar} from './vendor/inertialref/packages/universe/src/grammar.ts';
import {drawnGroundElevation,generateHeightfield} from './vendor/inertialref/packages/universe/src/terrain.ts';
import {regionAddress} from './vendor/inertialref/packages/universe/src/address.ts';
import {regionDirection} from './vendor/inertialref/packages/universe/src/regions.ts';
import * as cj from './vendor/cosmos-terrain/pkg/terrain_generation_bg.js';
export const IR='ebc469eae1247fa41f390d2b3d644ba1621893c1', CJ='10d95a4bb477e03b532bb0da8b4ddf492a323554';
export const WASM_SHA='5527114c5ab508e692b5028f6d08bd12bde431ce8fa2d4087f38418c49c80a9d';
export const planets=[
 {id:'red-gravel',oldSeed:20270101,seed:41001,radius:500000,relief:8000,temperature:240,density:3500,wet:false},
 {id:'floating-garden',oldSeed:20270102,seed:43003,radius:500000,relief:4000,temperature:288,density:5000,wet:true},
 {id:'silent-signal',oldSeed:20270103,seed:45005,radius:500000,relief:3000,temperature:160,density:3000,wet:false},
] as const;
export type Planet=typeof planets[number];
export type Region={face:number,level:number,i:number,j:number};
export type Dir={x:number,y:number,z:number};
export const digest=(b:Uint8Array)=>createHash('sha256').update(b).digest('hex');
export const direction=(r:Region,u:number,v:number)=>regionDirection(regionAddress(r.face,r.level,r.i,r.j),u,v);
let wasmInstance:WebAssembly.Instance;
export async function initCosmos(){
 if(wasmInstance)return;
 const bytes=Buffer.concat([0,1,2].map(i=>Buffer.from(readFileSync(new URL('./vendor/cosmos-terrain/pkg/wasm-part-'+i+'.b64',import.meta.url),'utf8').trim(),'base64')));
 if(bytes.length!==50954||digest(bytes)!==WASM_SHA)throw Error('Cosmos fixed binary mismatch');
 const module=await WebAssembly.compile(bytes);
 const imports=Object.fromEntries([...new Set(WebAssembly.Module.imports(module).map(i=>i.module))].map(k=>[k,cj]));
 wasmInstance=await WebAssembly.instantiate(module,imports);
 cj.__wbg_set_wasm(wasmInstance.exports);
 (wasmInstance.exports.__wbindgen_start as Function)();
}
export function makeIR(p:Planet){
 const seed=seedFromNumber(p.seed),grammar=surfaceGrammar(seed,{mass:4/3*Math.PI*p.radius**3*p.density,meanRadius:p.radius,atmosphere:p.wet?{surfaceDensity:1.2,scaleHeight:8000}:null,temperature:p.temperature,tidalProxy:0,hasOcean:p.wet,hadOcean:p.wet,reliefSpent:0.5,publishedRelief:p.relief} as any);
 const surface={seed,maxElevation:p.relief,roughness:4,seaLevel:p.wet?0:null,grammar};
 return {id:'inertialref',revision:IR,planet:p,heights:(ds:Dir[])=>Float32Array.from(ds,d=>drawnGroundElevation(surface as any,d as any)),native:(r:Region,res:number)=>generateHeightfield(surface as any,{region:regionAddress(r.face,r.level,r.i,r.j),resolution:res,border:0,seabed:true}).elevations};
}
export function makeCJ(p:Planet){
 const settings=()=>{const s=new cj.TerrainSettings();
 s.planet_diameter=p.radius*2;s.seed=p.seed;s.continent_base_height=p.relief*.35;s.max_mountain_height=p.relief*.55;s.max_bump_height=p.relief*.1;s.continents_frequency=4;s.bumps_frequency=48;s.mountains_frequency=16;s.continents_fragmentation=p.wet?.65:.25;return s;};const s=settings();
 return {id:'cosmos',revision:CJ,planet:p,heights:(ds:Dir[])=>{const coords=new Float64Array(ds.length*2),h=new Float32Array(ds.length);ds.forEach((d,i)=>{coords[2*i]=Math.asin(Math.max(-1,Math.min(1,d.y)));coords[2*i+1]=Math.atan2(d.z,d.x)});cj.compute_heights(s,coords,h);return h;},native:(r:Region,res:number)=>{const n=2**r.level,u=(r.i+.5)*2/n-1,v=(r.j+.5)*2/n-1;const cube=[[1,v,-u],[-1,v,u],[u,1,-v],[u,-1,v],[u,v,1],[-u,v,-1]][r.face].map(x=>x*p.radius);const face=[3,2,0,1,4,5][r.face];const b=new cj.BuildData(r.level,face,...cube,res,settings());const positions=new Float32Array(res*res*3),normals=new Float32Array(positions.length),indices=new Uint16Array((res-1)**2*6);const out=cj.build_chunk_vertex_data(b,positions,indices,normals,new Float32Array(0),0);out.free();b.free();return {positions,normals,indices}},dispose:()=>s.free()};
}
export type Engine=ReturnType<typeof makeIR>|ReturnType<typeof makeCJ>;
