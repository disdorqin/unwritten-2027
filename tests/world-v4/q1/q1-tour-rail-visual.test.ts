import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {GraphNode, Mat4, Vec3, Quat} from 'playcanvas';
import {bindTourRailVisual} from '../../../src/client/engine/world/tour-rail-visual';
import {createTourRailRide} from '../../../src/client/engine/world/tour-rail-ride';
const base=new URL('../../../',import.meta.url);
const meta=JSON.parse(readFileSync(new URL('assets-source/world-v4/legacy/q1/railway/q1-tour-rail.json',base),'utf8'));
function loadGraph(){
  const file=readFileSync(new URL(meta.asset.glb.public,base));
  const gltf=JSON.parse(file.subarray(20,20+file.readUInt32LE(12)).toString());
  const nodes=gltf.nodes.map((o:{name?:string;matrix?:number[]})=>{
    const n=new GraphNode(o.name??'');
    if(o.matrix){const m=new Mat4().set(o.matrix);n.setLocalPosition(m.getTranslation(new Vec3()));n.setLocalRotation(new Quat().setFromMat4(m));}
    return n;
  });
  gltf.nodes.forEach((o:{children?:number[]},i:number)=>o.children?.forEach(j=>nodes[i].addChild(nodes[j])));
  const root=new GraphNode('placed');root.addChild(nodes[gltf.scenes[0].nodes[0]]);
  root.setPosition(...[meta.asset.instance.position[0],meta.asset.instance.position[2],-meta.asset.instance.position[1]] as [number,number,number]);
  return root;
}
test('moves exactly the three independent original car nodes to the shared timeline; no duplicate parked train',()=>{
  const root=loadGraph(), track=root.findByName('tour-train-track-7,3')!, old=Array.from(track.getWorldTransform().data);
  const count=root.find(()=>true).length, sync=bindTourRailVisual(root)!;
  const ride=createTourRailRide(meta.route.samples,meta.stops,meta.route.length,()=>Date.UTC(2026,0,1)+20100);
  assert.ok(sync(ride.vehicles));assert.equal(root.find(()=>true).length,count);assert.deepEqual(Array.from(track.getWorldTransform().data),old);
  const middle=root.findByName('tour-train-under-seat')!.parent!,p=ride.vehicles[1],pos=middle.getPosition();
  assert.ok(Math.hypot(p.east-pos.x,p.north+pos.z,p.height-pos.y)<.001);
  const z=middle.getRotation().transformVector(new Vec3(0,0,1)),cp=Math.cos(p.pitch);
  assert.ok(Math.hypot(z.x-cp*Math.sin(p.yaw),z.y-Math.sin(p.pitch),z.z+cp*Math.cos(p.yaw))<.001);
  assert.equal(sync([]),false);
  assert.equal(bindTourRailVisual(new GraphNode('no train')),undefined);
});
