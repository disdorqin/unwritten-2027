/** Node-only comparison/locked-source loader. The canonical Cosmos equations
 * are implemented once in cosmos-core.ts, also used by the browser Worker. */
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {seedFromNumber} from './vendor/inertialref/packages/procedural/src/seed.ts';
import {surfaceGrammar} from './vendor/inertialref/packages/universe/src/grammar.ts';
import {drawnGroundElevation,generateHeightfield} from './vendor/inertialref/packages/universe/src/terrain.ts';
import {regionAddress} from './vendor/inertialref/packages/universe/src/address.ts';
import {initCosmosBytes,makeCJ,type Planet,type Region,type Dir} from './cosmos-core.ts';
export {CJ,WASM_SHA,planets,direction,makeCJ} from './cosmos-core.ts';
export type {Planet,Region,Dir} from './cosmos-core.ts';
export const digest=(b:Uint8Array)=>createHash('sha256').update(b).digest('hex');
export const IR='ebc469eae1247fa41f390d2b3d644ba1621893c1';
let init:Promise<void>|undefined;
export async function initCosmos(){
 if(!init){const bytes=Buffer.concat([0,1,2].map(i=>Buffer.from(readFileSync(new URL('./vendor/cosmos-terrain/pkg/wasm-part-'+i+'.b64',import.meta.url),'utf8').trim(),'base64')));init=initCosmosBytes(bytes).catch(e=>{init=undefined;throw e;});}
 return init;
}
export function makeIR(p:Planet){
 const seed=seedFromNumber(p.seed),grammar=surfaceGrammar(seed,{mass:4/3*Math.PI*p.radius**3*p.density,meanRadius:p.radius,atmosphere:p.wet?{surfaceDensity:1.2,scaleHeight:8000}:null,temperature:p.temperature,tidalProxy:0,hasOcean:p.wet,hadOcean:p.wet,reliefSpent:0.5,publishedRelief:p.relief} as any);
 const surface={seed,maxElevation:p.relief,roughness:4,seaLevel:p.wet?0:null,grammar};
 return {id:'inertialref',revision:IR,planet:p,heights:(ds:Dir[])=>Float32Array.from(ds,d=>drawnGroundElevation(surface as any,d as any)),native:(r:Region,res:number)=>generateHeightfield(surface as any,{region:regionAddress(r.face,r.level,r.i,r.j),resolution:res,border:0,seabed:true}).elevations};
}
export type Engine=ReturnType<typeof makeIR>|ReturnType<typeof makeCJ>;
