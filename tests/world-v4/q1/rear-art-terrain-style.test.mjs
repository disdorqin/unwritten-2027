import assert from 'node:assert/strict';
import test from 'node:test';
import { tsImport } from 'tsx/esm/api';
import { Group, Mesh, BoxGeometry, MeshLambertMaterial } from 'three';

const { applyRearTerrainStyle,rearTerrainColor }=await tsImport('../../../tools/asset-pipeline/export-legacy/q1/rear-art-terrain-style.ts',import.meta.url);
const { createA31PublicSummitRoute }=await tsImport('../../../tools/voxel-tavern/town-blockout/town-a31-public-summit.ts',import.meta.url);
const { Scene }=await import('three');

test('actual cut four-sector source terrain color delta preserves source positions, normals, top triangles and walking support',async()=>{
  const scene=new Scene(),skyline=new Group();scene.add(skyline);
  const route=createA31PublicSummitRoute({town:scene,skyline,now:()=>0,yieldFrame:async()=>{}});
  let style;
  try{
    assert.equal(await route.prepare(),true);
    const owner=scene.getObjectByName('town-d2-r30-production');
    const samplePoints=[[300,669],[300,700],[350,1200],[0,1100],[600,1400]];
    const before=samplePoints.map(([e,n])=>({h:route.surveyedSupport(e,n),blocked:route.surveyedBlocked(e,n,route.surveyedSupport(e,n)??347)}));
    const roadGeometry=new Map();owner.traverse(o=>{if(o.isMesh&&!o.name.startsWith('town-d2-r30-top-')&&o.name!=='town-d2-r30-closed-perimeter'&&o.name!=='main-summit-paint')roadGeometry.set(o,o.geometry);});
    style=applyRearTerrainStyle(owner);
    assert(style.changes.some(c=>c.mesh.name==='main-summit-paint'),'visible high-alpha original paint overlay must receive the same style');
    assert(style.stats.surfaceMeshes>50);assert(style.stats.recoloredVertices>10000);assert(style.stats.removedPerimeterTriangles>0);
    for(const change of style.changes){
      assert.notEqual(change.original,change.styled);
      assert.deepEqual(change.styled.attributes.position.array,change.original.attributes.position.array);
      assert.deepEqual(change.styled.attributes.normal.array,change.original.attributes.normal.array);
      if(change.kind==='surface'){
        assert.deepEqual(change.styled.index.array,change.original.index.array);
        if(change.original.attributes.color.itemSize===4)for(let i=0;i<change.original.attributes.color.count;i++)assert.equal(change.styled.attributes.color.getW(i),change.original.attributes.color.getW(i));
      }
      else assert.equal(change.styled.index.count,0);
    }
    for(const [mesh,geometry]of roadGeometry)assert.equal(mesh.geometry,geometry,'roads, cuts, buildings and props outside exact selector retain their geometry');
    assert.deepEqual(samplePoints.map(([e,n])=>({h:route.surveyedSupport(e,n),blocked:route.surveyedBlocked(e,n,route.surveyedSupport(e,n)??347)})),before);
    assert.throws(()=>applyRearTerrainStyle(owner),/unstyled/);
    const changes=[...style.changes];style.dispose();style.dispose();
    for(const c of changes)assert.equal(c.mesh.geometry,c.original);
  }finally{style?.dispose();route.dispose();}
});

test('continuous palette varies by aspect/terrain location without a hard altitude ring',()=>{
  const a=rearTerrainColor(10,600,500,0,1,0),b=rearTerrainColor(10,600,500.001,0,1,0);
  assert(Math.abs(a.r-b.r)+Math.abs(a.g-b.g)+Math.abs(a.b-b.b)<.001);
  const distant=rearTerrainColor(400,900,500,0,1,0);
  assert(Math.abs(a.r-distant.r)+Math.abs(a.g-distant.g)+Math.abs(a.b-distant.b)>.01);
  assert.throws(()=>rearTerrainColor(NaN,0,500,0,1,0),/Finite/);
});

test('a foreign owner or a misidentified interior wall fails closed',()=>{
  assert.throws(()=>applyRearTerrainStyle(new Group()),/owner/);
  const owner=new Group();owner.name='town-d2-r30-production';const assembly=new Group();assembly.name='town-d2-r30-assembly';owner.add(assembly);
  const massif=new Group();massif.name='town-d2-r30-massif';assembly.add(massif);
  const top=new Mesh(new BoxGeometry(),new MeshLambertMaterial());top.name='town-d2-r30-top-fixture';massif.add(top);
  const wall=new Mesh(new BoxGeometry(),new MeshLambertMaterial());wall.name='town-d2-r30-closed-perimeter';massif.add(wall);
  const before=top.geometry;assert.throws(()=>applyRearTerrainStyle(owner),/interior/);assert.equal(top.geometry,before);
  top.geometry.dispose();top.material.dispose();wall.geometry.dispose();wall.material.dispose();
});
