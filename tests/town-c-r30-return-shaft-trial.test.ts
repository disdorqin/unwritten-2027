import test from 'node:test';
import assert from 'node:assert/strict';
import {Group,Mesh,Raycaster,Vector3} from 'three';
import {createTerrainGrid,worldBounds} from '../tools/voxel-tavern/town-blockout/terrain';
import {mountWestCraterRoad} from '../tools/voxel-tavern/town-blockout/town-za22-crater-road';
import {ar30SurfacePort} from '../tools/voxel-tavern/town-blockout/town-a-r30-surface-port';
import {buildCraterRailExtension} from '../tools/voxel-tavern/town-blockout/town-crater-rail-extension';
import {mountUndergroundDomainHost} from '../tools/voxel-tavern/town-blockout/underground-domain-host';
import {mountR30ReturnShaftTrial} from '../tools/voxel-tavern/town-blockout/town-c-r30-return-shaft-trial';
import {r30ReturnRelocationCandidate as plan} from '../tools/voxel-tavern/town-blockout/town-c-r30-return-relocation-candidate';
import {r30ReturnBayFloor} from '../src/shared/town-c-r30-return-bay';
test('actual B/C return trial joins original rock and crater mesh with a real continuous cage bore, without mutating production',()=>{
 const grid=createTerrainGrid(),port=ar30SurfacePort(),road=mountWestCraterRoad(worldBounds.depth,n=>grid.groundHeightAt(0,n),{unifiedStory:port.story});
 const rail=buildCraterRailExtension(grid,road),assembly=port.attach(road,rail),parent=new Group();
 const host=mountUndergroundDomainHost({parent,road});assert.equal(host.kind,'ready');if(host.kind!=='ready')assert.fail();
 const originalGround=road.group.getObjectByName('meteor-crater-walk-mesh') as Mesh,rock=host.mounted.group.getObjectByName('underground-mine-rock') as Mesh;
 const sourceGround=originalGround.geometry,sourceRock=rock.geometry,boxes=road.group.userData.colliders;
 const t=mountR30ReturnShaftTrial({road,mineRock:rock});
 try{
  assert.equal(t.productionReady,false);assert.equal(t.root.parent,null);assert.ok(t.span>65&&t.span<66);
  assert.ok(Math.abs(t.surfaceCut.removed-4.84)<.002);assert.ok(Math.abs(t.mineCut.removed-11.2)<.001);
  t.root.updateMatrixWorld(true);
  const axis=t.top.survey.axis,bottom=t.room.survey.world;
  const fromLocal=(x:number,y:number,z:number)=>new Vector3(x,y,z).applyMatrix4(t.shaft.matrixWorld);
  for(const x of [-.85,0,.85])for(const z of [-.85,0,.85]){
   const top=fromLocal(x,t.span+1,z),down=new Vector3(0,-1,0);
   assert.equal(new Raycaster(top,down,0,2).intersectObject(t.ground).length,0,'cut surface aperture');
   assert.ok(new Raycaster(top,down,0,2).intersectObject(originalGround).length,'original remains uncut');
   const from=fromLocal(x,2.5,z);
   assert.equal(new Raycaster(from,new Vector3(0,1,0),0,t.span-2).intersectObject(t.room.shell).length,0,'receiving roof aperture');
   assert.equal(new Raycaster(from,new Vector3(0,1,0),0,t.span-2).intersectObject(t.bore).length,0,'bore free interior');
  }
  let steps=0;
  // From old gallery into relocated chamber. No source face left across
  // the approved seam; only the actual retained old floor and new tunnel.
  const route=[[0,15.8],...plan.path] as readonly (readonly [number,number])[];
  for(let j=1;j<route.length;j++){
   const a=route[j-1]!,b=route[j]!,count=Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/.08);
   for(let i=0;i<=count;i++){
    const x=a[0]+(b[0]-a[0])*i/count,z=a[1]+(b[1]-a[1])*i/count;
    const p=host.mounted.toWorld([x,r30ReturnBayFloor(z),z])!;
    const ray=new Raycaster(new Vector3(p.east,p.height+.2,-p.north),new Vector3(0,-1,0),0,.4);
    const h=ray.intersectObjects([t.mine,t.room.shell,host.mounted.group.getObjectByName('underground-mine-rail')!])[0];
    assert.ok(h&&Math.abs(h.point.y-p.height)<.002,'joined actual floor '+x+'/'+z);
    if(x<-2.27)assert.ok(t.room.passageAt(x,z),'joined corridor capsule '+x+'/'+z);
    steps++;
   }
  }
  const a=host.mounted.toWorld([-6.5,r30ReturnBayFloor(15.8)+1,15.8])!,b=host.mounted.toWorld([-7.5,r30ReturnBayFloor(15.8)+1,15.8])!;
  const ray=new Raycaster(new Vector3(a.east,a.height,-a.north),new Vector3(b.east-a.east,b.height-a.height,-b.north+a.north).normalize(),0,1);
  assert.ok(ray.intersectObject(rock).length,'original wall still closed');assert.equal(ray.intersectObjects([t.mine,t.room.shell]).length,0,'real joined doorway');
  for(const direction of ['up','down'] as const){
   let last:number|undefined;
   for(let k=0;k<=250;k++){
    const p=t.present(direction,k/250);t.root.updateMatrixWorld(true);
    assert.ok(last===undefined||(direction==='up'?p.height>=last:p.height<=last));
    assert.ok(t.guard.visible||Math.abs(p.height-axis.height)<.025);
    assert.ok(!t.hatch.visible||p.height+2.28<axis.height);
    const ray=new Raycaster(new Vector3(axis.east,p.height+.18,-axis.north),new Vector3(0,-1,0),0,.35);
    const hit=ray.intersectObject(t.deck)[0];assert.ok(hit&&Math.abs(hit.point.y-p.height)<.001,'physical deck follows clock');
    last=p.height;
   }
   assert.ok(Math.abs(last!-(direction==='up'?axis.height:bottom.height))<.001);
  }
  assert.equal(originalGround.geometry,sourceGround);assert.equal(rock.geometry,sourceRock);assert.equal(road.group.userData.colliders,boxes);
  console.log('return trial',JSON.stringify({span:t.span,steps,removedSurface:t.surfaceCut.removed,removedWall:t.mineCut.removed,rideSamples:502}));
 }finally{t.dispose();host.mounted.dispose();assembly.dispose();}
});
