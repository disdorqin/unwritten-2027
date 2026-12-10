import assert from'node:assert/strict';import{readFileSync}from'node:fs';import{GraphNode,NullGraphicsDevice}from'playcanvas';import{mountOriginalScaleOrSorter}from'../../../src/client/engine/world/original-crater-scale-sort.ts';
const dev=new NullGraphicsDevice();for(const id of ['weighing','sorting'] as const){
 const raw=Uint8Array.from(readFileSync('public/models/world-v4/legacy/original-crater-workshops-r1/'+id+'.json')).buffer,d=JSON.parse(new TextDecoder().decode(raw)),root=new GraphNode('west');
 let add=0,remove=0;const a=await mountOriginalScaleOrSorter(id,raw,dev,root,{addMeshInstances(x){add+=x.length},removeMeshInstances(x){remove+=x.length}});
 const apply=(kg:number,x:number,y:number,z:number)=>a.project({scale:{kg},sorting:{bins:{stardust:x,scrap:y,rubble:z}}});
 assert(apply(0,0,0,0));assert.equal(apply(100,0,0,0),false);assert.equal(a.project(undefined),false);
 if(id==='weighing'){assert(apply(18,0,0,0));for(const [i,p] of d.parts.entries())if(p.loaded){const actual=a.draws[i].node.getLocalTransform().data;assert(actual.every((v,j)=>Math.abs(v-p.loaded[j])<1e-5),'original loaded transform '+i);}}
 else {for(let n=0;n<=6;n++){assert(apply(0,n,6-n,0));const on=a.draws.filter((x,i)=>d.parts[i].name.startsWith('sort-fragment-')&&x.visible);assert.equal(on.length,6);assert.equal(on.filter(x=>x.node.name.startsWith('sort-fragment-0-')).length,n);}}
 a.dispose();a.dispose();assert.equal(add,remove);assert.equal(root.children.length,0);console.log(id,add,remove,'original state matches');}dev.destroy();
