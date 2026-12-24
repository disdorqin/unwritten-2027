/** Shared exact candidate resource verification. No host, mount or transfer authority. */
import {d07JointPins,d07JointSpecPin,parseD07JointBoxes,type D07Part,type D07Parts} from './d07-joint-geometry.js';
import {d07ApproachPins,parseD07ApproachSupport,type D07ApproachSupport} from './d07-approach-support.js';
type Pin=Readonly<{uri:string;bytes:number;sha256:string}>;
type DiskPin=Readonly<{path:string;bytes:number;sha256:string}>;
type Lod=Readonly<{level:number;uri:string;byteLength:number;sha256:string}>;
type ServicePart=Readonly<{assetId:string;visual:readonly Lod[];textures:readonly Pin[]}>;
const brand:unique symbol=Symbol('verified-D07-candidate');
export type D07VerifiedCandidate=Readonly<{[brand]:true;parts:D07Parts;support:D07ApproachSupport;service:readonly ServicePart[]}>;
export const d07NativeLowerPin={uri:'/models/world-v4/weiyang/original-ring-d07-candidate-r1/lower.glb',bytes:254156,sha256:'68646733445f984ea2f1b6221cdec5fc4aee84ca55415f87356da458106244e2'} as const;
export const d07NativeLowerManifestPin={path:'assets-source/world-v4/space/d07-joint-leaves/native-lower-ring-candidate.json',bytes:1083,sha256:'a090587d641a6eeb8865eb6d10c315b43b4d16e7d6ac67f83ed73a32de2a0d38'} as const;
export const d07OriginalLowerSha='2e24951f097bec7f1bcefad3752bf1e5b0a1ee024325006be21292d47d80ea59';
const json=(b:ArrayBuffer)=>JSON.parse(new TextDecoder().decode(b));
/** Read can use an isolated local source host, never an unpinned fallback. */
export async function readVerifiedD07Candidate(read:(name:string)=>Promise<ArrayBuffer>):Promise<D07VerifiedCandidate>{
 const pin=async(p:DiskPin|Pin)=>{
  const b=await read('path' in p?p.path:p.uri);
  if(b.byteLength!==p.bytes||Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),x=>x.toString(16).padStart(2,'0')).join('')!==p.sha256)throw Error('D07 exact resource mismatch');
  return b;
 };
 const [spec,lower,selection,frames,lowerS,vestS]=await Promise.all([
  pin(d07JointSpecPin),pin(d07NativeLowerManifestPin),pin(d07ApproachPins.selection),pin(d07ApproachPins.frames),pin(d07ApproachPins.lower),pin(d07ApproachPins.vestibule)]).then(a=>a.map(json));
 if(spec.candidateOnly!==true||spec.mountAllowed!==false||lower.candidateOnly!==true||lower.mountAllowed!==false||
    lower.source?.sha256!==d07OriginalLowerSha||lower.derived?.sha256!==d07NativeLowerPin.sha256||lower.derived?.uri!==d07NativeLowerPin.uri)throw Error('D07 original candidate policy mismatch');
 const rows=await Promise.all((Object.keys(d07JointPins) as D07Part[]).map(async k=>{
  const p=d07JointPins[k];await pin(p);
  return [k,parseD07JointBoxes(json(await pin({path:p.sidecar,bytes:p.sidecarBytes,sha256:p.sidecarSha256})),k)] as const;
 }));
 await pin(d07NativeLowerPin);
 const service=selection.assets as ServicePart[];
 if(!Array.isArray(service)||service.map(x=>x.assetId).sort().join(',')!=='uw.space.weiyang-expedition-r3.r4-lower-approach,uw.space.weiyang-expedition-r3.r4-west-vestibule')throw Error('D07 service V mismatch');
 await Promise.all(service.flatMap(a=>[...a.visual.map(v=>pin({uri:v.uri,bytes:v.byteLength,sha256:v.sha256})),...a.textures.map(pin)]));
 return {[brand]:true,parts:Object.fromEntries(rows) as D07Parts,support:parseD07ApproachSupport(lowerS,vestS,frames,selection),service};
}

export function isVerifiedD07Candidate(value:unknown):value is D07VerifiedCandidate{return !!value&&typeof value==='object'&&(value as D07VerifiedCandidate)[brand]===true;}
