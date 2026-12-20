import type {IncomingMessage,ServerResponse} from 'node:http';

/** Serve a single resumable range over already byte-verified immutable data.
 * Unknown or multi-range syntax falls back to the normal full representation. */
export function sendPinnedAssetRange(req:IncomingMessage,res:ServerResponse,bytes:Buffer,sha:string,headers:Record<string,string>){
 const size=bytes.length,etag='"'+sha+'"';
 const base={...headers,'accept-ranges':'bytes',etag};
 const range=req.headers.range,validator=req.headers['if-range'];
 const m=req.method==='GET'&&typeof range==='string'&&(!validator||validator===etag)?/^bytes=(\d*)-(\d*)$/.exec(range):null;
 if(m&&(m[1]||m[2])){
  const a=m[1]?Number(m[1]):undefined,b=m[2]?Number(m[2]):undefined;
  const start=a??Math.max(0,size-b!),end=a===undefined?size-1:Math.min(b??size-1,size-1);
  if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start>=size||start>end){
   res.writeHead(416,{...base,'content-range':'bytes */'+size,'content-length':'0'}).end();return;
  }
  res.writeHead(206,{...base,'content-range':`bytes ${start}-${end}/${size}`,'content-length':end-start+1}).end(bytes.subarray(start,end+1));return;
 }
 res.writeHead(200,{...base,'content-length':size}).end(req.method==='HEAD'?undefined:bytes);
}
