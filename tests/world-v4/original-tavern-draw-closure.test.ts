import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {Matrix4,Vector3,Quaternion} from 'three';
import registry from '../../assets-source/world-v4/legacy/legacy-world.registry.json';
import {originalTavernVisualPair as pair} from '../../src/client/engine/rendering/q2-pinned-clusters';

test('reviewed tavern V covers every untextured shard draw in the same author frame',()=>{
 const mount=(id:string,expected:string)=>{
  const instance=registry.chunks.flatMap(c=>c.instances).find(i=>i.assetId===id)!;
  const a=registry.sharedAssets[id as keyof typeof registry.sharedAssets];
  const lod=a.visual.lods[0]!,blob=readFileSync('assets-source/world-v4/legacy/'+lod.uri);
  assert.equal(createHash('sha256').update(blob).digest('hex'),expected);
  const size=blob.readUInt32LE(12),doc=JSON.parse(blob.subarray(20,20+size).toString()),bin=blob.subarray(28+size);
  const [e,n,h]=instance.transform.position as number[];
  const glbRoot=doc.scenes[0].nodes[0],outer=doc.nodes[glbRoot];
  const mats=(node:any)=>node.matrix?new Matrix4().fromArray(node.matrix):new Matrix4().compose(
   new Vector3().fromArray(node.translation??[0,0,0]),new Quaternion().fromArray(node.rotation??[0,0,0,1]),new Vector3().fromArray(node.scale??[1,1,1]));
  const data=(i:number|undefined)=>{if(i===undefined)return Buffer.alloc(0);const view=doc.bufferViews[doc.accessors[i].bufferView],start=view.byteOffset??0;return bin.subarray(start,start+view.byteLength);};
  const draws=(source:number,parent:Matrix4,path:string,out:Map<string,{matrix:number[];mesh:number;buffers:Buffer[]}>)=>{
   const q=doc.nodes[source],world=parent.clone().multiply(mats(q));
   if(q.mesh!==undefined){
    const indices=doc.meshes[q.mesh].primitives.flatMap((p:any)=>[
     ...Object.entries(p.attributes).filter(([name])=>name!=='TEXCOORD_0').sort().map(([,i])=>i as number),p.indices,
    ]).concat(Object.values(q.extensions?.EXT_mesh_gpu_instancing?.attributes??{}));
    assert(!out.has(path));out.set(path,{matrix:world.toArray(),mesh:q.mesh,buffers:indices.map((i:number)=>data(i))});
   }
   for(const [i,c] of (q.children??[]).entries())draws(c,world,path+'/'+i+':'+(doc.nodes[c].name??''),out);
   return out;
  };
  const origin=new Matrix4().makeTranslation(e! ,h!,-n!).multiply(mats(outer));
  const child=outer.children.find((i:number)=>doc.nodes[i].name==='tavern');assert(Number.isInteger(child));
  const name=doc.nodes[child].name,inside=draws(child,origin,name,new Map());
  const detached=outer.children.filter((i:number)=>i!==child).flatMap((i:number)=>[...draws(i,origin,String(i),new Map()).values()]);
  return {inside,detached,a,images:doc.images?.length??0};
 };
 const textured=mount(pair.textured,pair.texturedSha),raw=mount(pair.fallback,pair.fallbackSha);
 assert.equal(raw.inside.size,100);assert.equal(textured.inside.size,105);
 assert.equal(textured.images,50);assert.equal(raw.images,0);
 assert(textured.a.collision.supportRequired&&!raw.a.collision.supportRequired);
 for(const [path,v] of raw.inside){
  const t=textured.inside.get(path);assert(t,path);
  assert(t.matrix.every((a,i)=>Math.abs(a-v.matrix[i]!)<1e-4),path+' transform');
  assert.equal(t.buffers.length,v.buffers.length);
  assert(t.buffers.every((buf,i)=>buf.equals(v.buffers[i]!)),path+' geometry and instance attributes');
 }
 const referenced=new Set([...textured.inside.values()].map(v=>v.mesh));
 assert.equal(textured.detached.length,143);
 assert(textured.detached.every(v=>referenced.has(v.mesh)));
});
