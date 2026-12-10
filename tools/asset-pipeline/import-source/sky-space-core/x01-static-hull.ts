// Closed Node candidate only. This is the static half of clearance, never
// a departure, current scene lease, collision against other guests, or grant.
import {createHash} from 'node:crypto';
import {createSystem,SITES,type SystemModel} from './system.ts';
import {createStowedTransit} from './hull-transit.ts';
import {createBerthTransit} from './berth-transit.ts';
import {PHYSICAL_PLANETS} from './physical-expedition.ts';
import {THRESHOLD_GRAPH,THRESHOLD_ASSET} from './expedition-threshold-interlocks.ts';
import type {HullMotion} from './hull-terminal.ts';
const base='assets-source/world-v4/review-d6-pre/';
export function loadX01StaticHull(read:(file:string)=>Uint8Array){
 const pinned=(path:string,pin:string)=>{
  const raw=Buffer.from(read(path)),hash=(buf:Buffer)=>createHash('sha256').update(buf).digest('hex');
  if(hash(raw)===pin)return raw;
  if(/\.(?:json|gltf|b64)$/.test(path)){
   const text=raw.toString('utf8').replaceAll('\r\n','\n'),lf=Buffer.from(text),crlf=Buffer.from(text.replaceAll('\n','\r\n'));
   if(hash(lf)===pin)return lf;if(hash(crlf)===pin)return crlf;
  }
  throw Error('X01 static hull source mismatch: '+path);
 };
 const receipt=(name:string,pin:string)=>JSON.parse(pinned(base+name+'.json',pin).toString('utf8'));
 const bound=receipt('d19-threshold-v2-hull-envelope-receipt','e1ebee2cb8a5c4aa43e46dcb790bed424bed0ca6ee3bd90b8ab1eb8910f30961');
 const c=receipt('d19-stowed-hull-corridors-receipt',bound.originalEnvelopeReceiptSha256).rows.find((r:{site:string;role:string})=>r.site==='candidate-x01'&&r.role==='expedition');
 const env=receipt('d19-station-transit-envelope-receipt','a16ff2aafe19d059518618122d84521b9e5cba7be9331259dcc9c2545f84f74e');
 const m=receipt('d18-c17-composed-route-receipt','9933ef189b33ac2b6e5f6641df6d4f1823036701b545550cec3787c45ca99d95');
 const variant=JSON.parse(pinned('assets-source/world-v4/space/d19-threshold-v2/variant.json',bound.variantSha256).toString('utf8'));
 if(variant.assetId!==THRESHOLD_ASSET.assetId||variant.sha256!==THRESHOLD_ASSET.visualSha256||variant.sidecarSha256!==THRESHOLD_ASSET.supportSha256||
  !bound.exteriorEnvelopeUnchanged||!bound.candidateOnly||bound.mountAllowed!==false||!(bound.aabbMarginM>0&&bound.radialMarginM>0)||
  c?.boundingRadiusM!==bound.originalRadiusM||c.meshHash!==bound.meshHash||c.sourceDigest!==bound.sourceDigest||env.movingHullRadiusM!==c.boundingRadiusM)throw Error('X01 static hull identity');
 const approach=receipt('d19-approach-candidate-x01','80700863626323de89320848195b6a7e031710744e2319b134f4c1da53e1fa18');
 const legacy=receipt('d19-original-station-envelope-receipt','49255c186b67d2d33db1c34b23cbf7a68fc61ed489cdc3fa374b2aaa62974593');
 const ship=receipt('d10-stable-station-expedition','3e1373b87be9cb5988d4396495d9cfb3567c13ebf360dddd103f21f90f50a8f6');
 const controller=receipt('d19-x01-threshold-v2-controller-receipt','4ef655451365468553e8f4db6921411e4c20a13d82de50904d036bf2295a6bbc');
 const kit=JSON.parse(pinned('assets-source/world-v4/space/d19-landing-kit/variant.json','c8708744601557780670a46c2ff4e8b79e25e391d4b6f0d04bfdcf0e54a30e69').toString('utf8'));
 if(approach.sourceDigest!==c.sourceDigest||approach.meshHash!==c.meshHash||env.actualStationOuterRadiusM!==legacy.combinedOuterRadiusM)throw Error('X01 environment identity');
 const files=new Map<string,string>();
 function include(path:string,pin:string){if(files.has(path)&&files.get(path)!==pin)throw Error('conflicting X01 source pins: '+path);files.set(path,pin);}
 for(const group of [env.sourceHashes,legacy.legacyAssetHashes,approach.resourceHashes])for(const [uri,pin] of Object.entries(group as Record<string,string>))include('public'+uri,pin);
 for(const group of [ship.near.resourceHashes,controller.sourceHashes])for(const [path,pin] of Object.entries(group as Record<string,string>))include(path,pin);
 for(const part of kit.assetDefinitions)if(part.assetId.endsWith('.expedition')||part.assetId.endsWith('.ramp'))include('public'+part.uri,part.sha256);
 include('public'+variant.uri,variant.sha256);include(variant.sidecar,variant.sidecarSha256);
 for(const [path,pin] of files)pinned(path,pin);
 const sites=SITES.filter(s=>s.kind==='candidate').map(s=>({...s,bodyFixedAnchorRadius:m.rows.find((r:{site:string})=>r.site===s.id).bodyFixedAnchorRadius}));
 let transit:ReturnType<typeof createStowedTransit>,station:ReturnType<typeof createBerthTransit>,flightChecks=0;
 const staticClear=(motion:HullMotion)=>station.freeClear(motion)&&transit.clear(motion);
 const model:SystemModel={revision:THRESHOLD_GRAPH,starMu:2e12,starRadius:100000,dockOrbit:2800000,planets:PHYSICAL_PLANETS,sites,physical:{planeY:1600000,cruiseSpeed:6000,approachSpeed:1800,landingPolicy:'hull-required',segmentClear:(...x)=>transit.pointClear(...x),hullSegmentClear:x=>{flightChecks++;return staticClear(x);}}};
 const graph=createSystem(model);transit=createStowedTransit(graph,c);station=createBerthTransit(graph,env);
 return Object.freeze({graph,transit,station,staticClear,flightChecks:()=>flightChecks,checkedSources:files.size,candidateOnly:true,mountAllowed:false as const});
}
