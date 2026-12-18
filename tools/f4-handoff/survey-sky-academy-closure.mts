/** Read-only conversion of the pre-existing original academy pack into the
 * engine's v2 collision contract. It does not add floors, open doors, mount
 * worlds or declare the assembly playable. */
import assert from 'node:assert/strict';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {join,resolve,sep} from 'node:path';
import {createHash} from 'node:crypto';
import {performance} from 'node:perf_hooks';
import {parseCollisionSidecar,toSupportColliders,type CollisionSidecar,type CollisionSurfaceSpec,type SupportBounds} from '../../src/client/engine/physics/collision-sidecar';
import {SupportIndex} from '../../src/client/engine/physics/support';
import type {Transform,Vec3} from '../../src/shared/world-v4/schema';

const source='assets-source/world-v4/sky/academy-full-v1/',levels=source+'assembly.json';
const sha=(b:Buffer|string)=>createHash('sha256').update(b).digest('hex');
const assemblyRaw=readFileSync(levels),assembly=JSON.parse(assemblyRaw.toString('utf8'));
const frame={space:'instance-local',axes:'ENH'} as const;
const index=new SupportIndex();
const convex=(id:string,vertices:Vec3[]):CollisionSurfaceSpec=>{
 let direction=0;
 for(let i=0;i<vertices.length;i++){
  const a=vertices[i]!,b=vertices[(i+1)%vertices.length]!,c=vertices[(i+2)%vertices.length]!;
  const turn=(b[0]-a[0])*(c[1]-b[1])-(b[1]-a[1])*(c[0]-b[0]);
  if(Math.abs(turn)<1e-7)continue;
  if(direction)assert.equal(Math.sign(turn),direction,'concave art polygon '+id);
  direction=Math.sign(turn);
 }
 assert(direction&&vertices.length>=3,'empty art polygon '+id);
 return {id,vertices,triangles:Array.from({length:vertices.length-2},(_,i)=>[0,i+1,i+2])};
};
const box=(p:{centerENH:Vec3;sizeENH:Vec3;yaw?:number}):SupportBounds=>({
 min:[...p.centerENH.map((x,i)=>x-p.sizeENH[i]!/2)] as Vec3,
 max:[...p.centerENH.map((x,i)=>x+p.sizeENH[i]!/2)] as Vec3,
 ...(p.yaw?{yawRadians:p.yaw}:{})
});
type Rail={kind:'rail-segment'|'sloped-rail-segment';aENH:Vec3;bENH:Vec3;radius:number;height?:number};
function railObstacle(p:Rail,i:number):CollisionSurfaceSpec{
 const [a,b,r]=[p.aENH,p.bENH,p.radius],de=b[0]-a[0],dn=b[1]-a[1],d=Math.hypot(de,dn);
 assert(d>0&&r>0&&Number.isFinite(r));
 const pe=-dn/d*r,pn=de/d*r;
 const low=p.kind==='rail-segment'?0:-r,high=p.kind==='rail-segment'?p.height!:r;
 assert(Number.isFinite(high)&&high>low);
 const vertices:Vec3[]=[];
 for(const t of [a,b])for(const h of [low,high])for(const sign of [-1,1])
   vertices.push([t[0]+sign*pe,t[1]+sign*pn,t[2]+h]);
 return {id:'authored-rail-'+i,vertices,triangles:[[0,1,3],[0,3,2],[4,6,7],[4,7,5],[0,2,6],[0,6,4],
  [1,5,7],[1,7,3],[0,4,5],[0,5,1],[2,3,7],[2,7,6]]};
}
const shapes=new Map<string,CollisionSidecar>(),proof=[];
const terrainSidecars=new Map<string,CollisionSidecar>();
function verifySelfContainedGlb(bytes:Buffer){
 assert.equal(bytes.subarray(0,4).toString('ascii'),'glTF');
 assert.equal(bytes.readUInt32LE(4),2);assert.equal(bytes.readUInt32LE(8),bytes.length);
 assert.equal(bytes.subarray(16,20).toString('ascii'),'JSON');
 const g=JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)).toString('utf8'));
 for(const x of [...(g.buffers??[]),...(g.images??[])])assert(x.uri===undefined||String(x.uri).startsWith('data:'),'external GLB dependency requires its own verified pin');
}
for(const asset of assembly.assets){
 const raw=readFileSync(asset.collision.uri),s=JSON.parse(raw.toString('utf8'));
 const start=performance.now(),sidecar:CollisionSidecar={schemaVersion:2,assetId:asset.assetId,frame,source:asset.collision.uri+'#sha256='+sha(raw),floors:[],colliders:[]};
 const visual=asset.visual.lods[0].uri,visualBytes=readFileSync('public'+visual);
 verifySelfContainedGlb(visualBytes);
 if(s.kind==='exact-structural-support'){
  assert.equal(s.roofWalkable,false);
  sidecar.surfaces=s.supportPolygons.map((p:{id:string;polygonENH:Vec3[]})=>convex(p.id,p.polygonENH));
  sidecar.colliders=s.obstacles.filter((p:any)=>p.centerENH).map(box);
  const rails=s.obstacles.filter((p:any)=>!p.centerENH);
  assert(rails.every((p:Rail)=>p.kind==='rail-segment'||p.kind==='sloped-rail-segment'));
  sidecar.obstacles=rails.map(railObstacle);
 }else if(s.kind==='exact-source-wall-triangles'){
  assert.equal(s.walkable,false);assert(s.sourceDoorQuadRemoved);
  assert.equal(sha(visualBytes),s.sourceGlbSha256);
  sidecar.obstacles=[{id:'original-shell',vertices:s.verticesENH,triangles:s.triangles}];
 }else if(s.boundsENH){
  // A door remains the original closed leaf. Opening requires its own
  // authoritative path; the conversion never deletes either leaf.
  sidecar.colliders=[{...s.boundsENH}];
 }else if(s.kind==='furniture'&&s.collision==='occupied footprint from original dwelling plan'&&s.blenderBounds?.length===2){
  sidecar.colliders=[{min:s.blenderBounds[0],max:s.blenderBounds[1]}];
 }else throw Error('unrecognized academy collision source: '+s.kind);
 const bytes=JSON.stringify(sidecar),checked=parseCollisionSidecar(sidecar,asset.assetId);
 shapes.set(asset.assetId,checked);
 proof.push({assetId:asset.assetId,kind:s.kind,surfaces:sidecar.surfaces?.length??0,walls:sidecar.obstacles?.[0]?.triangles.length??0,
  v:{uri:visual,bytes:visualBytes.length,sha:sha(visualBytes)},s:{bytes:Buffer.byteLength(bytes),sha:sha(bytes)},conversionMs:performance.now()-start});
}
const placementPath='assets-source/world-v4/sky/residential-island-main-link-v2/sky-v4-annex-1-1.chunk.json';
const placed=JSON.parse(readFileSync(placementPath,'utf8'));
assert.equal(placed.domainId,'sky');
const chunk=placed.instances.filter((p:any)=>shapes.has(p.assetId)),anchor={east:224,north:111,height:750};
const started=performance.now();
for(const row of chunk){
 // The old Python packs stored their viewer quaternion (Y-up) alongside
 // ENH positions. The formal v4 loader expects ENH axes for both.
 const [x,y,z,w]=row.transform.rotation;
 const transform:Transform={...row.transform,rotation:[x,-z,y,w]};
 const compiled=toSupportColliders(shapes.get(row.assetId)!,row.instanceId,transform,{domainId:'sky'});
 assert.equal(compiled.truncated,false);
 for(const p of compiled.surfaces)index.registerSurface(p);
 for(const p of [...compiled.floors,...compiled.blockers])index.insert(p);
}
const localFoot=(e:number,n:number,h:number)=>({domainId:'sky',east:anchor.east+e,north:anchor.north-n,heightH:anchor.height+h+.035,maxDrop:.07});
const ground=index.query(localFoot(0,0,.1));
assert(ground&&Math.abs(ground.topH-750.1)<.001);
assert.equal(index.query(localFoot(0,0,12)),null,'never grant roof standing support');
assert(index.bodyBlocked({domainId:'sky',east:224,north:96.3768,standH:750.1,radius:.27}),'both closed leaves still obstruct the central doorway');

