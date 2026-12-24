// Real selected owner S + exact original local source S, shared by river/city.
// No public mount, no duplicate old V, no permission from source support.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,realpathSync} from 'node:fs';
import {resolve,sep} from 'node:path';
import {cJoinedApertureSpecs} from './c-joined-pinned-json.mjs';
import {exactPinnedJson} from './c-p01-pinned-json.mjs';
import {isScopedApertureSource} from './c-scoped-aperture-readiness.ts';
import {SupportIndex} from '../client/engine/physics/support.ts';
import {parseCollisionSidecar,toSupportColliders} from '../client/engine/physics/collision-sidecar.ts';
import {createOriginalDeepApertureOwner} from '../client/engine/physics/original-deep-aperture-owner.ts';
const sha=b=>createHash('sha256').update(b).digest('hex');
const finite=p=>p&&[p.east,p.north,p.height].every(Number.isFinite);
const dist=(a,b)=>Math.hypot(a.east-b.east,a.north-b.north,a.height-b.height);
const radial=Array.from({length:8},(_,i)=>[.27*Math.cos(i*Math.PI/4),.27*Math.sin(i*Math.PI/4)]);
/** Build the actual candidate S privately; the old source companion lease
 * contains only exact surveyed floor/wall triangles. A live transaction must
 * retire the replaced original V/S and mount the full native open V plus
 * selected new owner V/S before using this privately prepared S. */
export function prepareScopedNativeApertureSupport(modelsRoot,source,mode='open-review'){
 assert(isScopedApertureSource(source)&&source.nativeOwnerPins&&source.currentWire.routeFits,'native same-domain aperture source unavailable');
 assert(['open-review','closed'].includes(mode),'scoped S mode');
 const p=cJoinedApertureSpecs[source.group],root=realpathSync(modelsRoot),domainId=source.domainId,ownerChunk=source.ownerChunk;
 function raw(uri){assert(/^\/models\/world-v4\/(legacy|underground)\/[a-zA-Z0-9_./-]+$/.test(uri)&&!uri.split('/').some(x=>x==='.'||x==='..'));const file=realpathSync(resolve(root,uri.slice('/models/'.length)));assert(file.startsWith(root+sep));return readFileSync(file);}
 const prefix='/models/world-v4/underground/runtime/c-aperture-'+source.group+'-review';
 const envelope=JSON.parse(exactPinnedJson(raw(prefix+'.envelope.json'),source.envelopeSha256));assert.equal(envelope.registrySha256,source.registrySha256);
 const registry=JSON.parse(exactPinnedJson(raw(envelope.registryUri),source.registrySha256,envelope.registryBytes)),owner=registry.chunks[0];
 assert.equal(registry.chunks.length,1);assert.equal(owner.chunkId,ownerChunk);assert.equal(owner.domainId,domainId);
 const old=JSON.parse(exactPinnedJson(raw('/models/world-v4/legacy/'+p.folder+'/support.json'),source.sourceSupportSha256,p.supportBytes));
 const nativeVisual=mode==='closed'?source.nativeOwnerPins.original:source.nativeOwnerPins.open,b=raw(nativeVisual.uri);assert.equal(b.length,nativeVisual.bytes);assert.equal(sha(b),nativeVisual.sha256);
 const index=new SupportIndex(),pins=new Map(envelope.resources.map(x=>[x.uri,x])),sidecars=new Map(),releases=[];
 let floors=0,blockers=0,surfaces=0,active=true;
 try{
  for(const i of owner.instances){
   const a=registry.sharedAssets[i.assetId],c=a.collision;
   const pin=pins.get(c.uri);assert(pin?.kind==='S'&&pin.sha256===c.sha256&&pin.bytes===c.byteLength,'candidate owner S pin mismatch');
   let sidecar=sidecars.get(c.uri);
   if(!sidecar){sidecar=parseCollisionSidecar(JSON.parse(exactPinnedJson(raw(c.uri),pin.sha256,pin.bytes)),i.assetId);sidecars.set(c.uri,sidecar);}
   const lease=toSupportColliders(sidecar,i.instanceId,i.transform,{domainId});
   assert(!lease.truncated,'selected owner S truncated');
   for(const x of [...lease.floors,...lease.blockers]){index.insert(x);releases.push(()=>index.remove(x.id));}
   for(const x of lease.surfaces)releases.push(index.registerSurface(x));
   floors+=lease.floors.length;blockers+=lease.blockers.length;surfaces+=lease.surfaces.length;
  }
  const companion=createOriginalDeepApertureOwner(old,'native-source:'+source.group,mode);
  releases.push(companion.lease(index));
  const sample=p=>{
   if(!active||!finite(p))return false;
   for(const [e,n] of [[0,0],...radial]){
    const h=index.query({east:p.east+e,north:p.north+n,heightH:p.height+.035,maxDrop:.075,domainId});
    if(!h||Math.abs(h.topH-p.height)>.035)return false;
   }
   return !index.bodyBlocked({...p,standH:p.height,bodyHeight:1.8,radius:.27,domainId});
  };
  function supportsStep(from,to){
   if(!active||!finite(from)||!finite(to)||dist(from,to)>.7+1e-9)return false;
   const steps=Math.max(1,Math.ceil(dist(from,to)/.075));
   for(let i=0;i<=steps;i++){
    const k=i/steps,p={east:from.east+(to.east-from.east)*k,north:from.north+(to.north-from.north)*k,height:from.height+(to.height-from.height)*k};
    if(!sample(p))return false;
   }
   return true;
  }
  function dispose(){if(!active)return;active=false;for(const fn of releases.reverse())fn();}
  return Object.freeze({scope:'private exact selected source S only; no mounted owner or travel grant',source,mode,nativeVisual,ownerChunk,counts:Object.freeze({sidecars:sidecars.size,instances:owner.instances.length,floors,blockers,surfaces}),sample,supportsStep,dispose});
 }catch(e){for(const fn of releases.reverse())fn();throw e;}
}
