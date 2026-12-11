/** Restore the original 3.6 dynamic clock and raised pixel board on the
 * existing glTF nodes. The source geometry, materials, RGB and hierarchy
 * remain untouched. Only instance matrices change once per server second. */
import {BoundingBox,Vec3,VertexBuffer,BUFFER_DYNAMIC,TYPE_FLOAT32,SEMANTIC_ATTR11,SEMANTIC_ATTR12,SEMANTIC_ATTR14,SEMANTIC_ATTR15,type Entity,type Application,type MeshInstance} from 'playcanvas';
import {towerTime} from '../../../../tools/voxel-tavern/town-blockout/town-clocktower-time';
import {ceremonyStateAt} from '../../../../tools/voxel-tavern/town-blockout/town-ceremony';
const glyphs=[
 ['111','101','101','101','111'],['010','110','010','010','111'],
 ['111','001','111','100','111'],['111','001','111','001','111'],
 ['101','101','111','001','001'],['111','100','111','001','111'],
 ['111','100','111','101','111'],['111','001','010','010','010'],
 ['111','101','111','101','111'],['111','101','111','001','111'],
] as const;
// Exact clocktowerHeight(65), clocktowerHeight(47) in released builder.
const faceY=78.53125,boardY=58.5;
function matrix(out:Float32Array,slot:number,x:number,y:number,z:number,w:number,h:number,d:number,yaw=0){
 const c=Math.cos(yaw),s=Math.sin(yaw);
 out.set([c*w,0,-s*w,0,0,h,0,0,s*d,0,c*d,0,x,y,z,1],slot*16);
}
export function originalClockHands(hour:number,minute:number,out=new Float32Array(182*16)){
 let slot=0;
 for(let face=0;face<5;face++){
  const inside=face===4,yaw=inside?0:face*Math.PI/2,c=Math.cos(yaw),s=Math.sin(yaw);
  for(const [i,angle] of [hour,minute].entries()){
   const m=i===1,length=inside?(m?1.84:1.31):(m?2.58:1.72),width=inside?(m?.125:.1875):(m?.25:.3125),normal=inside?(m?4.84375:4.8125):(m?5.96875:5.9375),depth=inside?.0625:.125;
   for(let dist=0;dist<length;dist+=inside?.09375:.12){
    const u=Math.sin(angle)*dist*(inside?-1:1),tip=!inside&&dist>length-.5?.125:0;
    matrix(out,slot++,c*u+s*normal,faceY+Math.cos(angle)*dist,-s*u+c*normal,width+tip,width+tip,depth,yaw);
   }
  }
 }
 if(slot!==182)throw Error('original clock hands count');
 return out;
}
export function originalClockBoard(text:string,out=new Float32Array(94*16)){
 if(!/^\d{2}:\d{2}:\d{2}$/.test(text))throw Error('invalid original clock reading');
 const pixel=.3125,gap=.125,ink=.28-.25,glyphZ=5.5+.28-ink/2;
 let cursor=-((6*3+2)*pixel+7*gap)/2,slot=0;
 for(const g of text){
  const cols=g===':'?1:3;
  const place=(row:number,col:number,on:boolean)=>matrix(out,slot++,cursor+(col+.5)*pixel,boardY+(2-row)*pixel,glyphZ,on?pixel:0,on?pixel:0,on?ink:0);
  if(g===':'){place(1,0,true);place(3,0,true);}else for(const [row,line] of glyphs[Number(g)]!.entries())for(const [col,c] of [...line].entries())place(row,col,c==='1');
  cursor+=cols*pixel+gap;
 }
 if(slot!==94)throw Error('original clock board count');
 return out;
}
type Layout={stride:number;offsets:number[]};
export function writeClockMatrices(data:Float32Array,layout:Layout,matrices:Float32Array){
 const count=matrices.length/16;
 if(!Number.isInteger(count)||data.length!==count*layout.stride||layout.offsets.length!==4||layout.offsets.some(o=>!Number.isInteger(o)||o<0||o+4>layout.stride)||new Set(layout.offsets.flatMap(o=>[o,o+1,o+2,o+3])).size!==16)throw Error('clock matrix layout');
 for(let i=0;i<count;i++)for(let k=0;k<4;k++)data.set(matrices.subarray(i*16+k*4,i*16+k*4+4),i*layout.stride+layout.offsets[k]!);
}
const names=['钟楼随时针','钟楼像素时刻牌'] as const,counts=[182,94] as const;
type Binding={mi:MeshInstance;old:VertexBuffer;oldOwned:boolean;oldCull:boolean;vb:VertexBuffer;data:Float32Array;layout:Layout};
export function createOriginalTownClockFace(app:Application){
 let source:Entity|undefined,bindings:Binding[]=[],second=-Infinity,plate='',disposed=false;
 const hands=new Float32Array(182*16),board=new Float32Array(94*16);
 function clear(){
  // Explicit detach before root destruction is recommended. If a loader
  // already destroyed the entity, its MI owns the replacement buffer.
  for(const b of bindings){
   if(b.mi.instancingData?.vertexBuffer===b.vb){
    b.mi.setInstancing(b.old,b.oldCull);b.mi.instancingData!._destroyVertexBuffer=b.oldOwned;b.mi.setCustomAabb(null);b.vb.destroy();
   }else if(b.oldOwned)b.old.destroy();
  }
  bindings=[];source=undefined;second=-Infinity;plate='';
 }
 function attach(tower:Entity|undefined){
  if(disposed||source===tower)return;
  clear();if(!tower)return;
  try{
   for(const [i,n] of names.entries()){
    const node=tower.findByName(n) as Entity|null,mi=node?.render?.meshInstances?.[0],old=mi?.instancingData?.vertexBuffer;
    if(!mi||!old||node!.render!.meshInstances.length!==1||old.numVertices!==counts[i])throw Error('original clock instance hierarchy '+n);
    const attrs=[SEMANTIC_ATTR11,SEMANTIC_ATTR12,SEMANTIC_ATTR14,SEMANTIC_ATTR15];
    const fmt=old.format,layout={stride:fmt.size/4,offsets:attrs.map(a=>{
     const e=fmt.elements.find(x=>x.name===a);
     if(!e||e.numComponents!==4||e.dataType!==TYPE_FLOAT32||e.stride!==fmt.size||e.offset%4)throw Error('original clock instance format '+a);
     return e.offset/4;
    })};
    const raw=old.lock(),data=raw instanceof ArrayBuffer?new Float32Array(raw.slice(0)):new Float32Array(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.byteLength));
    const vb=new VertexBuffer(app.graphicsDevice,fmt,old.numVertices,{usage:BUFFER_DYNAMIC,data});
    const oldOwned=mi.instancingData!._destroyVertexBuffer,oldCull=mi.cull;
    // Keep original owned buffer until detach, then restore or dispose it.
    mi.setInstancing(vb,true);mi.instancingData!._destroyVertexBuffer=true;
    bindings.push({mi,old,oldOwned,oldCull,vb,data,layout});
    mi.setCustomAabb(i===0?new BoundingBox(new Vec3(0,faceY,0),new Vec3(6.2,3,6.2)):new BoundingBox(new Vec3(0,boardY,5.765),new Vec3(4.3,1.4,.05)));
   }
   source=tower;
  }catch(e){clear();throw e;}
 }
 function update(epoch:number|undefined){
  if(disposed||!source||epoch===undefined||!Number.isFinite(epoch))return;
  const s=Math.floor(epoch/1000);if(s===second)return;
  const c=ceremonyStateAt(epoch,480),reading=towerTime(epoch,c.secondsToMidnight,c.phase==='climax');
  const a=bindings[0]!,b=bindings[1]!;
  writeClockMatrices(a.data,a.layout,originalClockHands(reading.hour,reading.minute,hands));a.vb.unlock();
  if(plate!==reading.plate){writeClockMatrices(b.data,b.layout,originalClockBoard(reading.plate,board));b.vb.unlock();plate=reading.plate;}
  second=s;
 }
 return {attach,update,destroy(){if(disposed)return;clear();disposed=true;},mounted:()=>source!==undefined};
}