const terrainRoot='assets-source/world-v4/sky/residential-island-main-link-v2/';
const terrainProof=[];
for(const cell of ['0-0','0-1','1-0','1-1']){
 const assetId='uw.sky.annex.terrain-'+cell;
 const path=terrainRoot+'terrain-'+cell+'-support.json',bytes=readFileSync(path),s=JSON.parse(bytes.toString('utf8'));
 assert.equal(s.kind,'planar-support-with-perimeter-guards');assert.equal(s.cliffVisualOnly,true);
 const authored=JSON.parse(readFileSync(terrainRoot+'sky-v4-annex-'+cell+'.chunk.json','utf8'));
 const p=authored.instances.find((p:any)=>p.assetId===assetId);
 const v=authored.assets.find((p:any)=>p.assetId===assetId).visual.lods[0];
 assert.deepEqual(p.transform.rotation,[0,0,0,1]);
 const sidecar:CollisionSidecar={schemaVersion:2,assetId,frame,source:path+'#sha256='+sha(bytes),floors:[],
  surfaces:[convex('original-terrain',s.polygon)],colliders:s.guardBoxes.map(box)};
 const parsed=parseCollisionSidecar(sidecar,assetId);
 const compiled=toSupportColliders(parsed,p.instanceId,p.transform,{domainId:'sky'});
 for(const c of [...compiled.floors,...compiled.blockers])index.insert({...c,chunkId:authored.chunkId});
 for(const c of compiled.surfaces)index.registerSurface({...c,chunkId:authored.chunkId,instanceId:p.instanceId});
 const glb=readFileSync('public'+v.uri);verifySelfContainedGlb(glb);
 terrainSidecars.set(assetId,parsed);
 terrainProof.push({cell,assetId,instanceId:p.instanceId,bounds:authored.bounds,transform:p.transform,v:{uri:v.uri,bytes:glb.length,sha:sha(glb)},s:{path,sha:sha(bytes)}});
}
const route:[[number,number],[number,number],[number,number],[number,number],[number,number]]=[
 [135,32],[176,32],[192,45],[209,66],[224,94.5]];
