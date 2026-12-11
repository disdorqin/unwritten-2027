import {createGzip} from 'node:zlib';
import {pipeline} from 'node:stream/promises';
import type {Readable} from 'node:stream';
import type {ServerResponse} from 'node:http';

/** GLB is a binary mesh container, not inherently compressed. Negotiate
 * transport gzip without changing decoded bytes, asset pins, or geometry.
 * No global proxy tuning and no compression of presence/event traffic. */
export function glbTransferGzip(path:string,size:number,acceptEncoding:string|undefined):boolean{
 if(!path.endsWith('.glb')||size<256*1024||!acceptEncoding)return false;
 const codings=new Map<string,number>();
 for(const item of acceptEncoding.toLowerCase().split(',')){
  const [name,...params]=item.trim().split(';');
  if(!name)continue;
  const q=params.find(p=>/^\s*q\s*=/.test(p));
  const val=q===undefined?1:Number(q.split('=')[1]?.trim());
  codings.set(name.trim(),Number.isFinite(val)&&val>=0&&val<=1?val:0);
 }
 return (codings.get('gzip')??codings.get('*')??0)>0;
}
/** Content-hashed Vite application bundles are immutable static files too.
 * Transfer-compress these without changing decoded bytes or presence traffic. */
export function staticTransferGzip(path:string,size:number,acceptEncoding:string|undefined):boolean{
 const glb=path.endsWith('.glb');
 const appAsset=path.startsWith('/assets/')&&/\.(?:js|css|wasm)$/i.test(path)&&size>=32*1024;
 if(!glb&&!appAsset)return false;
 if(glb&&!glbTransferGzip(path,size,acceptEncoding))return false;
 if(!glb&&(!acceptEncoding||size<32*1024))return false;
 const codings=new Map<string,number>();
 for(const item of acceptEncoding!.toLowerCase().split(',')){
  const [name,...params]=item.trim().split(';');if(!name)continue;
  const q=params.find(p=>/^\s*q\s*=/.test(p));const val=q===undefined?1:Number(q.split('=')[1]?.trim());
  codings.set(name.trim(),Number.isFinite(val)&&val>=0&&val<=1?val:0);
 }
 return (codings.get('gzip')??codings.get('*')??0)>0;
}
export async function sendStaticGlbOrIdentity(req:{method?:string;headers:{'accept-encoding'?:string}},res:ServerResponse,path:string,size:number,contentType:string,cacheControl:string,open:()=>Readable){
 const glb=path.endsWith('.glb'),gzip=staticTransferGzip(path,size,req.headers['accept-encoding']);
 res.writeHead(200,{'content-type':contentType,'cache-control':cacheControl,
  ...(glb||path.startsWith('/assets/')?{'vary':'Accept-Encoding'}:{}),
  ...(gzip?{'content-encoding':'gzip'}:{'content-length':size})});
 if(req.method==='HEAD'){res.end();return;}
 // Streaming and backpressure; abort closes both file descriptor and zlib.
 // Level 3 is deliberately low CPU cost and exactly lossless.
 if(gzip)await pipeline(open(),createGzip({level:3}),res);
 else await pipeline(open(),res);
}
