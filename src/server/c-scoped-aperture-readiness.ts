/** Exact single-owner C review source readiness. It never registers a domain,
 * changes an old owner, mounts geometry, or grants a travel permission. */
import {createHash} from 'node:crypto';
import {readFileSync,realpathSync} from 'node:fs';
import {resolve,sep} from 'node:path';
import {cJoinedApertureSpecs} from './c-joined-pinned-json.mjs';
import {exactPinnedJson} from './c-p01-pinned-json.mjs';
import {defaultPresenceWorldDomains,validatePresenceWorldDomains,worldFootToPresenceLocal,presenceLocalFootToWorld,type PresenceWorldDomain} from '../presence/world-domain-registry.js';
export type CScopedApertureGroup=keyof typeof cJoinedApertureSpecs;
type V3=readonly [number,number,number];
export type CScopedFoot=Readonly<{east:number;north:number;height:number}>;
type Pin=Readonly<{uri:string;sha256:string;bytes:number}>;
const freezePoint=(v:V3):CScopedFoot=>Object.freeze({east:v[0],north:v[1],height:v[2]});
const triplet=(v:unknown):v is V3=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite);
const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
const goodPin=(p:Pin)=>!!p&&typeof p.uri==='string'&&/^\/models\/world-v4\/(underground|legacy)\/[a-zA-Z0-9_./-]+$/.test(p.uri)&&!p.uri.split('/').some(x=>x==='.'||x==='..')&&/^[a-f0-9]{64}$/.test(p.sha256)&&Number.isSafeInteger(p.bytes)&&p.bytes>0;
const hash=(b:Buffer)=>createHash('sha256').update(b).digest('hex');
const domains=validatePresenceWorldDomains(defaultPresenceWorldDomains);
const brand:unique symbol=Symbol('exact C scoped aperture source');
export type ScopedApertureSource=Readonly<{
 [brand]:true;group:CScopedApertureGroup;domainId:string;ownerChunk:string;candidateOnly:true;entryAllowed:false;authority:'none';
 envelopeSha256:string;registrySha256:string;sourceSupportSha256:string;oldVisualSha256:string;newVisualSha256:string;oldOwnerHash:string;newOwnerHash:string;sourceRevisionSha256:string;
 oldSafeFoot:CScopedFoot;boundary:CScopedFoot;worldRoute:readonly CScopedFoot[];
 resourceCount:number;resourceBytes:number;selectorCount:number;packagePins:readonly Pin[];
 nativeOwnerPins?:Readonly<{manifestSha256:string;original:Pin;open:Pin;removedInstanceRecords:number}>;
 currentWire:{routeFits:boolean;ownerFits:boolean;unencodableRoute:readonly CScopedFoot[]};independentChart:Readonly<{registered:false;authority:'none';domain:PresenceWorldDomain;portalWorldFoot:CScopedFoot;maxWireRoundTripErrorM:number}>;
}>;
export function isScopedApertureSource(s:ScopedApertureSource|undefined):s is ScopedApertureSource{return !!s&&s[brand]===true;}
const check=(ok:unknown,why:string)=>{if(!ok)throw Error('C scoped aperture '+why);};
function boxCorners(b:{min:V3;max:V3}){return [b.min[0],b.max[0]].flatMap(x=>[b.min[1],b.max[1]].flatMap(n=>[b.min[2],b.max[2]].map(h=>freezePoint([x,n,h]))));}
function chartFor(group:CScopedApertureGroup,points:readonly CScopedFoot[],portal:CScopedFoot){
 const min=(k:keyof CScopedFoot)=>Math.floor(Math.min(...points.map(p=>p[k])))-1;
 const max=(k:keyof CScopedFoot)=>Math.ceil(Math.max(...points.map(p=>p[k])))+1;
 const origin={east:min('east'),north:min('north'),height:min('height')},id='underground/aperture/'+group;
 const suggested={id,origin,width:max('east')-origin.east,depth:max('north')-origin.north,height:max('height')-origin.height};
 const configured=validatePresenceWorldDomains([suggested]).get(id)!;
 let maxWireRoundTripErrorM=0;
 for(const p of [...points,portal]){
  const local=worldFootToPresenceLocal(configured,p);if(!local)throw Error('proposed chart source coverage mismatch');
  const round=(v:number)=>Math.round(v*100)/100;
  const back=presenceLocalFootToWorld(configured,{east:round(local.east),north:round(local.north),height:round(local.height)});
  if(!back)throw Error('proposed chart cm wire coverage mismatch');
  maxWireRoundTripErrorM=Math.max(maxWireRoundTripErrorM,Math.hypot(back.east-p.east,back.north-p.north,back.height-p.height));
 }
 check(maxWireRoundTripErrorM<=.009,'proposed chart quantization residual');
 return Object.freeze({registered:false as const,authority:'none' as const,domain:configured,portalWorldFoot:portal,maxWireRoundTripErrorM});
}
/** Read only the fixed group owner, old-source companion and selected V/S
 * pins rather than loading or indexing the full 94-chunk candidate. */
