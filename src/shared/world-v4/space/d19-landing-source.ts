import {d09HatchBlocks,d09HatchPose,isD09Verified,type D09Verified} from './d09-hatch-geometry.js';
/** Original D19 revised dock, gear and ramp preparation. Source bytes remain
 * candidate-only; caller must acquire actual selected V/S runtime ownership.
 * No new walkable support is granted by the stowed/compressed landing kit. */
import {createRampMotion,expeditionFoldPose,type RampMotion} from './d19-ramp-motion.js';
import {createGearMotion,gearPose,type GearMotion} from './d19-gear-motion.js';
import {createTriangleObstacleProvider,createTriangleSurfaceProvider,type SupportSurfaceProvider} from '../../../client/engine/physics/support.js';
import {parseCollisionSidecar} from '../../../client/engine/physics/collision-sidecar.js';
type V=readonly [number,number,number];
type Tri=readonly [number,number,number];
type Box=Readonly<{min:V;max:V}>;
type Transform=Readonly<{position:V;rotation:readonly [number,number,number,number];scale:V}>;
const AR='assets-source/world-v4/space/', VR='/models/world-v4/space/';
const deck='d19-expedition-berth/',kit='d19-landing-kit/';
export const D19_LANDING_SOURCE_PINS=[
 [AR+deck+'variant.json',949,'72206fa8ca7bd03a0745fb47d8c0b88ecca8b8881cd23a79a2de166a61f53e92'],
 [VR+deck+'dock-deck.glb',6912,'4f173da512eebc73260664bc7f4c66aa493db3062bd627a930a2a07c1d2094ef'],
 [AR+deck+'dock-deck.support.json',4256,'5692e5a4423d9bffc92daae0a84adda9bce6e47e24ccfb38ae5e1b9a9c6293d9'],
 [AR+kit+'variant.json',31684,'c8708744601557780670a46c2ff4e8b79e25e391d4b6f0d04bfdcf0e54a30e69'],
 [VR+kit+'expedition.glb',5320,'9324a3a4e696365ec7fb8ed757520a518a2d3b6c781ddb6aaf54effaed4a907b'],
 [AR+kit+'expedition.support.json',2814,'6bab1766b63d384463cb58c23890ae190a01c398a47cc4670de6da18b4c3a386'],
 [VR+kit+'ramp.glb',6152,'86c53239dfd3be1f9029c77d97d8130be318dcc1b153179d623079cbea745938'],
 [AR+kit+'ramp.support.json',9090,'504b02070e8c0c304c7d2a8a7b13a474c1b76d302faa0ec35e443df2af7af442'],
 ['assets-source/world-v4/review-d6-pre/d19-gear-motion-survey.json',58323,'ac204e072e04132869465ecd7c6d5026d1c13d508789e067a660938faf1f3ea3'],
 ['assets-source/world-v4/review-d6-pre/d19-ramp-motion-survey.json',29074,'d9ccfc5d6a4c57b5a62b5bee729f56770c4ba703efbdbe53c1f0b8f58fc39eb3']
] as const;
const sha=async(b:ArrayBuffer)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),x=>x.toString(16).padStart(2,'0')).join('');
const json=(b:ArrayBuffer)=>JSON.parse(new TextDecoder().decode(b));
export const D19_STOWED_GEAR_SHA256="e986776b2c0a1ba4e2f318ea272b3bc5bf6a2e0c1ec7ddad141a10e7dd33ccbb";
const brand:unique symbol=Symbol('D19 original landing source');
const datum:V=[274,444,-6];
const identity=(height=0):Transform=>({position:[274,444,-6+height],rotation:[0,0,0,1],scale:[1,1,1]});
function decodeGlb(b:ArrayBuffer){
 const d=new DataView(b),jlen=d.getUint32(12,true),offset=20+jlen;
 if(d.getUint32(0,true)!==0x46546c67||d.getUint32(4,true)!==2||d.getUint32(8,true)!==b.byteLength||d.getUint32(16,true)!==0x4e4f534a||d.getUint32(offset+4,true)!==0x004e4942||offset+8+d.getUint32(offset,true)!==b.byteLength)throw Error('D19 original GLB format');
 const j=json(b.slice(20,offset)),bin=b.slice(offset+8);
 if(j.meshes.length!==1||j.meshes[0].primitives.length!==1||j.nodes.length!==2||j.nodes[0].children?.length!==1||j.nodes[0].children[0]!==1||j.nodes[1].mesh!==0||j.nodes.some((x:{matrix?:unknown;translation?:unknown;rotation?:unknown;scale?:unknown})=>x.matrix||x.translation||x.rotation||x.scale))throw Error('D19 original GLB topology');
 const p=j.meshes[0].primitives[0],a=j.accessors[p.attributes.POSITION],i=j.accessors[p.indices],av=j.bufferViews[a.bufferView],iv=j.bufferViews[i.bufferView],data=new DataView(bin);
 if(a.componentType!==5126||a.type!=='VEC3'||i.type!=='SCALAR'||i.componentType!==5125||av.buffer!==0||iv.buffer!==0||av.byteStride||iv.byteStride)throw Error('D19 original GLB accessor');
 const base=(av.byteOffset??0)+(a.byteOffset??0),ibase=(iv.byteOffset??0)+(i.byteOffset??0);
 const vertices:V[]=Array.from({length:a.count},(_,k)=>[data.getFloat32(base+k*12,true),-data.getFloat32(base+k*12+8,true),data.getFloat32(base+k*12+4,true)]);
 const indices:number[]=Array.from({length:i.count},(_,k)=>data.getUint32(ibase+k*4,true));
 if(vertices.some(v=>!v.every(Number.isFinite))||indices.some(i=>i>=vertices.length))throw Error('D19 source vertices');
 return {j,bin,base,vertices,indices,a};
}
const close=(a:number,b:number)=>Math.abs(a-b)<2e-6;
const boxBounds=(vs:readonly V[]):Box=>({min:[0,1,2].map(i=>Math.min(...vs.map(v=>v[i]!))) as unknown as V,max:[0,1,2].map(i=>Math.max(...vs.map(v=>v[i]!))) as unknown as V});
const equalBox=(a:Box,b:Box)=>a.min.every((v,i)=>close(v,b.min[i]!))&&a.max.every((v,i)=>close(v,b.max[i]!));
function point(v:V,t:Transform):V{
 const [x,y,z]=v.map((x,i)=>x*t.scale[i]!) as unknown as V,[a,b,c,w]=t.rotation;
 if(Math.abs(Math.hypot(a,b,c,w)-1)>1e-7||!t.position.every(Number.isFinite)||!t.scale.every(x=>Number.isFinite(x)&&x>0))throw Error('D19 invalid transform');
 const u=2*(b*z-c*y),q=2*(c*x-a*z),r=2*(a*y-b*x);
 return [x+w*u+b*r-c*q+t.position[0],y+w*q+c*u-a*r+t.position[1],z+w*r+a*q-b*u+t.position[2]];
}
export async function readD19LandingSource(read:(path:string)=>Promise<ArrayBuffer>){
 const rows=await Promise.all(D19_LANDING_SOURCE_PINS.map(async([p,n,h])=>{const b=await read(p);if(b.byteLength!==n||await sha(b)!==h)throw Error('D19 landing pin mismatch '+p);return b;}));
 const [dv,deckV,deckS,kv,gearV,gearS,rampV,rampS,survey,rampSurvey]=rows;
 const d=json(dv!),k=json(kv!),g=k.assetDefinitions.find((x:{assetId:string})=>x.assetId==='uw.space.d19-landing-kit.expedition'),r=k.assetDefinitions.find((x:{assetId:string})=>x.assetId==='uw.space.d19-landing-kit.ramp');
 if(d.candidateOnly!==true||d.mountAllowed!==false||d.replaceOnly!=='port-dock-expedition'||d.defaultOriginalUnchanged!==true||k.candidateOnly!==true||k.mountAllowed!==false||!g||!r||g.sha256!==D19_LANDING_SOURCE_PINS[4][2]||r.sha256!==D19_LANDING_SOURCE_PINS[6][2])throw Error('D19 reviewed landing policy drift');
 const ds=parseCollisionSidecar(json(deckS!),d.assetId),gs=parseCollisionSidecar(json(gearS!),g.assetId),rs=parseCollisionSidecar(json(rampS!),r.assetId);
 if([ds,gs,rs].some(s=>s.frame.space!=='instance-local'||s.frame.axes!=='ENH')||ds.floors.length!==4||ds.colliders.length!==16||gs.floors.length!==0||gs.colliders.length!==16||rs.floors.length!==0||rs.colliders.length!==54||rs.surfaces?.length!==1)throw Error('D19 original S mismatch');
 const rampCatalog=createRampMotion(json(rampSurvey!).rows.find((x:RampMotion)=>x.site==="candidate-x01"&&x.role==="expedition"));
 const motion=createGearMotion(json(survey!).rows.find((x:GearMotion)=>x.role==='expedition'));
 if(motion.sha256!==g.sha256)throw Error('D19 gear survey source drift');
 const components=gearPose(motion,0),mesh=decodeGlb(gearV!),used=new Set<number>();
 if(mesh.vertices.length!==128||mesh.indices.length!==576)throw Error('D19 gear geometry mismatch');
 const folded=mesh.vertices.slice();
 for(const c of components){
  const ids=[...new Set(mesh.indices.slice(c.faceStart*3,(c.faceStart+c.faceCount)*3))];
  if(ids.length!==8||ids.some(i=>used.has(i))||!equalBox(boxBounds(ids.map(i=>mesh.vertices[i]!)),motion.legs[Math.floor(c.componentId/4)]!.deployed[c.componentId%4]!)||!equalBox(gs.colliders[c.componentId]!,motion.legs[Math.floor(c.componentId/4)]!.deployed[c.componentId%4]!))throw Error('D19 original gear component mismatch');
  for(const i of ids){used.add(i);folded[i]=point(mesh.vertices[i]!,c.transform);}
  if(c.contactCandidate||!equalBox(boxBounds(ids.map(i=>folded[i]!)),c.box))throw Error('D19 stowed gear motion mismatch');
 }
 if(used.size!==128)throw Error('D19 incomplete motion');
 // Bake exact reviewed component transforms into original V positions only.
 // Preserve original index, material, color and all non-position binary bytes.
 const data=new DataView(mesh.bin);
 const render=folded.map(([e,n,h])=>[e,h,-n] as V);
 for(let i=0;i<render.length;i++)for(let j=0;j<3;j++)data.setFloat32(mesh.base+i*12+j*4,render[i]![j]!,true);
 const b=boxBounds(render);mesh.a.min=b.min;mesh.a.max=b.max;
 const enc=new TextEncoder().encode(JSON.stringify(mesh.j)),jSize=Math.ceil(enc.length/4)*4;
 const gearStowedV=new ArrayBuffer(20+jSize+8+mesh.bin.byteLength),out=new DataView(gearStowedV),u8=new Uint8Array(gearStowedV);
 out.setUint32(0,0x46546c67,true);out.setUint32(4,2,true);out.setUint32(8,gearStowedV.byteLength,true);out.setUint32(12,jSize,true);out.setUint32(16,0x4e4f534a,true);u8.fill(32,20,20+jSize);u8.set(enc,20);out.setUint32(20+jSize,mesh.bin.byteLength,true);out.setUint32(24+jSize,0x004e4942,true);u8.set(new Uint8Array(mesh.bin),28+jSize);
 if(await sha(gearStowedV)!==D19_STOWED_GEAR_SHA256)throw Error("D19 derived original stowed V drift");
 return {[brand]:true as const,deckV:deckV!,gearV:gearV!,rampV:rampV!,gearStowedV,gearStowedSha256:await sha(gearStowedV),components,rampCatalog,deckFloors:ds.floors,deckObstacles:ds.colliders,gearBoxes:components.map(x=>x.box),rampBoxes:rs.colliders,rampSurface:rs.surfaces[0]!};
}
export type D19LandingSource=Awaited<ReturnType<typeof readD19LandingSource>>;
export const d19FoldTransform=(s:D19LandingSource,fraction:number)=>expeditionFoldPose(s.rampCatalog,[64,64,25.82],fraction).transform;
export const D19_LANDING_DECK_PIN={uri:D19_LANDING_SOURCE_PINS[1][0],bytes:D19_LANDING_SOURCE_PINS[1][1],sha256:D19_LANDING_SOURCE_PINS[1][2]} as const;
export const D19_LANDING_RAMP_PIN={uri:D19_LANDING_SOURCE_PINS[6][0],bytes:D19_LANDING_SOURCE_PINS[6][1],sha256:D19_LANDING_SOURCE_PINS[6][2]} as const;
export const D19_LANDING_GEAR_PIN={uri:"/models/world-v4/space/d19-landing-kit/expedition-stowed-source.glb",bytes:5332,sha256:D19_STOWED_GEAR_SHA256} as const;
const triangles:readonly Tri[]=[[0,2,1],[0,3,2],[4,5,6],[4,6,7],[0,1,5],[0,5,4],[1,2,6],[1,6,5],[2,3,7],[2,7,6],[3,0,4],[3,4,7]];
const corners=(b:Box):V[]=>[[b.min[0],b.min[1],b.min[2]],[b.max[0],b.min[1],b.min[2]],[b.max[0],b.max[1],b.min[2]],[b.min[0],b.max[1],b.min[2]],[b.min[0],b.min[1],b.max[2]],[b.max[0],b.min[1],b.max[2]],[b.max[0],b.max[1],b.max[2]],[b.min[0],b.max[1],b.max[2]]];
function boxes(id:string,bs:readonly Box[],t:Transform,top=false):SupportSurfaceProvider{
 const vertices:V[]=[],faces:Tri[]=[];
 for(const b of bs){const start=vertices.length;vertices.push(...corners(b).map(v=>point(v,t)));faces.push(...(top?triangles.slice(2,4):triangles).map(face=>face.map(i=>i+start) as unknown as Tri));}
 return (top?createTriangleSurfaceProvider:createTriangleObstacleProvider)({id,domainId:'weiyang-hub',vertices,triangles:faces});
}
/** Exact original sidecar boxes become their own transformed planes; the
 * compressed ramp deck is body-only, never supports a foot. The dock stays
 * stationary even when the other original vessel sources are moving. */
