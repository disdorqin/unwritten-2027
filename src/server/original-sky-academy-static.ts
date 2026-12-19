import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import type {IncomingMessage,ServerResponse} from 'node:http';
import {resolve} from 'node:path';
import pack from '../../assets-source/world-v4/sky/academy-full-v1/mount-pins-r1.json' with {type:'json'};
import neighbours from '../../assets-source/world-v4/sky/annex-neighbourhood-intake-v1/mount-pins-r1.json' with {type:'json'};
import islands from '../../assets-source/world-v4/sky/functional-islands-v1/mount-pins-r1.json' with {type:'json'};

const packed='assets-source/world-v4/sky/academy-full-v1/compiled-support-r1/';
const supportUri='/models/world-v4/sky/academy-intake-v1/support/';
type Entry={file:string;bytes:number;sha256:string;mime:string};
/** URL-level allowlist for the closed academy and its selected terrain.
 * Resource availability alone admits neither players nor traversal. */
export function createOriginalSkyAcademyStatic(projectRoot:string,includeNeighbourhood=false){
 const files=new Map<string,Entry>();
 const active=new Set<string>();
 const baseAssetIds=new Set<string>();
 const add=(id:string,v:{uri:string;bytes:number;sha:string})=>{
  active.add(id);files.set(v.uri,{file:'public'+v.uri,bytes:v.bytes,sha256:v.sha,mime:'model/gltf-binary'});
 };
 for(const v of pack.academy.visual){active.add(v.assetId);baseAssetIds.add(v.assetId);add(v.assetId,v);}
 for(const t of pack.terrain)if(t.cell!=='0-0'){active.add(t.assetId);baseAssetIds.add(t.assetId);add(t.assetId,t.v);}
 for(const p of pack.pins)if(active.has(p.id)){
  const s=p.support;
  files.set(supportUri+s.file,{file:packed+s.file,bytes:s.bytes,sha256:s.sha256,mime:'application/json'});
 }
 if(files.size!==30)throw Error('wrong closed academy asset selection');
 if(includeNeighbourhood){
  const src='assets-source/world-v4/sky/annex-neighbourhood-intake-v1/';
  const uri='/models/world-v4/sky/annex-neighbourhood-intake-v1/support/';
  for(const row of neighbours.assets){
   baseAssetIds.add(row.id);
   const v=row.visual,s=row.support;
   if(files.has(v.uri)||s.file!==row.id+'.json')throw Error('duplicate or invalid original annex pin');
   files.set(v.uri,{file:'public'+v.uri,bytes:v.bytes,sha256:v.sha256,mime:'model/gltf-binary'});
   files.set(uri+s.file,{file:src+s.file,bytes:s.bytes,sha256:s.sha256,mime:'application/json'});
  }
  const islandRoot='assets-source/world-v4/sky/functional-islands-v1/';
  for(const a of islands.assets){
   for(const v of a.visual.lods){
    const existing=files.get(v.uri);
    if(existing){
     if(existing.bytes!==v.byteLength||existing.sha256!==v.sha256)throw Error('conflicting island visual pin '+v.uri);
    }else files.set(v.uri,{file:'public'+v.uri,bytes:v.byteLength,sha256:v.sha256,mime:'model/gltf-binary'});
   }
   // Reused assets keep the already-selected neighborhood S owner. New island
   // and bridge assets use their exact package sidecars.
   if(!baseAssetIds.has(a.assetId)){
    const existing=files.get(a.collision.uri);
    if(existing&&(existing.bytes!==a.collision.byteLength||existing.sha256!==a.collision.sha256))
     throw Error('conflicting island support pin '+a.assetId);
    if(!existing)files.set(a.collision.uri,{file:a.collision.file,bytes:a.collision.byteLength,sha256:a.collision.sha256,mime:'application/json'});
   }
  }
  if([...files.keys()].length!==213)throw Error('wrong closed annex and functional-island asset selection '+files.size);
 }
 // Avoid warming or retaining the entire scene on an empty server. Multiple
 // arrivals share the verification read; requests never serve changed bytes.
 const inFlight=new Map<string,Promise<Buffer>>();
 function verified(uri:string,row:Entry){
  let pending=inFlight.get(uri);
  if(!pending){
   pending=readFile(resolve(projectRoot,row.file)).then(buffer=>{
    if(buffer.length!==row.bytes||createHash('sha256').update(buffer).digest('hex')!==row.sha256)throw Error('academy pinned asset mismatch');
    return buffer;
   }).finally(()=>{inFlight.delete(uri);});
   inFlight.set(uri,pending);
  }
  return pending;
 }
 function respond(req:IncomingMessage,res:ServerResponse,uri:string){
  const row=files.get(uri);if(!row)return false;
  if(req.method!=='GET'&&req.method!=='HEAD'){res.writeHead(405,{allow:'GET, HEAD'}).end();return true;}
  const etag='"'+row.sha256+'"',headers={'content-type':row.mime,'cache-control':'no-cache',etag};
  void verified(uri,row).then(buffer=>{
   if(res.destroyed)return;
   if(req.headers['if-none-match']===etag){res.writeHead(304,headers).end();return;}
   res.writeHead(200,{...headers,'content-length':buffer.length});
   res.end(req.method==='GET'?buffer:undefined);
  },()=>{if(!res.destroyed)res.writeHead(503,{'cache-control':'no-store'}).end();});
  return true;
 }
 return Object.assign(respond,{supportBytes:async(uri:string)=>{
  const row=files.get(uri);
  if(row?.mime!=='application/json')throw Error('no pinned academy support at this URI');
  return Uint8Array.from(await verified(uri,row)).buffer;
 }});
}
