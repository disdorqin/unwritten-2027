import {Color,type Entity} from 'playcanvas';
/** Only exact, reviewed legacy static point-light owners. Dynamic lamp owners
 * (pump, shaft, registration, cloud terrace) retain their own state gates.
 * PlayCanvas 2.24 imports these components disabled and clamps intensity to 2.
 * Preserve authored linear color and match Three's inverse-square far-field:
 * PC uses 16/(distance²+1), whereas the original uses 1/max(distance²,.01).
 * Keep PC's bounded near-field, no new lights, shadows or global exposure. */
const owners=new Map([
 ['/models/world-v4/legacy/original-warrior-city-r1/forge.glb',{sha:'ce033a092a36bbfb19609ba2cef89a79c9c1dfe3c73658ee5c408c3e2c93a951',count:1}],
 ['/models/world-v4/legacy/original-town-office-r1/office.glb',{sha:'7ce64ff026564ec672595bf1b4f9e87114d1489ea7ecab99b8046e7f3ec7c37d',count:4}],
 ['/models/world-v4/legacy/original-river-ferry-r1/ferry.glb',{sha:'7ec09533995aac52aba08f768e6cbaccc693cb05a9811e8e1fea8b4763e476b1',count:1}],
]);
// In non-photometric PlayCanvas, intensity below one is exponentiated by 2.2.
// Restore source far-field radiance while keeping the bounded PC near-field.
export function originalPointIntensity(sourceIntensity:number){
 const linear=sourceIntensity/16;
 return linear<1?Math.pow(linear,1/2.2):linear;
}
export function originalAuthoredPointLightPort(key:{uri:string;contentHash?:string;verifiedPins?:readonly {uri:string;sha256:string}[]}){
 const uri=key.uri.split('?')[0]!,owner=owners.get(uri);
 if(!owner||key.contentHash!==owner.sha||!key.verifiedPins?.some(p=>p.uri===uri&&p.sha256===owner.sha))return;
 let parsed=0;
 const postprocess=(gltf:{type:string;intensity?:number;color?:number[];range?:number},entity:Entity)=>{
  const l=entity.light,c=gltf.color;
  if(!l||gltf.type!=='point'||l.type!=='omni'||!Number.isFinite(gltf.intensity)||gltf.intensity!<=0||gltf.intensity!>100||!c||c.length!==3||c.some(v=>!Number.isFinite(v)||v<0||v>1)||!Number.isFinite(gltf.range)||gltf.range!<=0||gltf.range!>16)throw Error('Original static light pin metadata changed');
  l.color=new Color(c[0],c[1],c[2]).gamma();
  l.intensity=originalPointIntensity(gltf.intensity!);
  parsed++;
 };
 return {hook:{postprocess},apply(entity:Entity){
  const lights=entity.findComponents('light');
  if(parsed!==owner.count||lights.length!==owner.count)throw Error('Original static light count mismatch');
  for(const l of lights)l.enabled=true;
 }};
}