export function d19LandingProviders(s:D19LandingSource,height:number,localFold:Transform){
 if(!s?.[brand]||!Number.isFinite(height)||height<0||height>434)throw Error('D19 landing stage invalid');
 const rampTransform:Transform={...localFold,position:[datum[0]+localFold.position[0],datum[1]+localFold.position[1],datum[2]+height+localFold.position[2]]};
 const rampDeck=createTriangleObstacleProvider({id:'d19-expedition-folding-ramp:deck',domainId:'weiyang-hub',vertices:s.rampSurface.vertices.map(v=>point(v,rampTransform)),triangles:s.rampSurface.triangles});
 const deck=[boxes('port-dock-expedition:floor',s.deckFloors,identity(),true),boxes('port-dock-expedition:obstacles',[...s.deckFloors,...s.deckObstacles],identity())];
 const ship=[boxes('d19-expedition-stowed-gear:obstacles',s.gearBoxes,identity(height)),boxes('d19-expedition-folding-ramp:obstacles',s.rampBoxes,rampTransform),rampDeck];
 return {deck,ship,rampTransform,gearTransform:identity(height)};
}



/** Exact original closed moving mount-and-leaf body blocker, including the
 * dynamic placements deliberately omitted from static D09 triangle extraction. */
export function d19ClosedHatchProvider(hatch:D09Verified,delta:number):SupportSurfaceProvider{
 if(!isD09Verified(hatch)||!Number.isFinite(delta)||delta<0||delta>434)throw Error('D19 closed hatch source unavailable');
 const p=d09HatchPose('expedition',0);
 const rows=[...hatch.mount.map(b=>({b,p:p.mount.position})),...hatch.leaf.map(b=>({b,p:p.leaf.position}))];
 return {id:'d19-expedition-hatch:closed',domainId:'weiyang-hub',obstacleOnly:true,bounds:{
  west:Math.min(...rows.map(x=>x.b.min[0]+x.p[0])),east:Math.max(...rows.map(x=>x.b.max[0]+x.p[0])),
  south:Math.min(...rows.map(x=>x.b.min[1]+x.p[1])),north:Math.max(...rows.map(x=>x.b.max[1]+x.p[1])),
  bottomH:Math.min(...rows.map(x=>x.b.min[2]+x.p[2]+delta)),topH:Math.max(...rows.map(x=>x.b.max[2]+x.p[2]+delta))},sample:()=>null,
  blocksBody:q=>d09HatchBlocks(hatch,'expedition',0,{east:q.east,north:q.north,height:q.standH-delta,radius:Math.max(.28,q.radius),bodyHeight:Math.max(1.8,q.bodyHeight)})};
}