import type {TerrainChunk} from '../../../../tools/voxel-tavern/town-blockout/alien-world/core/terrain-handoff';
const resolution=257,colsPerTile=33;
export type OriginalExpeditionPin=Readonly<{uri:string;sha256:string;bytes:number}>;
export type OriginalExpeditionFetch={signal?:AbortSignal;fetchBytes?:(uri:string)=>Promise<ArrayBuffer>};
export async function readVerifiedExpeditionAsset(pin:OriginalExpeditionPin,options:OriginalExpeditionFetch){
 const uri=pin.uri+'?v='+pin.sha256;
 const bytes=options.fetchBytes?await options.fetchBytes(uri):await fetch(uri,{signal:options.signal}).then(r=>{if(!r.ok)throw Error('original expedition HTTP '+r.status);return r.arrayBuffer();});
 options.signal?.throwIfAborted();
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
 if(bytes.byteLength!==pin.bytes||hash!==pin.sha256)throw Error('original expedition asset pin mismatch');
 return bytes;
}

/** Same authored chunk ordering and Float32 vertices as the original source. */
export function createOriginalGa21Ground(heightBytes:ArrayBuffer,ownerId:string,revision:string,halfOpen=false){
 const heights=new DataView(heightBytes),tiles:TerrainChunk[]=[];
 if(heights.byteLength!==resolution**2*4)throw Error('invalid original expedition extent');
 for(let z=0;z<8;z++)for(let x=0;x<8;x++){
  const positions=new Float32Array(colsPerTile**2*3);
  for(let row=0;row<colsPerTile;row++)for(let col=0;col<colsPerTile;col++){
   const e=x*32+col,n=z*32+row,i=(col+row*colsPerTile)*3;
   const h=heights.getFloat32((e+n*resolution)*4,true);
   if(!Number.isFinite(h))throw Error('invalid original expedition height');
   positions[i]=e*2;positions[i+1]=h;positions[i+2]=-n*2;
  }
  tiles.push({ownerId,revision,key:{x,z},lod:2,spacing:2,resolution:colsPerTile,positions,
    bounds:{minEast:x*64,maxEast:(x+1)*64,minNorth:z*64,maxNorth:(z+1)*64},
    // These are the original support vertices; only the V pin owns draw indices.
    indices:new Uint32Array(0),isDisposed:()=>false,dispose:()=>undefined});
 }
 const own=(v:number)=>halfOpen?Math.min(7,Math.floor(v/64)):Math.max(0,Math.ceil(v/64)-1);
 return (e:number,n:number):readonly TerrainChunk[]=>Number.isFinite(e)&&Number.isFinite(n)&&e>=0&&e<=512&&n>=0&&n<=512?[tiles[own(n)*8+own(e)]]:[];
}
