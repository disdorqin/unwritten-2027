import assert from 'node:assert/strict';
import {test} from 'node:test';
import {Group,BoxGeometry,Mesh,MeshLambertMaterial,BufferGeometry,LineSegments,LineBasicMaterial,Plane,Vector3,Points,PointsMaterial} from 'three';
import {createA33RearExterior} from '../tools/voxel-tavern/town-blockout/town-a33-rear-presentation';
test('all exterior renderables including guide strokes, particles and shadows obey the same world clipping plane and restore on entry',()=>{
 const root=new Group(),box=new BoxGeometry(),buffer=new BufferGeometry();
 const inherited=new Plane(new Vector3(1,0,0),1000),original=[inherited];
 const meshMaterial=new MeshLambertMaterial({clippingPlanes:original}),lineMaterial=new LineBasicMaterial(),pointMaterial=new PointsMaterial();
 root.add(new Mesh(box,meshMaterial),new LineSegments(buffer,lineMaterial),new Points(buffer,pointMaterial));
 const exterior=createA33RearExterior(root,800);
 try{
  assert.equal(exterior.materials,3);
  exterior.set(true);
  for(const m of [meshMaterial,lineMaterial,pointMaterial]){
   assert.equal(m.clipShadows,true);assert.equal(m.clipIntersection,false);
   const plane=m.clippingPlanes!.at(-1)!;
   assert.ok(plane.distanceToPoint(new Vector3(0,350,-799))<0);
   assert.equal(plane.distanceToPoint(new Vector3(0,350,-800)),0);
   assert.ok(plane.distanceToPoint(new Vector3(0,350,-801))>0);
  }
  assert.equal(meshMaterial.clippingPlanes![0],inherited);
  exterior.set(false);
  assert.equal(meshMaterial.clippingPlanes,original);assert.equal(meshMaterial.clipShadows,false);
  assert.equal(lineMaterial.clippingPlanes,null);assert.equal(pointMaterial.clippingPlanes,null);
  exterior.set(true);exterior.dispose();assert.equal(meshMaterial.clippingPlanes,original);
 }finally{exterior.dispose();box.dispose();buffer.dispose();meshMaterial.dispose();lineMaterial.dispose();pointMaterial.dispose();}
});
