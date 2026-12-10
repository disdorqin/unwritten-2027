import assert from'node:assert/strict';import{readFileSync}from'node:fs';import{GraphNode,NullGraphicsDevice,Mat4}from'playcanvas';import{mountOriginalCraterStation,originalCraterStationPins}from'../../../src/client/engine/world/original-crater-workshop-display.ts';
import {exactPinnedJson} from '../../../src/server/c-p01-pinned-json.mjs';
const dev=new NullGraphicsDevice();
for(const id of Object.keys(originalCraterStationPins) as (keyof typeof originalCraterStationPins)[]){const pin=originalCraterStationPins[id],source=readFileSync('public'+pin.uri),canonical=exactPinnedJson(source,pin.sha256,pin.bytes);assert.throws(()=>exactPinnedJson(Buffer.concat([canonical,Buffer.from('x')]),pin.sha256,pin.bytes),/pin mismatch/);const raw=Uint8Array.from(canonical).buffer,doc=JSON.parse(new TextDecoder().decode(raw)),root=new GraphNode('west');let count=0,removed=0;
 const a=await mountOriginalCraterStation(id,raw,dev,root,{addMeshInstances(x){count+=x.length;},removeMeshInstances(x){removed+=x.length;}});
 const workshop={dayIndex:1,bellows:{pressure:1,stroke:1,heldMs:10000,cast:true,inBand:false},calibration:{angles:[1,1,1],locked:[true,true,true]},scale:{kg:18},sorting:{bins:{stardust:6,scrap:1,rubble:2}},track:{thrown:true}},f={receivedAt:100,domain:'west',workshop};
 assert(a.project(f,'west',100));
 if(doc.nodes)for(const [i,n] of doc.nodes.entries())for(const [key,target]of Object.entries(n.poses??{})){if(key.startsWith('calibrationTargets'))continue;
 const current=a.base.findByName('source-pivot-'+i).getLocalTransform().data;assert(current.every((v,j)=>Math.abs(v-target[j])<2e-5),id+' '+key+'#'+i);}
 assert.equal(a.project(f,'town',101),false);assert.equal(a.project(f,'west',1101),false);assert(a.project(f,'west',999));
 a.dispose();a.dispose();assert.equal(count,removed);assert.equal(root.children.length,0);console.log(id,count,removed,'source transforms / freshness passed');
}dev.destroy();
