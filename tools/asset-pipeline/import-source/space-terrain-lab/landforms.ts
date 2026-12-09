import type {Dir,Engine,Planet} from './engines.ts';
export const PROFILE_REV='uw-three-landforms-v1';
const clamp=(v:number)=>Math.max(0,Math.min(1,v));
const smooth=(v:number)=>{const t=clamp(v);return t*t*(3-2*t)};
const gaussian=(v:number,w:number)=>Math.exp(-((v/w)**2));
// A finite, authored geological specification in a body-fixed tangent chart.
// It is shared by both algorithms, has a smooth identity band at its outer
// edge, and is never applied to the six existing local domains.
export function localLandform(p:Planet,e:number,n:number){
 const radius=Math.hypot(e,n),weight=1-smooth((radius-800)/800);
 const phase=(p.seed%97)/97*Math.PI*2;
 if(p.id==='red-gravel'){
  const x=e-65*Math.sin(n/145+phase);
  // wide dry channel + its two rims; gently stepped rock shelf on the east.
  return {weight,offset:-28*gaussian(x,65)+12*gaussian(Math.abs(x)-115,38)+8*smooth((e-140)/70)};
 }
 if(p.id==='floating-garden'){
  // lake depression, island, gently rolling shores, no surface-water collision.
  const r=Math.hypot(e+120,n-60);
  return {weight,offset:-15*gaussian(r,150)+20*gaussian(r,40)+4*Math.sin(e/115)*Math.cos(n/145)};
 }
 // impact bowl / raised rim plus a separate narrow rift.
 const r=Math.hypot(e-60,n+40),rift=e+220-30*Math.sin(n/100+phase);
 return {weight,offset:-32*(1-smooth(r/150))+12*gaussian(r-175,26)-9*gaussian(rift,27)};
}
export function chart(p:Planet,d:Dir){return d.z>0?{e:p.radius*d.x/d.z,n:p.radius*d.y/d.z}:null;}
export function composeLandforms<T extends Engine>(engine:T):T{
 const p=engine.planet,datum=engine.heights([{x:0,y:0,z:1}])[0];
 return {...engine,revision:engine.revision+'+'+PROFILE_REV,heights:(ds:Dir[])=>{
  const raw=engine.heights(ds);return Float32Array.from(raw,(h,i)=>{
   const q=chart(p,ds[i]);if(!q)return h;
   const {weight,offset}=localLandform(p,q.e,q.n);
   // keep actual upstream base texture while matching the same local relief
   // requirement; no change beyond the authored transition band.
   return h*(1-weight)+(datum+.025*(h-datum)+offset)*weight;
  });
 }} as T;
}
