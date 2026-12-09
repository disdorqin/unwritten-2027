/** Public PlayCanvas consumption of Q2's conservative static plan. Original
 * semantic roots and S leases remain untouched. No cross-room batching,
 * material mutation, dynamic instances, or collision proxy substitution. */
import {BLEND_NONE,BoundingBox,Mat4,StandardMaterial,VertexBuffer,VertexFormat,type Application,type Entity,type MeshInstance,type RenderComponent} from 'playcanvas';
import {buildInstancingPlan} from './q2/instancing-plan';
import type {CompiledChunk,CompiledAsset,CompiledInstance} from '../world/domain-loader';
export interface InstancingStats {clusters:number;instances:number;meshInstancesBefore:number;meshInstancesAfter:number;bufferBytes:number}
export interface InstancingLease { readonly stats:InstancingStats; readonly members:readonly string[]; release():void }
type Item={instance:CompiledInstance;components:RenderComponent[];meshes:MeshInstance[]};
const zero=()=>({clusters:0,instances:0,meshInstancesBefore:0,meshInstancesAfter:0,bufferBytes:0});
// Engine 2.24.3 uses mat3(modelMatrix) for instanced normals, exact
// only for orthogonal uniform-scale transforms. Other meshes stay ordinary V.
function uniformOrthogonal(m:Mat4){
 const a=m.data,x=[a[0],a[1],a[2]],y=[a[4],a[5],a[6]],z=[a[8],a[9],a[10]];
 const dot=(v:number[],w:number[])=>v.reduce((s,n,i)=>s+n*w[i],0);
 const n=[dot(x,x),dot(y,y),dot(z,z)],tol=Math.max(...n)*1e-5;
 return n[0]>1e-10&&n.every(v=>Number.isFinite(v)&&Math.abs(v-n[0])<=tol)
   &&Math.abs(dot(x,y))<=tol&&Math.abs(dot(x,z))<=tol&&Math.abs(dot(y,z))<=tol;
}
const meshEligible=(m:MeshInstance)=>m.visible&&m.cull&&!m.isVisibleFunc&&m.material instanceof StandardMaterial
 &&m.material.blendType===BLEND_NONE&&!m.material.alphaTest&&!m.material.lightMap
 &&!m.skinInstance&&!m.morphInstance&&!m.instancingData&&!m.screenSpace
 &&Object.keys(m.getParameters()).length===0&&m.node.getWorldTransform().scaleSign>0&&uniformOrthogonal(m.node.getWorldTransform());
function same(a:MeshInstance,b:MeshInstance){
 return a.mesh===b.mesh&&a.material===b.material&&a.castShadow===b.castShadow&&a.receiveShadow===b.receiveShadow
 &&a.mask===b.mask&&a.renderStyle===b.renderStyle&&a.drawBucket===b.drawBucket;
}
const scope=(i:CompiledInstance)=>JSON.stringify([i.roomId??null,i.layerId??null]);
export async function stageStaticInstancing(app:Application,chunk:CompiledChunk&{assets:CompiledAsset[]},
 roots:readonly Entity[],signal:AbortSignal,yieldFrame:()=>Promise<void>,excluded:ReadonlySet<string>=new Set()):Promise<InstancingLease>{
 const stats=zero(),releases:(()=>void)[]=[],items=new Map<string,Item>(),members:string[]=[];
 let released=false;
 const release=()=>{if(released)return;released=true;for(const f of releases.reverse())f()};
 const rootById=new Map(roots.map(r=>[r.name,r]));
 const assetById=new Map(chunk.assets.map(a=>[a.assetId,a]));
 // Q2's original boundary helper accepts THREE horizontal axes X/Z.
 // Supply E/H/N for planning only; real matrices remain PlayCanvas X/Y/-N.
 const reorder=(p:readonly number[])=>[p[0],p[2],p[1]];
 for(const i of chunk.instances){
  const a=assetById.get(i.assetId),root=rootById.get(i.instanceId);
  if(excluded.has(i.instanceId)||a?.kind!=='repeated-static'||a.stateBinding||a.anchors?.length||i.stateBinding||!root||typeof root.findComponents!=='function')continue;
  if(['anim','animation','model','light','particlesystem','script'].some(t=>root.findComponents(t).length))continue;
  const components=root.findComponents('render') as RenderComponent[];
  const meshes=components.flatMap(c=>c.meshInstances??[]);
  if(!components.length||components.some(c=>!c.enabled)||!meshes.length||!meshes.every(meshEligible))continue;
  items.set(i.instanceId,{instance:i,components,meshes});
 }
 const plan=buildInstancingPlan([{chunkId:chunk.chunkId,domainId:chunk.domainId,bounds:{min:reorder(chunk.bounds.min),max:reorder(chunk.bounds.max)},
  assets:chunk.assets,instances:[...items.values()].map(x=>({...x.instance,transform:{position:reorder(x.instance.transform.position)}}))}]);
 try{
  for(const cluster of plan.clusters){
   signal.throwIfAborted();
   const groups=new Map<string,Item[]>();
   for(const id of cluster.instanceIds){const item=items.get(id)!;const k=scope(item.instance);const list=groups.get(k)??[];list.push(item);groups.set(k,list)}
   for(const group of groups.values()){
    if(group.length<2)continue;
    const first=group[0],n=first.meshes.length;
    if(group.some(x=>x.meshes.length!==n||x.components.length!==first.components.length
      ||x.meshes.some((m,j)=>!same(first.meshes[j],m))
      ||x.components.some((c,j)=>JSON.stringify(c.layers)!==JSON.stringify(first.components[j].layers))))continue;
    const groupReleases:(()=>void)[]=[];
    let bytes=0;
    try{
     for(let j=0;j<n;j++){
      const meshes=group.map(x=>x.meshes[j]),representative=meshes[0],data=new Float32Array(meshes.length*16);
      const bounds=meshes[0].aabb.clone(),inverse=new Mat4().copy(representative.node.getWorldTransform()).invert();
      // The pinned engine's transformInstancingVS multiplies matrix_model
      // by the per-instance matrix. Store representative-local transforms,
      // NOT world matrices (which would apply the placement a second time).
      meshes.forEach((m,index)=>{data.set(new Mat4().mul2(inverse,m.node.getWorldTransform()).data,index*16);bounds.add(m.aabb)});
      const localBounds=new BoundingBox();localBounds.setFromTransformedAabb(bounds,inverse);
      const vb=new VertexBuffer(app.graphicsDevice,VertexFormat.getDefaultInstancingFormat(app.graphicsDevice),meshes.length,{data});
      groupReleases.push(()=>{representative.setInstancing(null);representative.setCustomAabb(null);vb.destroy()});
      representative.setCustomAabb(localBounds);representative.setInstancing(vb,true);bytes+=data.byteLength;
     }
     for(const item of group.slice(1))for(const c of item.components){c.enabled=false;groupReleases.push(()=>{c.enabled=true})}
     releases.push(()=>{for(const f of groupReleases.reverse())f()});
     members.push(...group.map(x=>x.instance.instanceId));
     stats.clusters++;stats.instances+=group.length;stats.meshInstancesBefore+=group.length*n;stats.meshInstancesAfter+=n;stats.bufferBytes+=bytes;
    }catch{for(const f of groupReleases.reverse())f();/* keep original V fallback */}
   }
   await yieldFrame();
  }
  signal.throwIfAborted();return {stats,members:Object.freeze([...members]),release};
 }catch(e){release();throw e}
}