export function readScopedApertureSource(modelsRoot:string,group:CScopedApertureGroup):ScopedApertureSource{
 const p=cJoinedApertureSpecs[group];check(p,'unsupported group');const root=realpathSync(modelsRoot);
 const raw=(uri:string)=>{check(/^\/models\/world-v4\/(underground|legacy)\/[a-zA-Z0-9_./-]+$/.test(uri)&&!uri.split('/').some(x=>x==='.'||x==='..'),'unsafe resource path');const file=realpathSync(resolve(root,uri.slice('/models/'.length)));check(file.startsWith(root+sep),'resource escape');return readFileSync(file);};
 const readJson=(uri:string,digest:string,bytes?:number)=>JSON.parse(exactPinnedJson(raw(uri),digest,bytes).toString('utf8'));
 const prefix='/models/world-v4/underground/runtime/c-aperture-'+group+'-review';
 const e=readJson(prefix+'.envelope.json',p.envelopeSha256);
 check(e.selectionId==='c-aperture-'+group+'-review'&&e.group===group&&e.domainId===p.domainId&&e.baseSelectionId==='c-full-closed-r2'&&e.candidateOnly===true&&e.entryAllowed===false&&e.authority==='none'&&e.defaultClosed===true&&e.requiresAtomicOldVAndSReplacement===true&&e.oldSourceUnchanged===true&&e.registryUri===prefix+'.registry.json','envelope identity');
 const registry=readJson(e.registryUri,e.registrySha256,e.registryBytes);
 check(registry.chunks.length===1&&registry.chunks[0].chunkId===e.ownerChunk&&registry.chunks[0].domainId===e.domainId,'non-scoped candidate owner');
 const owner=registry.chunks[0];check(e.counts.chunks===1&&owner.instances.length===e.counts.instances&&owner.assetIds.length===e.counts.assets&&Object.keys(registry.sharedAssets).length===e.counts.assets&&new Set(owner.assetIds).size===owner.assetIds.length&&owner.assetIds.every((id:string)=>!!registry.sharedAssets[id])&&owner.instances.every((i:{assetId:string})=>owner.assetIds.includes(i.assetId)),'owner instance/asset scope');check(triplet(owner.bounds.min)&&triplet(owner.bounds.max)&&owner.bounds.min.every((n:number,i:number)=>n<owner.bounds.max[i]),'owner bounds');
 const old=readJson('/models/world-v4/legacy/'+p.folder+'/support.json',p.supportSha256,p.supportBytes);
 check(old.apertureEnvelopeSha256===p.envelopeSha256&&old.ownerChunk===e.ownerChunk&&old.domainId===e.domainId&&old.authority==='none'&&old.mountAllowed===false&&old.entryAllowed===false,'old source identity');
 check(e.links.length===2&&e.links.every((x:{enabled:boolean;authority:string})=>x.enabled===false&&x.authority==='unbound')&&e.links[1].requiresExactSourceSelectors===true&&same(e.links[1].oldSafeFoot,old.oldSafeFoot)&&same(e.links[1].point,old.boundary),'review frontier not closed');
 check(Array.isArray(e.worldRoute)&&e.worldRoute.length>=4&&e.worldRoute.every(triplet)&&same(e.worldRoute[0],old.oldSafeFoot)&&same(e.worldRoute.at(-1),old.oldSafeFoot),'exact roundtrip route');
 check(Array.isArray(old.selectors)&&old.selectors.length>0&&old.selectors.length===e.sourceSelectors.length&&Array.isArray(e.sourceReplacement)&&e.sourceReplacement.length>0,'selector/replacement identity');
 const resources=e.resources as (Pin&{kind:'V'|'S'})[];
 check(resources.length===e.counts.resources&&new Set(resources.map(x=>x.uri)).size===resources.length&&resources.every(x=>goodPin(x)&&['V','S'].includes(x.kind)),'selected pins');
 const selected=[...resources,old.oldV,old.newV] as Pin[];check(new Set(selected.map(x=>x.uri)).size===selected.length,'overlapping selected and companion pins');
 let resourceBytes=0;
 for(const x of selected){
  check(goodPin(x),'invalid selected V/S pin '+x.uri);
  const b=x.uri.endsWith('.json')?exactPinnedJson(raw(x.uri),x.sha256,x.bytes):raw(x.uri);
  check(b.length===x.bytes&&hash(b)===x.sha256,'selected V/S byte identity '+x.uri);resourceBytes+=b.length;
 }
 // River/city full native owners have exact selector-removal variants. The
 // earlier local companion V remains a review reference, never a second
 // overlapping ordinary visual in the replacement transaction.
 let nativeOwnerPins:ScopedApertureSource['nativeOwnerPins'];
 if(group==='river'||group==='city'){
  const manifestBytes=readFileSync(new URL('../shared/original-c-native-aperture-variants.json',import.meta.url)),manifestSha256='019241d8b839166060e5c0c2e3b7922a73307ffd4e238edb2a2a83dd95159b98';
  check(manifestBytes.length===9940&&hash(manifestBytes)===manifestSha256,'native replacement V manifest mismatch');
  const manifest=JSON.parse(manifestBytes.toString('utf8')),row=manifest.rows.find((x:{group:string})=>x.group===group);
  check(manifest.candidateOnly===true&&manifest.mountAllowed===false&&manifest.entryAllowed===false&&manifest.authority==='none'&&row.apertureEnvelopeSha256===p.envelopeSha256&&row.oldSourceSupportSha256===p.supportSha256&&row.removedInstanceRecords===old.selectors.filter((x:{sourceId:string|null})=>x.sourceId!==null).length,'native V exact source mismatch');
  for(const q of [row.original,row.open] as Pin[]){check(goodPin(q),'native replacement V path');const b=raw(q.uri);check(b.length===q.bytes&&hash(b)===q.sha256,'native replacement V bytes');}
  nativeOwnerPins=Object.freeze({manifestSha256,original:Object.freeze(row.original),open:Object.freeze(row.open),removedInstanceRecords:row.removedInstanceRecords});
 }
 const oldSafeFoot=freezePoint(old.oldSafeFoot),boundary=freezePoint(old.boundary),route=Object.freeze((e.worldRoute as V3[]).map(freezePoint));
 const current=domains.get(e.domainId)!;check(current&&worldFootToPresenceLocal(current,oldSafeFoot),'missing original-domain portal foot');
 const unencodableRoute=Object.freeze(route.filter(v=>!worldFootToPresenceLocal(current,v)));
 const corners=boxCorners(owner.bounds),vertices=['floor','closedWall','openWall'].flatMap(k=>{
  check(Array.isArray(old[k]?.vertices)&&old[k].vertices.every(triplet),'old source triangle vertices');
  return (old[k].vertices as V3[]).map(freezePoint);
 });
 const ownerFits=[...corners,...vertices].every(q=>!!worldFootToPresenceLocal(current,q));
 return Object.freeze({[brand]:true as const,group,domainId:e.domainId,ownerChunk:e.ownerChunk,candidateOnly:true as const,entryAllowed:false as const,authority:'none' as const,envelopeSha256:p.envelopeSha256,registrySha256:e.registrySha256,sourceSupportSha256:p.supportSha256,oldVisualSha256:old.oldV.sha256,newVisualSha256:old.newV.sha256,oldOwnerHash:e.frozenOwnerOldHash,newOwnerHash:e.frozenOwnerNewHash,sourceRevisionSha256:e.sourceRevisionSha256,oldSafeFoot,boundary,worldRoute:route,resourceCount:resources.length+2,resourceBytes,selectorCount:old.selectors.length,packagePins:Object.freeze([...resources,{uri:prefix+'.envelope.json',bytes:exactPinnedJson(raw(prefix+'.envelope.json'),p.envelopeSha256).length,sha256:p.envelopeSha256},{uri:e.registryUri,bytes:e.registryBytes,sha256:e.registrySha256},{uri:'/models/world-v4/legacy/'+p.folder+'/support.json',bytes:p.supportBytes,sha256:p.supportSha256},...(nativeOwnerPins?[nativeOwnerPins.open]:[])].map(q=>Object.freeze(q))),...(nativeOwnerPins?{nativeOwnerPins}:{}),currentWire:Object.freeze({routeFits:unencodableRoute.length===0,ownerFits,unencodableRoute}),independentChart:chartFor(group,[...corners,...vertices,...route,boundary],oldSafeFoot)});
}
