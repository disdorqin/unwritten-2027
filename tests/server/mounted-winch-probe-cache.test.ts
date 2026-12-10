import assert from 'node:assert/strict';import test from 'node:test';
import {BoxGeometry,Mesh,MeshBasicMaterial,Raycaster,Vector3} from 'three';
import {cacheMountedWinchRays} from '../../tools/voxel-tavern/town-blockout/mounted-winch-probe-cache';
test('only identical immutable ground ray hits survive; body/cover, transform, footprint and geometry remain live',()=>{
 const mesh=new Mesh(new BoxGeometry(2,.2,2),new MeshBasicMaterial());let legal=true,throwNext=false,calls=0;
 const check=(x:number)=>{calls++;if(throwNext)throw Error('owner lost');if(!legal)return false;return new Raycaster(new Vector3(x,1,0),new Vector3(0,-1,0),0,2).intersectObject(mesh,false).length>0;};
 const src=mesh.raycast,fast=cacheMountedWinchRays(mesh,check);for(const x of [0,0,1-.000001,1+.000001])assert.equal(fast(x),check(x));
 legal=false;assert(!fast(0));legal=true;mesh.position.x=7;mesh.updateMatrixWorld();assert(!fast(0));assert(fast(7));
 mesh.geometry.setDrawRange(0,0);assert(!fast(7));mesh.geometry.setDrawRange(0,Infinity);assert(fast(7));
 mesh.geometry.translate(12,0,0);assert(!fast(7));assert(fast(19));
 throwNext=true;assert.throws(()=>fast(19),/owner lost/);assert.equal(mesh.raycast,src);assert(!Object.hasOwn(mesh,'raycast'));assert(calls>=12);
});