function verifyTerrainApproach(points:readonly [number,number][]){
 let samples=0,last:number|undefined;const bad=[];
 for(let i=1;i<points.length;i++){
  const [a,b]=[points[i-1]!,points[i]!],steps=Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/.10);
  for(let j=0;j<=steps;j++){
   const t=j/steps,east=a[0]+t*(b[0]-a[0]),north=a[1]+t*(b[1]-a[1]),q={domainId:'sky',east,north};
   const hit=index.query({...q,heightH:750.45,maxDrop:.86});samples++;
   if(!hit||index.bodyBlocked({...q,standH:hit.topH,supportHeight:hit.topH,radius:.27})||(last!==undefined&&Math.abs(last-hit.topH)>.43)){
     if(bad.length<12)bad.push({east,north,hit:hit?.topH,blockers:index.bodyBlockingColliders({...q,standH:750,supportHeight:750,radius:.27}).map(x=>x.canonicalId)});
   }
   last=hit?.topH;
  }
 }
 return {samples,last,bad};
}
const terrainForward=verifyTerrainApproach(route),terrainBack=verifyTerrainApproach([...route].reverse());
assert.deepEqual(terrainForward.bad,[],'authored aperture not connected to the chosen approach');
assert.deepEqual(terrainBack.bad,[],'authored return aperture blocked');
assert.equal(index.query({domainId:'sky',east:126,north:100,heightH:750.2,maxDrop:.4}),null,'no support outside residential cliff');

// Optional artifact is confined to this run's managed temp. By default this
// remains a pure source/physics check and never adds a public route.
if(process.argv.includes('--emit-pins')){
 const token=process.env.DEVSPACE_MANAGED_TEMP;
 assert(token,'academy pack output requires an isolated managed scratch');
 const root=resolve(token),out=resolve(root,'academy-pins-v1');
 assert(out.startsWith(root+sep));mkdirSync(out);
 const sidecars=[...shapes,...terrainSidecars];
 function writePinned(id:string,obj:unknown){
  assert(/^[a-zA-Z0-9_.-]+$/.test(id),'artifact id must be a single safe name');
  const file=id+'.json',bytes=Buffer.from(JSON.stringify(obj));
  writeFileSync(join(out,file),bytes,{flag:'wx'});
  return {bytes:bytes.length,sha256:sha(bytes),file};
 }
 const pins=sidecars.map(([id,s])=>({id,support:writePinned(id,s)}));
 const rows=chunk.map((row:any)=>{
  const [x,y,z,w]=row.transform.rotation;
  return {...row,transform:{...row.transform,rotation:[x,-z,y,w]}};
 });
 const manifest={format:1,scope:'source-verified original academy and residential terrain; no entry/door grant',assemblySha:sha(assemblyRaw),
  academy:{bounds:placed.bounds,source:placementPath,visual:proof.map(x=>({assetId:x.assetId,...x.v})),instances:rows},
  terrain:terrainProof,pins};
 writePinned('manifest',manifest);
}
console.log(JSON.stringify({terrainProof,terrainForward,terrainBack,assemblySha:sha(assemblyRaw),pieces:chunk.length,proof,builtMs:performance.now()-started,
 analytics:index.diagnostics,ground:ground.topH,scope:'closed exact support conversion witness; no admission, open doors or browser claim'},null,2));
