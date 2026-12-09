import assert from 'node:assert/strict';
import test from 'node:test';
import { type BufferGeometry, type Mesh } from 'three';
import { createTerrainGrid, gridStep, isWater, worldBounds } from '../tools/voxel-tavern/town-blockout/terrain';
import { mountWestCraterRoad } from '../tools/voxel-tavern/town-blockout/town-za22-crater-road';
import { isMirrorLakeIce, mirrorLake, mirrorLakeSignedDistance } from '../src/shared/mirror-lake';

const grid=createTerrainGrid();
const mount=(opts?: {za34DistantPaletteCandidate?:boolean})=>
  mountWestCraterRoad(worldBounds.depth,n=>grid.groundHeightAt(0,n),opts);
const baseline=mount({za34DistantPaletteCandidate:false});
const enhanced=mount();
const locate=(group:typeof baseline.group)=>{
  const surface=group.getObjectByName('meteor-crater-walk-mesh') as Mesh | undefined;
  assert.ok(surface?.isMesh,'B-01 crater original mesh absent');
  return surface.geometry as BufferGeometry;
};

test('ZA34 eleventh round distant crater: explicit rollback preserves old B-01 colors and geometry',()=>{
  const untouched=mount({za34DistantPaletteCandidate:false});
  const before=locate(baseline.group),after=locate(untouched.group);
  assert.equal(before.index?.count,after.index?.count);
  assert.equal(before.getAttribute('position').count,after.getAttribute('position').count);
  assert.equal(baseline.group.userData.za34DistantPaletteAudit,undefined);
  const b=before.getAttribute('color'),c=after.getAttribute('color');
  for(let i=0;i<b.count;i+=103)for(let j=0;j<3;j++)
    assert.equal(b.getComponent(i,j),c.getComponent(i,j));
  for(const [e,n] of [[-120,185],[-170,185],[-120,244],[-77,215]]){
    assert.equal(baseline.heightAt(e,n),untouched.heightAt(e,n));
  }
});

test('ZA34 unified relief is the current authority and keeps the legacy A palette off',()=>{
  const surface=enhanced.group.getObjectByName('meteor-crater-walk-mesh') as Mesh;
  assert.equal(surface.userData.bR30UnifiedRelief,true,'unified B-01 relief expected');
  assert.equal(enhanced.group.userData.za34DistantPaletteEnabled,false);
  assert.equal(enhanced.group.userData.za34DistantPaletteAudit,undefined,
    'the obsolete A five-band audit must not run over unified relief');
  const geo=locate(enhanced.group);
  assert.ok(geo.getAttribute('position').count>1000);
  assert.equal(geo.index?.count,locate(baseline.group).index?.count);
});

test('ZA34 distant crater: outer lip brighter than cinder floor, with real radial relief, not a black ellipse',()=>{
  const geo=locate(enhanced.group);
  const pos=geo.getAttribute('position');
  const col=geo.getAttribute('color');
  const totals={rim:[0,0],floor:[0,0]} as Record<string,number[]>;
  let high=0,low=0,minLum=1,maxLum=0;
  for(let i=0;i<pos.count;i++){
    const radial=Math.hypot(pos.getX(i),pos.getZ(i));
    const lum=.2126*col.getX(i)+.7152*col.getY(i)+.0722*col.getZ(i);
    const kind=radial>56&&radial<59?'rim':radial<17?'floor':undefined;
    if(kind){totals[kind]![0]+=lum;totals[kind]![1]++;}
    high=Math.max(high,pos.getY(i));
    low=Math.min(low,pos.getY(i));
    minLum=Math.min(minLum,lum);
    maxLum=Math.max(maxLum,lum);
  }
  const avg=(k:string)=>totals[k]![0]/totals[k]![1];
  for(const [kind,part] of Object.entries(totals))assert.ok(part[1]>=100,`sample ${kind} insufficient`);
  assert.ok(avg('rim')>avg('floor')*1.9,
    `dark-disc relief: rim ${avg('rim').toFixed(3)}, floor ${avg('floor').toFixed(3)}`);
  assert.ok(avg('floor')>.05,'the cinder floor must not render as a black ellipse');
  assert.ok(high-low>33,`B-01 relief accidentally flattened: ${high-low}`);
  assert.ok(maxLum-minLum>.14,`crater tonal range ${maxLum-minLum} too flat`);
});

