/** Original mine end wall removal, with the exact unchanged source VB and a
 * separate compact index list. Caller owns the mounted source lease and the
 * replacement gate V. Never use this to manufacture a server crossing. */
import {Mesh,IndexBuffer,INDEXFORMAT_UINT16,BUFFER_STATIC,SEMANTIC_POSITION,TYPE_FLOAT32,PRIMITIVE_TRIANGLES,type Entity,type MeshInstance} from 'playcanvas';
import {originalMineCutMatrix} from './original-first-mine-deep-works-art';
import type {MineGateStage} from '../../../shared/original-crystal-winch';
export const originalCrystalMouthMineSHA='067d4bdca976ca860c9ea26b00414a3c6bd5b436f47c581bf65053f3aa943ffd';
export function originalCrystalMouthIndices(positions:ArrayLike<number>){
 if(positions.length!==50646*3)throw Error('original crystal mouth vertex count');
 const removed:number[]=[],indices=new Uint16Array(50646-60);let area=0,k=0;
 for(let i=0;i<positions.length;i+=9){
  const t=Array.from({length:9},(_,j)=>positions[i+j]!);
  if(!t.every(Number.isFinite))throw Error('non-finite original mouth geometry');
  if([t[2],t[5],t[8]].every(z=>Math.abs(z!-140)<1e-5)&&[t[0],t[3],t[6]].every(x=>Math.abs(x!)<=2.00001)&&[t[1],t[4],t[7]].every(y=>y!>=-91.00001&&y!<=-87.49999)){
   area+=Math.abs((t[3]!-t[0]!)*(t[7]!-t[1]!)-(t[6]!-t[0]!)*(t[4]!-t[1]!))/2;removed.push(i/3);
  }else{if(k+3>indices.length)throw Error('missing original mouth wall');indices[k++]=i/3;indices[k++]=i/3+1;indices[k++]=i/3+2;}
 }
 if(removed.length!==20||k!==indices.length||Math.abs(area-14)>.001)throw Error('unsupported original crystal mouth wall');
 return {indices,removed,area};
}
class CutMesh extends Mesh{
 private retired=false;
 constructor(private readonly source:Mesh,indices:Uint16Array){
  super(source.device);source.incRefCount();this.vertexBuffer=source.vertexBuffer;
  try{this.indexBuffer=[new IndexBuffer(source.device,INDEXFORMAT_UINT16,indices.length,BUFFER_STATIC,indices)];this.aabb=source.aabb.clone();this.primitive=[{type:PRIMITIVE_TRIANGLES,indexed:true,base:0,baseVertex:0,count:indices.length}];}
  catch(e){this.vertexBuffer=null!;super.destroy();source.decRefCount();throw e;}
 }
 override destroy(){if(this.retired)return;this.retired=true;this.vertexBuffer=null!;super.destroy();this.source.decRefCount();if(this.source.refCount<1)this.source.destroy();}
}
export function leaseOriginalCrystalMouth(mine:Entity,sourceSHA:string){
 if(sourceSHA!==originalCrystalMouthMineSHA||mine.name!=='original-lower-return-mine-cut.scene')throw Error('unreviewed original mine mouth');
 const render=mine.findComponents('render').filter(r=>r.meshInstances.some(i=>i.mesh?.vertexBuffer?.numVertices===50646));
 if(render.length!==1||render[0]!.meshInstances.length!==1)throw Error('original mouth source identity');
 const mi=render[0]!.meshInstances[0] as MeshInstance,old=mi.mesh;if(!old)throw Error('original mouth mesh missing');const p=old.primitive[0],vb=old.vertexBuffer,el=vb.format.elements.find(e=>e.name===SEMANTIC_POSITION);
 if(originalMineCutMatrix.some((v,i)=>Math.abs(render[0]!.entity.getWorldTransform().data[i]!-v)>.001)||p?.indexed||p?.base!==0||p?.count!==50646||p.type!==PRIMITIVE_TRIANGLES||!el||el.dataType!==TYPE_FLOAT32||el.numComponents!==3)throw Error('original mouth mesh/frame mismatch');
 const raw=vb.lock(),bytes=ArrayBuffer.isView(raw)?new DataView(raw.buffer,raw.byteOffset,raw.byteLength):new DataView(raw),positions=new Float32Array(50646*3);
 for(let i=0;i<50646;i++)for(let d=0;d<3;d++)positions[i*3+d]=bytes.getFloat32(el.offset+i*el.stride+d*4,true);
 const cut=originalCrystalMouthIndices(positions),replacement=new CutMesh(old,cut.indices);mi.mesh=replacement;
 let disposed=false;
 return {area:cut.area,triangles:cut.removed.length,extraBytes:cut.indices.byteLength,release(){if(disposed)return;disposed=true;if(mi.mesh===replacement)mi.mesh=old;if(replacement.refCount<1)replacement.destroy();}};
}
type Node={enabled:boolean;setLocalPosition(x:number,y:number,z:number):unknown;setLocalScale(x:number,y:number,z:number):unknown;setLocalEulerAngles(x:number,y:number,z:number):unknown};
type Root={findByName(n:string):Node|null};
const cache=new WeakMap<Root,{leaf:Node;spill:Node;handle:Node;stage?:MineGateStage}>();
export function syncOriginalMineGateArt(root:Root|undefined,stage?:MineGateStage){
 if(!root)return false;let v=cache.get(root);
 if(!v){const leaf=root.findByName('mine-crystal-gate-leaf'),spill=root.findByName('mine-crystal-gate-cold-spill'),handle=root.findByName('crystal-gate-switch-handle');if(!leaf||!spill||!handle)return false;v={leaf,spill,handle};cache.set(root,v);}
 const next=stage??'closed';if(v.stage===next)return true;
 const gap=next==='open'?3.5:next==='ajar'?.1:0;
 v.leaf.setLocalPosition(0,gap,0);v.leaf.setLocalScale(1,3.5-gap,1);v.leaf.enabled=gap<3.5;v.spill.enabled=gap>0;v.handle.setLocalEulerAngles(0,0,(next==='open'?1.1:next==='ajar'?.4:-.65)*180/Math.PI);v.stage=next;return true;
}
