import test from 'node:test';
import assert from 'node:assert/strict';
import {BoxGeometry,Color,Group,InstancedMesh,Matrix4,Mesh,MeshLambertMaterial,PerspectiveCamera,Scene,Vector3} from './helpers/town-three-r183';
import {createCraterPropBatches} from '../tools/voxel-tavern/town-blockout/town-r30-crater-perf-prop-batches';
test('surveyed static props preserve each original transform and material, fall back safely',()=>{
 const scene=new Scene(),land=new Group(),root=new Group(),other=new Group();root.name='town-fill-lake-east';other.name='unapproved';
 scene.add(land);land.add(root,other);root.position.set(10,2,-8);
 const g=new BoxGeometry(),mat=new MeshLambertMaterial({color:0xcfe8ec}),otherMat=new MeshLambertMaterial({color:0x884422});
 const leaves=Array.from({length:12},(_,i)=>{const item=new Group();item.rotation.y=i*.13;item.position.set(i*.5,0,-1);root.add(item);const m=new Mesh(g,i%2?otherMat:mat);m.position.y=1;m.scale.set(.2+i*.05,1.5,.7);m.rotation.x=.2;item.add(m);return m;});
 other.add(new Mesh(g,mat));scene.updateMatrixWorld(true);
 const system=createCraterPropBatches(48);system.register([land]);assert.equal(system.pending,1);mat.addEventListener('dispose',()=>{});otherMat.addEventListener('dispose',()=>{});system.warmStep(2,Infinity);assert.equal(system.count,1);
 const p=root.children.find(o=>o.name==='p4-static-prop-instances') as InstancedMesh;assert.ok(p);assert.equal(p.count,12);assert.equal(p.geometry,g);assert.equal((p.material as MeshLambertMaterial).color.getHex(),0xffffff);const tint=new Color();leaves.forEach((leaf,i)=>{p.getColorAt(i,tint);assert.ok(Math.abs(tint.r-leaf.material.color.r)<1e-6&&Math.abs(tint.g-leaf.material.color.g)<1e-6&&Math.abs(tint.b-leaf.material.color.b)<1e-6);});
 const m=new Matrix4();leaves.forEach((leaf,i)=>{p.getMatrixAt(i,m);m.premultiply(p.matrixWorld);assert.ok(m.elements.every((v,k)=>Math.abs(v-leaf.matrixWorld.elements[k])<1e-6));});
 const camera=new PerspectiveCamera(100,1,.1,100);camera.position.set(13,3,0);camera.lookAt(new Vector3(13,3,-9));camera.updateMatrixWorld(true);
 assert.equal(system.begin(camera).savedDraws,11);assert.ok(leaves.every(l=>l.layers.mask===0));assert.equal(p.visible,true);system.restore();assert.ok(leaves.every(l=>l.layers.mask===1));assert.equal(p.visible,false);
 (p.material as MeshLambertMaterial).addEventListener('dispose',()=>{});assert.equal(system.begin(camera).savedDraws,11);system.restore();
 otherMat.emissive.setHex(0x123456);assert.equal(system.begin(camera).savedDraws,0);otherMat.emissive.setHex(0);
 otherMat.color.setHex(0x123456);assert.equal(system.begin(camera).savedDraws,0);otherMat.color.setHex(0x884422);
 leaves[0].parent!.visible=false;assert.equal(system.begin(camera).savedDraws,0);leaves[0].parent!.visible=true;assert.equal(system.begin(camera).savedDraws,11);system.restore();
 g.setDrawRange(0,12);assert.equal(system.begin(camera).savedDraws,0);g.setDrawRange(0,Infinity);assert.equal(system.begin(camera).savedDraws,11);system.restore();
 leaves[0].visible=false;assert.equal(system.begin(camera).savedDraws,0);leaves[0].visible=true;leaves[1].position.y+=1;scene.updateMatrixWorld(true);assert.equal(system.begin(camera).savedDraws,0);
 system.dispose();assert.equal(root.children.length,12);
});

test('retains ready prop proxies across unrelated root replacement and releases departed roots',()=>{
 const scene=new Scene(),land=new Group(),root=new Group(); root.name='town-fill-lake-east'; scene.add(land);land.add(root);
 const geometry=new BoxGeometry(),material=new MeshLambertMaterial();
 for(let i=0;i<3;i++){const m=new Mesh(geometry,material);m.position.x=i;root.add(m);}
 const system=createCraterPropBatches(); const oldLandmark=new Group(),newLandmark=new Group();
 scene.add(oldLandmark);system.register([land,oldLandmark]);system.warmStep(2,Infinity);
 assert.equal(system.count,1);
 const proxy=root.getObjectByName('p4-static-prop-instances') as InstancedMesh;
 let disposed=0;proxy.addEventListener('dispose',()=>disposed++);
 oldLandmark.removeFromParent();scene.add(newLandmark);system.register([land,newLandmark]);
 assert.equal(root.getObjectByName('p4-static-prop-instances'),proxy);
 assert.equal(system.pending,0);assert.equal(disposed,0);
 land.removeFromParent();system.register([newLandmark]);
 assert.equal(system.count,0);assert.equal(disposed,1);assert.equal(proxy.parent,null);
 system.dispose();
});