test('ZA34 distant crater: same mesh tris/draws and same walking surface and physical crater-height authority',()=>{
  const a=locate(baseline.group),b=locate(enhanced.group);
  assert.equal(a.getAttribute('position').count,b.getAttribute('position').count);
  assert.equal(a.index?.count,b.index?.count);
  const indexA=a.index!,indexB=b.index!;
  for(let i=0;i<indexA.count;i+=79)assert.equal(indexA.getX(i),indexB.getX(i));
  const p=a.getAttribute('position'),q=b.getAttribute('position');
  for(let i=0;i<p.count;i+=47){
    assert.equal(p.getX(i),q.getX(i));
    assert.equal(p.getY(i),q.getY(i));
    assert.equal(p.getZ(i),q.getZ(i));
  }
  for(let n=130;n<=240;n+=10)for(let e=-175;e<=-65;e+=10)
    assert.equal(baseline.heightAt(e,n),enhanced.heightAt(e,n),
      `visual option changed collision at E${e}/N${n}`);
  let aDraws=0,bDraws=0;
  baseline.group.traverse(o=>{if((o as Mesh).isMesh)aDraws++;});
  enhanced.group.traverse(o=>{if((o as Mesh).isMesh)bDraws++;});
  assert.equal(aDraws,bDraws,'a distant palette cannot increase draw calls');
});

test('ZA34 unified relief is the default and an explicit palette candidate cannot duplicate the mesh',()=>{
  const combined=mount({za34DistantPaletteCandidate:true});
  assert.equal(combined.group.userData.za34DistantPaletteEnabled,false);
  assert.equal(combined.group.userData.za34DistantPaletteAudit,undefined);
  const surface=locate(combined.group);
  assert.equal(surface.index?.count,locate(enhanced.group).index?.count);
  // A far-palette change must never mutate the authoritative physical B-01 crater.
  assert.equal(combined.heightAt(-120,185),baseline.heightAt(-120,185));
});

test('mirror-lake blend: render triangles and walk height share the exact grid field',()=>{
  const grid=createTerrainGrid();
  const W=grid.gridWidth,D=grid.gridDepth,step=gridStep,elev=grid.elevation;
  const renderHeight=(east:number,north:number)=>{
    const i=Math.min(Math.floor(east/step),W-2),j=Math.min(Math.floor(north/step),D-2);
    const u=east/step-i,v=north/step-j;
    const a=elev[j*W+i],b=elev[j*W+i+1],c=elev[(j+1)*W+i],d=elev[(j+1)*W+i+1];
    return u+v<=1?a+(b-a)*u+(c-a)*v:d+(c-d)*(1-u)+(b-d)*(1-v);
  };
  let blended=0,ice=0;
  for(let north=132;north<=238;north+=2)for(let east=8;east<=94;east+=2){
    const sd=mirrorLakeSignedDistance(east,north);
    if(sd>=13)continue;
    const surface=grid.surfaces[Math.round(north)*W+Math.round(east)];
    if(surface===1||surface===3||isWater(east,north))continue;
    if(grid.heightAt(east,north)!==grid.groundHeightAt(east,north))continue;
    assert.ok(Math.abs(renderHeight(east,north)-grid.heightAt(east,north))<1e-9,
      `render/walk mismatch at E${east}/N${north}`);
    blended++;
    if(isMirrorLakeIce(east,north)){
      assert.equal(grid.heightAt(east,north),mirrorLake.height,'ice ground must use the lake datum');
      ice++;
    }
  }
  assert.ok(blended>200,`only ${blended} blended samples`);
  assert.ok(ice>50,`only ${ice} ice samples`);
});
