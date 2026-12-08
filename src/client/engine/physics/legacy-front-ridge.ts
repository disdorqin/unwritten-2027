import type { SupportSurfaceProvider } from './support';

/** Frozen original source pair. A verified S grid is not permission to mount:
 * the original visual selection, all obstacles and transport/authority guards
 * must also be accepted by the unique host. Never use the ridge proxy for V. */
export const LEGACY_FRONT_RIDGE_SOURCE = Object.freeze({
  visualSha256: '3a816b46da279ed3551a2aebd5f87027db8d51f3f24ad0e332595074ce565049',
  supportUri: '/models/world-v4/legacy/front-ridge-source-grid-r1.bin',
  supportSha256: '922d82cfccb2eb37440a3048e7647a4f5f461c5e56bfc65b08d447504ee27503',
  supportBytes: 1403916,
});
const WEST=0,SOUTH=270,W=641,H=531,C=W-1,R=H-1,HEADER=32;
const HEIGHT_BYTES=W*H*4,MASK_BYTES=Math.ceil(C*R/8);

/** Verify once and share the exact one-metre triangle field across cheap
 * chunk views. No per-LOD collision rebuild, no unowned cells filled in. */
export async function prepareLegacyFrontRidgeSupport(bytes:ArrayBuffer, visualSha256:string) {
  if(visualSha256!==LEGACY_FRONT_RIDGE_SOURCE.visualSha256 || bytes.byteLength!==LEGACY_FRONT_RIDGE_SOURCE.supportBytes)
    throw Error('front ridge source pair mismatch');
  const snapshot=bytes.slice(0);
  const digest=await crypto.subtle.digest('SHA-256',snapshot);
  const hex=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
  if(hex!==LEGACY_FRONT_RIDGE_SOURCE.supportSha256)throw Error('front ridge support hash mismatch');
  const d=new DataView(snapshot);
  if(d.getUint32(0,false)!==0x43525331||d.getUint32(4,true)!==1||d.getInt32(8,true)!==WEST
    ||d.getInt32(12,true)!==SOUTH||d.getUint32(16,true)!==W||d.getUint32(20,true)!==H
    ||d.getUint32(24,true)!==HEIGHT_BYTES||d.getUint32(28,true)!==MASK_BYTES
    ||HEADER+HEIGHT_BYTES+MASK_BYTES!==d.byteLength)throw Error('invalid front ridge support header');
  const get=(e:number,n:number)=>d.getFloat32(HEADER+(n*W+e)*4,true);
  let bottomH=Infinity,topH=-Infinity;
  for(let n=0;n<H;n++)for(let e=0;e<W;e++){
    const v=get(e,n);if(!Number.isFinite(v))throw Error('invalid front ridge height');
    bottomH=Math.min(bottomH,v);topH=Math.max(topH,v);
  }
  function ownsCell(east:number,north:number){
    const e=east-WEST,n=north-SOUTH;
    if(!Number.isInteger(e)||!Number.isInteger(n)||e<0||e>=C||n<0||n>=R)return false;
    const i=n*C+e;
    return !!(d.getUint8(HEADER+HEIGHT_BYTES+(i>>3))&(1<<(i&7)));
  }
  function sample(east:number,north:number){
    if(!Number.isFinite(east)||!Number.isFinite(north))return null;
    const e=Math.floor(east),n=Math.floor(north);
    if(!ownsCell(e,n))return null;
    const x=e-WEST,z=n-SOUTH,u=east-e,v=north-n;
    const a=get(x,z),b=get(x+1,z),c=get(x,z+1),f=get(x+1,z+1);
    // Identical split/arithmetic to original terrain.groundHeightAt and ridge field.
    const low=u+v<=1;
    const heightH=low?a+(b-a)*u+(c-a)*v:f+(c-f)*(1-u)+(b-f)*(1-v);
    const de=low?b-a:f-c,dn=low?c-a:f-b,len=Math.hypot(de,dn,1);
    return {heightH,normal:[-de/len,-dn/len,1/len] as const};
  }
  return {ownsCell,sample,createProvider(chunkId:string,scope:{west:number;east:number;south:number;north:number}):SupportSurfaceProvider{
    if(!chunkId||![scope.west,scope.east,scope.south,scope.north].every(Number.isInteger)
      ||scope.west<WEST||scope.east>WEST+C||scope.south<SOUTH||scope.north>SOUTH+R
      ||scope.west>=scope.east||scope.south>=scope.north)throw Error('front ridge scope outside original field');
    const bounds={...scope,bottomH,topH};
    return {id:'legacy.front-ridge.source-grid.r1:'+chunkId,chunkId,domainId:'mountain',bounds,
      sample(e,n){return e>=bounds.west&&e<bounds.east&&n>=bounds.south&&n<bounds.north?sample(e,n):null}};
  }};
}
