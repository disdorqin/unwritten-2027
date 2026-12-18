/** Original 3.6 town-window.ts geometry, local-only sash state and interaction.
 * Restore missing six building batches; use the actual captured tavern
 * batches, preserving their materials/instance RGB. No alternate authority.
 */
import {Entity,MeshInstance,Mat4,Vec3,Quat,VertexBuffer,VertexFormat,BUFFER_DYNAMIC,TYPE_FLOAT32,SEMANTIC_ATTR11,SEMANTIC_ATTR12,SEMANTIC_ATTR14,SEMANTIC_ATTR15,SEMANTIC_COLOR,StandardMaterial,createBox,BoundingBox,type Application,type Mesh} from 'playcanvas';
import {interleaveInstanceRgb} from '../assets/legacy-instance-color';
import captured from './original-window-sites.json';
type Definition=typeof captured.rows[number]['definitions'][number];
type Row=typeof captured.rows[number];
const styles={museum:{frame:0x714633,handle:0xd7a35f,glass:0xd69d62,horizontal:6,vertical:2},post:{frame:0x704b39,handle:0xcb9a59,glass:0xd29a62,horizontal:2,vertical:1},tavern:{frame:0x895137,handle:0xd5a06b,glass:0xd59154,horizontal:3,vertical:1}} as const;
const linear=(x:number)=>x<=.04045?x/12.92:Math.pow((x+.055)/1.055,2.4);
const rgb=(n:number)=>[linear((n>>16&255)/255),linear((n>>8&255)/255),linear((n&255)/255)];
const radians=Math.PI/180,halfOpen=Math.PI*.39;
type Part={slot:number;glass:boolean;center:Vec3;size:Vec3;rgb:number[]};
type Leaf={side:number;hinge:number;parts:Part[]};
type Sash={definition:Definition;leaves:Leaf[];angle:number;open:boolean;frameStart:number;frameEnd:number;glassStart:number;glassEnd:number};
export const originalWindowSites:readonly Row[]=captured.rows;
export function createOriginalWindowGeometry(defs:readonly Definition[]){
 let frames=0,panes=0;
 const sashes:Sash[]=defs.map(definition=>{
  const {width,height,style}=definition,palette=styles[style as keyof typeof styles],frameWidth=style==='museum'?.049:.053,leafWidth=width/2-.014;
  const frameStart=frames,glassStart=panes;
  const leaves=[-1,1].map(side=>{
   const parts:Part[]=[],center=-side*leafWidth/2;
   function part(tint:number,u:number,v:number,w:number,h:number,d:number,layer=0,glass=false){
    parts.push({slot:glass?panes++:frames++,glass,center:new Vec3(center+u,v,layer),size:new Vec3(w,h,d),rgb:rgb(tint)});
   }
   part(palette.glass,0,0,leafWidth-.045,height-.045,.031,0,true);
   for(const end of [-1,1]){
    part(palette.frame,end*(leafWidth-frameWidth)/2,0,frameWidth,height,.105);
    part(palette.frame,0,end*(height-frameWidth)/2,leafWidth,frameWidth,.105);
    part(palette.handle,side*(leafWidth/2-.02),end*(height/2-.15),.065,.11,.035,-.06);
   }
   for(let row=1;row<=palette.horizontal;row++)part(palette.frame,0,height*(row/(palette.horizontal+1)-.5),leafWidth,.036,.070);
   for(let col=1;col<=palette.vertical;col++)part(palette.frame,leafWidth*(col/(palette.vertical+1)-.5),0,.035,height,.070);
   part(palette.handle,-side*(leafWidth/2-.044),-.13,.046,.16,.058,-.061);
   return {side,hinge:side*width/2,parts};
  });
  return {definition,leaves,angle:0,open:false,frameStart,frameEnd:frames,glassStart,glassEnd:panes};
 });
 const frameMatrices=new Float32Array(frames*16),glassMatrices=new Float32Array(panes*16),frameRgb=new Float32Array(frames*3),glassRgb=new Float32Array(panes*3);
 const pivot=new Mat4(),turn=new Mat4(),partMatrix=new Mat4(),combined=new Mat4(),rot=new Quat(),identity=new Quat(),one=new Vec3(1,1,1);
 function place(s:Sash){
  const d=s.definition;
  pivot.setTRS(new Vec3(d.x,d.y,d.z),rot.setFromEulerAngles(0,d.yaw/radians,0),one);
  for(const l of s.leaves){
   turn.setTRS(new Vec3(l.hinge,0,0),rot.setFromEulerAngles(0,l.side*s.angle/radians,0),one);
   combined.mul2(pivot,turn);
   for(const p of l.parts){
    partMatrix.setTRS(p.center,identity,p.size);partMatrix.mul2(combined,partMatrix);
    (p.glass?glassMatrices:frameMatrices).set(partMatrix.data,p.slot*16);
   }
  }
 }
 for(const s of sashes){for(const l of s.leaves)for(const p of l.parts)(p.glass?glassRgb:frameRgb).set(p.rgb,p.slot*3);place(s);}
 const moving=new Set<number>();
 return {sashes,frameMatrices,glassMatrices,frameRgb,glassRgb,
  toggle(i:number){const s=sashes[i];if(!s)return false;s.open=!s.open;moving.add(i);return true;},
  setOpen(i:number,open:boolean){const s=sashes[i];if(s&&s.open!==open){s.open=open;moving.add(i);}},
  update(dt:number,calm=false){
   const changed:number[]=[];
   for(const i of moving){const s=sashes[i]!,target=s.open?halfOpen:0;
    if(s.angle===target){moving.delete(i);continue;}
    const step=Math.min(1,Math.max(0,dt)*8);
    const next=calm||Math.abs(target-s.angle)<.002?target:s.angle+(target-s.angle)*step;
    if(next===s.angle)continue;s.angle=next;place(s);changed.push(i);if(next===target)moving.delete(i);
   }return changed;
  }};
}
const attrs=[SEMANTIC_ATTR11,SEMANTIC_ATTR12,SEMANTIC_ATTR14,SEMANTIC_ATTR15];
type Binding={mi:MeshInstance;vb:VertexBuffer;data:Float32Array;stride:number;offsets:number[];old?:VertexBuffer;oldCull?:boolean;oldOwned?:boolean;root?:Entity;oldMaterial?:StandardMaterial;scopedMaterial?:StandardMaterial};
function layout(vb:VertexBuffer){
 const fmt=vb.format,stride=fmt.size/4,offsets=attrs.map(a=>{
  const e=fmt.elements.find(x=>x.name===a);
  if(!e||e.numComponents!==4||e.dataType!==TYPE_FLOAT32||e.stride!==fmt.size||e.offset%4)throw Error('original window instance format '+a);
  return e.offset/4;
 });return {stride,offsets};
}
function bounds(defs:readonly Definition[]){
 let min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
 for(const d of defs){const r=d.width+.25;min=[Math.min(min[0]!,d.x-r),Math.min(min[1]!,d.y-d.height/2-.2),Math.min(min[2]!,d.z-r)];max=[Math.max(max[0]!,d.x+r),Math.max(max[1]!,d.y+d.height/2+.2),Math.max(max[2]!,d.z+r)];}
 return new BoundingBox(new Vec3(...min.map((x,i)=>(x+max[i]!)/2) as [number,number,number]),new Vec3(...max.map((x,i)=>(x-min[i]!)/2) as [number,number,number]));
}
type State={source:Entity;geo:ReturnType<typeof createOriginalWindowGeometry>;frame:Binding;glass:Binding;row:Row};
type Foot={east:number;north:number;height:number;grounded?:boolean};
export function createOriginalTownWindows(app:Application){
 const mesh=createBox(app.graphicsDevice,{halfExtents:new Vec3(.5,.5,.5)});
 const frameMaterial=new StandardMaterial(),glassMaterial=new StandardMaterial();
 frameMaterial.name='original window frames';frameMaterial.diffuse.set(1,1,1);frameMaterial.diffuseVertexColor=true;frameMaterial.useMetalness=false;frameMaterial.specular.set(0,0,0);frameMaterial.gloss=0;frameMaterial.vertexColorGamma=false;frameMaterial.useSkybox=false;
 glassMaterial.name='original window unlit panes';glassMaterial.useLighting=false;glassMaterial.useSkybox=false;glassMaterial.diffuse.set(0,0,0);glassMaterial.emissive.set(1,1,1);glassMaterial.emissiveVertexColor=true;glassMaterial.vertexColorGamma=false;
 for(const m of [frameMaterial,glassMaterial]){
  const isGlass=m===glassMaterial;m.onUpdateShader=o=>{
   o.litOptions.vertexColors=true;
   const s=o as typeof o&{diffuseVertexColor:boolean;diffuseVertexColorChannel:string;emissiveVertexColor:boolean;emissiveVertexColorChannel:string};
   if(isGlass){s.emissiveVertexColor=true;s.emissiveVertexColorChannel='rgb';}else{s.diffuseVertexColor=true;s.diffuseVertexColorChannel='rgb';}return o;
  };m.update();
 }
 const fmt=new VertexFormat(app.graphicsDevice,[...attrs,SEMANTIC_COLOR].map(semantic=>({semantic,components:4,type:TYPE_FLOAT32})));
 // Hold an explicit ref to the shared cube; retiring one building must
 // not destroy a mesh reused by other leased buildings or later revisits.
 mesh.incRefCount();
 const states=new Map<string,State>(),remembered=new Map<string,Set<number>>();
 let disposed=false,uploads=0;
 function release(b:Binding){
  if(b.scopedMaterial){
   if(b.oldMaterial&&b.mi.material===b.scopedMaterial)b.mi.material=b.oldMaterial;
   b.scopedMaterial.destroy();
  }
  if(b.old){
   if(b.mi.instancingData?.vertexBuffer===b.vb){b.mi.setInstancing(b.old,b.oldCull);b.mi.instancingData!._destroyVertexBuffer=b.oldOwned??false;b.mi.setCustomAabb(null);b.vb.destroy();}
   else if(b.oldOwned)b.old.destroy();
  }else b.root?.destroy();
 }
 function detach(id:string){const s=states.get(id);if(!s)return;states.delete(id);release(s.frame);release(s.glass);}
 function bind(source:Entity,row:Row,name:string,mats:Float32Array,colors:Float32Array,material:StandardMaterial,verifiedTavernPair=false):Binding{
  const existing=source.findByName(name) as Entity|null;
  if(existing){
   const mi=existing.render?.meshInstances?.[0],old=mi?.instancingData?.vertexBuffer;
   if(!mi||!old||existing.render!.meshInstances.length!==1||old.numVertices*16!==mats.length)throw Error('unexpected original window batch '+row.id+'/'+name);
   const raw=old.lock(),data=raw instanceof ArrayBuffer?new Float32Array(raw.slice(0)):new Float32Array(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.byteLength));
   const l=layout(old);
   // The captured window batch is exactly the original closed pose. Reject
   // unrelated or already transformed meshes rather than overwrite them.
   for(let i=0;i<old.numVertices;i++)for(let k=0;k<4;k++)for(let j=0;j<4;j++){
    const a=data[i*l.stride+l.offsets[k]!+j]!,b=mats[i*16+k*4+j]!;
    if(Math.abs(a-b)>.001)throw Error('captured window matrix mismatch '+row.id+'/'+name+'/'+i);
   }
   const vb=new VertexBuffer(app.graphicsDevice,old.format,old.numVertices,{usage:BUFFER_DYNAMIC,data}),oldCull=mi.cull,oldOwned=mi.instancingData!._destroyVertexBuffer;
   mi.setInstancing(vb,true);mi.instancingData!._destroyVertexBuffer=true;mi.setCustomAabb(bounds(row.definitions));
   const source=mi.material,color=old.format.elements.find(e=>e.name===SEMANTIC_COLOR);
   let scopedMaterial:StandardMaterial|undefined;
   // Zeroing both base terms and emitting the authored color matches the
   // original A image. The captured panes all share one authored tint.
   if(verifiedTavernPair&&row.id==='tavern'&&name==='可开启窗扇'&&source instanceof StandardMaterial&&!source.useLighting&&
    !source.emissiveMap&&source.emissiveVertexColor&&source.emissiveIntensity===1&&
    source.emissive.r===1&&source.emissive.g===1&&source.emissive.b===1&&
    color&&color.numComponents>=3&&color.dataType===TYPE_FLOAT32&&color.stride===old.format.size&&color.offset%4===0&&
    colors.length===old.numVertices*3&&old.numVertices>0&&color.offset/4+2<l.stride&&data.length===old.numVertices*l.stride&&
    colors.every((c,i)=>Math.abs(c-data[Math.floor(i/3)*l.stride+color.offset/4+i%3]!)<1e-5)){
    scopedMaterial=source.clone();scopedMaterial.name='original tavern pane emission only';
    scopedMaterial.onUpdateShader=undefined;scopedMaterial.emissiveVertexColor=false;
    scopedMaterial.diffuse.set(0,0,0);scopedMaterial.ambient.set(0,0,0);
    const tint=styles.tavern.glass;
    scopedMaterial.emissive.set(((tint>>16)&255)/255,((tint>>8)&255)/255,(tint&255)/255);
    scopedMaterial.update();mi.material=scopedMaterial;
   }
   return {mi,vb,data,...l,old,oldCull,oldOwned,scopedMaterial,oldMaterial:scopedMaterial?source as StandardMaterial:undefined};
  }
  if(row.id==='tavern')throw Error('captured tavern window missing; refuse duplicate geometry');
  const root=new Entity(name),mi=new MeshInstance(mesh,material,root),data=interleaveInstanceRgb(mats,colors);
  const vb=new VertexBuffer(app.graphicsDevice,fmt,mats.length/16,{usage:BUFFER_DYNAMIC,data});
  try{mi.setInstancing(vb,true);mi.instancingData!._destroyVertexBuffer=true;mi.setCustomAabb(bounds(row.definitions));root.addComponent('render',{meshInstances:[mi],castShadows:false,receiveShadows:true});source.addChild(root);return {mi,vb,data,...layout(vb),root};}
  catch(e){root.destroy();if(vb.device.buffers.has(vb))vb.destroy();throw e;}
 }
 function attach(id:string,source:Entity|undefined,verifiedTavernPair=false){
  if(disposed||states.get(id)?.source===source)return;
  detach(id);if(!source)return;
  const row=originalWindowSites.find(r=>r.id===id);if(!row)throw Error('unknown source window building '+id);
  const geo=createOriginalWindowGeometry(row.definitions);
  let frame:Binding|undefined,glass:Binding|undefined;
  try{frame=bind(source,row,'可开启窗框',geo.frameMatrices,geo.frameRgb,frameMaterial);glass=bind(source,row,'可开启窗扇',geo.glassMatrices,geo.glassRgb,glassMaterial,verifiedTavernPair);
   states.set(id,{source,geo,frame,glass,row});for(const i of remembered.get(id)??[])geo.setOpen(i,true);
  }catch(e){if(glass)release(glass);if(frame)release(frame);throw e;}
 }
 function offer(foot:Foot,ready:(e:number,n:number,h:number)=>boolean){
  if(disposed||foot.grounded===false)return;
  let best:{id:string;index:number;label:string;face:Vec3}|undefined,distance=Infinity;
  for(const [id,s] of states){
   if(!s.source.enabled||!s.source.parent)continue;
   for(const [i,d] of s.row.definitions.entries()){
    const stand=d.stand;if(!stand||Math.abs(stand[2]!-foot.height)>.55)continue;
    const dx=foot.east-stand[0]!,dn=foot.north-stand[1]!,r=stand[3]!;
    if(Math.abs(dx)>r||Math.abs(dn)>r)continue;
    const dist=Math.hypot(dx,dn);if(dist>r||dist>=distance||!ready(stand[0]!,stand[1]!,stand[2]!))continue;
    const face=s.source.getWorldTransform().transformPoint(new Vec3(d.x,d.y,d.z));
    distance=dist;best={id,index:i,label:s.geo.sashes[i]!.open?'关闭窗户':'打开窗户',face};
   }
  }return best;
 }
 function interact(foot:Foot,ready:(e:number,n:number,h:number)=>boolean){
  const o=offer(foot,ready);if(!o)return;
  const s=states.get(o.id)!;s.geo.toggle(o.index);
  let set=remembered.get(o.id);if(!set){set=new Set();remembered.set(o.id,set);}
  const open=s.geo.sashes[o.index]!.open;if(open)set.add(o.index);else set.delete(o.index);
  return {...o,open};
 }
 function update(dt:number,calm=false){
  if(disposed)return;
  for(const s of states.values()){
   const changes=s.geo.update(dt,calm);if(!changes.length)continue;
   for(const [b,mats,start,end] of [[s.frame,s.geo.frameMatrices,'frameStart','frameEnd'],[s.glass,s.geo.glassMatrices,'glassStart','glassEnd']] as const){
    // Only the affected sash range is written/uploaded. Original instance
    // color columns remain untouched, even in captured tavern.
    let lo=Infinity,hi=0;
    for(const i of changes){const a=s.geo.sashes[i]![start],z=s.geo.sashes[i]![end];lo=Math.min(lo,a);hi=Math.max(hi,z);
     for(let k=a;k<z;k++)for(let c=0;c<4;c++)b.data.set(mats.subarray(k*16+c*4,k*16+c*4+4),k*b.stride+b.offsets[c]!);
    }
    b.vb.unlock(lo*b.stride*4,(hi-lo)*b.stride*4);uploads++;
   }
  }
 }
 return {attach,offer,interact,update,isOpen:(id:string,index:number)=>remembered.get(id)?.has(index)??false,stats:()=>({buildings:states.size,windows:[...states.values()].reduce((n,s)=>n+s.geo.sashes.length,0),uploads}),destroy(){if(disposed)return;disposed=true;for(const id of [...states.keys()])detach(id);remembered.clear();mesh.decRefCount();if(mesh.refCount===0)mesh.destroy();frameMaterial.destroy();glassMaterial.destroy();}};
}
