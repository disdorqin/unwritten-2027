import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import type {IncomingMessage,ServerResponse} from 'node:http';
import {resolve} from 'node:path';
import {originalSkyEastLinkPieces} from '../shared/original-sky-east-link-pins.js';
import {originalSkyAnnexLinkPieces} from '../shared/original-sky-annex-link-pins.js';

/** Serve only the two authored V/S pairs. The formal host still decides when
 * to enable this router and separately owns traversal and world membership. */
export async function createOriginalSkyEastStatic(projectRoot:string,includeAnnex=false){
 const files=new Map<string,{bytes:Buffer;etag:string;mime:string}>();
 for(const row of includeAnnex?[...originalSkyEastLinkPieces,...originalSkyAnnexLinkPieces]:originalSkyEastLinkPieces){
  for(const [p,path,mime] of [
   [row.visual,'public'+row.visual.uri,'model/gltf-binary'],
   [row.support,row.support.source,'application/json'],
  ] as const){
   const bytes=await readFile(resolve(projectRoot,path));
   if(bytes.length!==p.bytes||createHash('sha256').update(bytes).digest('hex')!==p.sha256)throw Error('unrecognized sky east asset '+p.uri);
   files.set(p.uri,{bytes,etag:'"'+p.sha256+'"',mime});
  }
 }
 function serve(req:IncomingMessage,res:ServerResponse,pathname:string){
  const file=files.get(pathname);if(!file)return false;
  if(req.method!=='GET'&&req.method!=='HEAD'){res.writeHead(405,{allow:'GET, HEAD'}).end();return true;}
  const headers={'content-type':file.mime,'cache-control':'no-cache',etag:file.etag};
  if(req.headers['if-none-match']===file.etag){res.writeHead(304,headers).end();return true;}
  res.writeHead(200,{...headers,'content-length':file.bytes.length});
  res.end(req.method==='HEAD'?undefined:file.bytes);return true;
 }
 return Object.assign(serve,{supportBytes:async(uri:string)=>{
  const file=files.get(uri);
  if(!file||file.mime!=='application/json')throw Error('unrecognized sky east sidecar');
  return Uint8Array.from(file.bytes).buffer;
 }});
}
