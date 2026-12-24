/** Restore the original C2 floor lamps from exact triangle runs in the three
 * currently selected near-field V assets. No duplicate terrain, no S change,
 * no inventory, and no alternate clock. Far-field baked V remains unchanged.
 */
import {originalPointIntensity} from '../assets/original-authored-point-lights';
import {Entity,Mesh,MeshInstance,StandardMaterial,Texture,Color,PIXELFORMAT_SRGBA8,FILTER_NEAREST,ADDRESS_CLAMP_TO_EDGE,SEMANTIC_POSITION,TYPE_FLOAT32,PRIMITIVE_TRIANGLES,LAYERID_WORLD,LIGHTFALLOFF_INVERSESQUARED,type Application,type RenderComponent} from 'playcanvas';
import {decodeBase64Bytes} from '../assets/decode-base64-bytes';
import type {DomainLoader} from './domain-loader';
import {streetLampNight} from './original-street-lamps';
import captured from './original-crater-floor-worklights-data.json';
type Cell=typeof captured.cells[number];
type Family=keyof typeof captured.families;
export const originalCraterFloorCells:readonly Cell[]=captured.cells;
export const originalCraterNamedLights=Object.freeze(captured.lights);
const families=Object.keys(captured.families) as Family[];
function view(raw:ArrayBuffer|ArrayBufferView){return ArrayBuffer.isView(raw)?new DataView(raw.buffer,raw.byteOffset,raw.byteLength):new DataView(raw);}
export function originalCraterLightOwner(east:number,north:number){
 const a=captured.anchor,c=Math.cos(a.yaw),s=Math.sin(a.yaw),e=east-a.east,n=north-a.north;
 return 'original-west/q1-crater/'+Math.floor((c*e-s*n)/64)+':'+Math.floor((s*e+c*n)/64);
}
export function originalCraterFloorPixels(family:Family){return decodeBase64Bytes(captured.families[family].pixels);}
export function originalCraterFloorFaceRuns(cell:Cell){
 const rows=Object.entries(cell.faces).map(([family,encoded])=>{
  if(!families.includes(family as Family))throw Error('unknown original worklight family');
  const raw=decodeBase64Bytes(encoded),v=view(raw);
  if(!raw.length||raw.length%8)throw Error('invalid original worklight rows');
  return {family:family as Family,faces:Array.from({length:raw.length/8},(_,i)=>{
   const p=i*8,tri=v.getUint32(p,true),uv=v.getUint8(p+4),normal=[v.getInt8(p+5),v.getInt8(p+6),v.getInt8(p+7)];
   if(uv>63||normal.reduce((n,k)=>n+Math.abs(k),0)!==1||tri>=cell.indices/3)throw Error('invalid original worklight triangle');
   return {tri,uv,normal};
  })};
 });
 const all=rows.flatMap(r=>r.faces.map(f=>f.tri)).sort((a,b)=>a-b),first=all[0]!,end=all.at(-1)!+1;
 if(!all.length||first<=0||end*3>=cell.indices||all.some((n,i)=>n!==first+i))throw Error('non-contiguous original worklight partition');
 return {rows,first,end,triangles:all.length};
}
// A read-only range view retains the source Mesh, not ownership of its
// buffers. It can retire before or after the source entity without freeing
// another instance's buffers. Never edit source primitive/base or storage.
class BorrowedRangeMesh extends Mesh{
 private retired=false;
 constructor(private readonly source:Mesh,base:number,count:number){
  super(source.device);source.incRefCount();
  this.vertexBuffer=source.vertexBuffer;this.indexBuffer=[source.indexBuffer[0]!];
  this.aabb=source.aabb.clone();this.primitive=[{...source.primitive[0]!,base,count}];
 }
 override destroy(){
  if(this.retired)return;this.retired=true;
  this.vertexBuffer=null!;this.indexBuffer=[];
  super.destroy();this.source.decRefCount();if(this.source.refCount<1)this.source.destroy();
 }
}
function sourcePositions(source:Mesh,cell:Cell){
 const p=source.primitive[0],vb=source.vertexBuffer,ib=source.indexBuffer[0],element=vb?.format.elements.find(e=>e.name===SEMANTIC_POSITION);
 if(!p||p.type!==PRIMITIVE_TRIANGLES||!p.indexed||p.base!==0||p.baseVertex||p.count!==cell.indices||!ib||ib.numIndices!==cell.indices||
  !vb||vb.numVertices!==cell.vertices||!cell.sequential||cell.indices!==cell.vertices||!element||element.dataType!==TYPE_FLOAT32||element.numComponents!==3)throw Error('worklight source vertex/index layout mismatch');
 const indices=view(ib.lock()),stride=ib.bytesPerIndex;
 if(stride!==2&&stride!==4)throw Error('worklight source index type');
 for(let i=0;i<cell.indices;i++)if((stride===4?indices.getUint32(i*4,true):indices.getUint16(i*2,true))!==i)throw Error('worklight source indices reordered');
 const bytes=view(vb.lock());
 return (i:number,d:number)=>bytes.getFloat32(element.offset+i*element.stride+d*4,true);
}
type Materials=ReadonlyMap<Family,StandardMaterial>;
export function leaseOriginalCraterFloorCell(app:Application,source:RenderComponent,cell:Cell,materials:Materials){
 const mi=source.meshInstances?.[0],old=mi?.mesh;
 if(!mi||!old||!mi.material||source.meshInstances.length!==1||mi.node!==source.entity||mi.instancingData||mi.skinInstance||mi.morphInstance)throw Error('worklight source must be a single static render');
 const {rows,first,end,triangles}=originalCraterFloorFaceRuns(cell),position=sourcePositions(old,cell);
 const root=new Entity('original-crater-floor-materials:'+cell.chunkId),prefix=new BorrowedRangeMesh(old,0,first*3),suffix=new BorrowedRangeMesh(old,end*3,cell.indices-end*3);
 let bound=false,disposed=false;
 function dispose(){
  if(disposed)return;disposed=true;
  if(bound&&mi.mesh===prefix)mi.mesh=old;
  root.destroy();if(prefix.refCount<1)prefix.destroy();if(suffix.refCount<1)suffix.destroy();
 }
 function add(name:string,mesh:Mesh,material:NonNullable<typeof mi.material>){
  const e=new Entity(name),draw=new MeshInstance(mesh,material,e);
  draw.mask=mi.mask;draw.drawOrder=mi.drawOrder;draw.cull=mi.cull;
  e.addComponent('render',{meshInstances:[draw],castShadows:source.castShadows,receiveShadows:source.receiveShadows,layers:source.layers.slice()});root.addChild(e);
 }
 try{
  add('original-crater-rest-suffix',suffix,mi.material);
  for(const row of rows){
   const count=row.faces.length*3,positions=new Float32Array(count*3),normals=new Float32Array(count*3),uv=new Float32Array(count*2);
   let i=0;
   for(const f of row.faces)for(let c=0;c<3;c++,i++){
    for(let d=0;d<3;d++){positions[i*3+d]=position(f.tri*3+c,d);normals[i*3+d]=f.normal[d]!;}
    uv[i*2]=(f.uv>>(c*2))&1;uv[i*2+1]=(f.uv>>(c*2+1))&1;
   }
   const m=new Mesh(app.graphicsDevice);m.setPositions(positions);m.setNormals(normals);m.setUvs(0,uv);m.update(PRIMITIVE_TRIANGLES);
   try{const material=materials.get(row.family);if(!material)throw Error('missing original worklight material');add('original-crater-floor:'+row.family,m,material);}
   catch(e){if(m.refCount<1)m.destroy();throw e;}
  }
  source.entity.addChild(root);mi.mesh=prefix;bound=true;
  return {dispose,root,triangles,geometryBytes:triangles*3*32,draws:rows.length+2};
 }catch(e){dispose();throw e;}
}
type Environment=Parameters<typeof streetLampNight>[0];
export function createOriginalCraterFloorWorklights(app:Application,loader:Pick<DomainLoader,'getSlot'|'trackScopedCompanion'>,report:(error:unknown)=>void){
 const materials=new Map<Family,StandardMaterial>(),textures:Texture[]=[],lights=new Map<string,Entity>();
 const leases=new Map<string,{source:RenderComponent;visual:Entity;dispose:()=>void;triangles:number;geometryBytes:number;draws:number}>();
 const rejected=new WeakSet<RenderComponent>();
 let disposed=false,night:boolean|undefined;
 function prepareMaterials(){
  if(materials.size)return;
  try{for(const family of families){
   const row=captured.families[family],pixels=originalCraterFloorPixels(family);
   if(pixels.byteLength!==1024)throw Error('worklight texture length');
   const tex=new Texture(app.graphicsDevice,{name:'original-crater-floor:'+family,width:16,height:16,format:PIXELFORMAT_SRGBA8,mipmaps:false,minFilter:FILTER_NEAREST,magFilter:FILTER_NEAREST,addressU:ADDRESS_CLAMP_TO_EDGE,addressV:ADDRESS_CLAMP_TO_EDGE,levels:[pixels],flipY:false});
   textures.push(tex);const m=new StandardMaterial();materials.set(family,m);
   m.name='original-crater-floor:'+family;m.diffuse.set(1,1,1);m.diffuseMap=tex;m.useMetalness=true;m.metalness=row.metalness;m.gloss=0;m.useSkybox=false;
   m.emissive.fromString(row.emissive);m.emissiveIntensity=family==='amber'?(night?1.55:.04):0;m.update();
  }}catch(e){for(const m of materials.values())m.destroy();materials.clear();for(const t of textures)t.destroy();textures.length=0;throw e;}
 }
 function clear(){
  for(const l of [...leases.values()])l.dispose();
  for(const e of lights.values())e.destroy();lights.clear();
  for(const m of materials.values())m.destroy();materials.clear();for(const t of textures)t.destroy();textures.length=0;night=undefined;
 }
 function sync(enabled:boolean,domain:string,env:Environment){
  if(disposed)return;
  if(!enabled||domain!=='west'){if(leases.size||lights.size||materials.size)clear();return;}
  const nowNight=streetLampNight(env);
  if(night!==nowNight){night=nowNight;const amber=materials.get('amber');if(amber){amber.emissiveIntensity=night?1.55:.04;amber.update();}}
  // At most one fresh geometry lease per host frame. No whole-map scan,
  // no source-buffer upload, and zero allocations on stable near tiers.
  let added=false;
  for(const cell of originalCraterFloorCells){
   const slot=loader.getSlot(cell.chunkId),tier=slot?.mounted;
   const load=slot?.state==='mounted'&&tier?.lod===0?tier.loads.find(l=>l.key.contentHash===cell.sha256&&l.key.level===0&&l.key.verifiedPins?.some(p=>p.sha256===cell.sha256&&p.uri===cell.uri)):undefined;
   const existing=leases.get(cell.chunkId);
   if(existing&&existing.visual===load?.visual)continue;
   if(existing)existing.dispose();
   if(!load||added)continue;
   const r=load.visual.findComponents('render')?.[0];if(!r||rejected.has(r))continue;
   added=true;let raw:ReturnType<typeof leaseOriginalCraterFloorCell>|undefined;
   try{
    prepareMaterials();raw=leaseOriginalCraterFloorCell(app,r,cell,materials);
    const lease=raw;let untrack=()=>{};
    const retire=()=>{untrack();lease.dispose();if(leases.get(cell.chunkId)?.source===r)leases.delete(cell.chunkId);};
    untrack=loader.trackScopedCompanion(cell.chunkId,retire);
    leases.set(cell.chunkId,{...lease,source:r,visual:load.visual,dispose:retire});
   }catch(e){raw?.dispose();rejected.add(r);report(e);}
  }
  // Original named point sources only; no invented sources for decorative
  // glow meshes. Twelve maximum, no shadows, same west V lease + clock.
  for(const light of originalCraterNamedLights){
   const owner=loader.getSlot(originalCraterLightOwner(light.east,light.north));
   const active=!!(night&&owner?.state==='mounted'&&owner.mounted);
   let e=lights.get(light.name);
   if(active&&!e){
    e=new Entity('original-crater-light:'+light.name);
    e.setPosition(light.east,light.height,-light.north);
    e.addComponent('light',{type:'omni',color:new Color().fromString(light.color),intensity:originalPointIntensity(light.intensity),range:light.distance,falloffMode:LIGHTFALLOFF_INVERSESQUARED,castShadows:false,layers:[LAYERID_WORLD]});
    app.root.addChild(e);lights.set(light.name,e);
   }
   if(e&&!active){e.destroy();lights.delete(light.name);}
  }
 }
 return {sync,clear,dispose(){if(disposed)return;clear();disposed=true;},diagnostics:()=>({cells:leases.size,triangles:[...leases.values()].reduce((n,l)=>n+l.triangles,0),geometryBytes:[...leases.values()].reduce((n,l)=>n+l.geometryBytes,0),draws:[...leases.values()].reduce((n,l)=>n+l.draws,0),lights:lights.size})};
}
