/** Survey exact C17 terrain against each of the six frozen D authored
 * landing charts at its existing candidate lat/lon. A rigid pose aligned
 * at the pad is only a hypothesis; do not register it or cut original clip.
 * Real residuals determine whether a direct seam is viable. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {execFileSync} from 'node:child_process';
import {bindTerrain,C_PROFILE} from '../../../tools/asset-pipeline/import-source/sky-space-core/terrain-bridge.ts';
import {SITES} from '../../../tools/asset-pipeline/import-source/sky-space-core/system.ts';
import {Vec,Quaternion as Q,vec3} from '../../../tools/asset-pipeline/import-source/sky-space-core/vendor/inertialref/spatial/index.ts';
import type {Vec3} from '../../../tools/asset-pipeline/import-source/sky-space-core/vendor/inertialref/spatial/index.ts';
const auditCurrent=process.env.UW_D18_PROVIDER_AUDIT==='1',cRoot=resolve(auditCurrent?'.':process.env.UW_C_WORKTREE??'../window-c'),prefix='tools/asset-pipeline/import-source/space-terrain-lab',pinned='c4e5c1a457c64010522d5ff2e8efeb2a09562bec';
const root='assets-source/world-v4/',read=(p:string)=>JSON.parse(fs.readFileSync(p,'utf8'));
test('D18 six authored charts versus real C17 spherical boundary: no implicit height overwrite',async()=>{
if(auditCurrent){assert.equal(execFileSync('git',['-C',cRoot,'status','--porcelain','--',prefix],{encoding:'utf8'}),'','audit requires committed provider bytes');console.log('D18_PROVIDER_AUDIT_ONLY '+JSON.stringify({reviewed:pinned,actualTree:execFileSync('git',['-C',cRoot,'rev-parse','HEAD:'+prefix],{encoding:'utf8'}).trim(),productionAdmission:false}));}
else assert.equal(execFileSync('git',['-C',cRoot,'diff',pinned,'--',prefix],{encoding:'utf8'}),'');
 const C=await import(pathToFileURL(resolve(cRoot,prefix,'candidate.ts')).href);
 const rows=[];
 for(const s of SITES.filter(s=>s.kind==='candidate')){
  const b=s.planet,idx=read(root+s.package+'/index.json'),api=await C.createTerrainLab('lab-new-d18-seam-'+s.id,C_PROFILE[b]),bridge=bindTerrain(b,api,500000);
  try{
   const grid=Array.from({length:257},()=>Array<number>(257).fill(NaN));
   for(const name of idx.chunks){const ch=read(root+s.package+'/'+name);for(const i of ch.instances){if(!i.instanceId.startsWith('terrain-'))continue;const [,e,n]=i.instanceId.split('-').map(Number),a=ch.assets.find((x:any)=>x.assetId===i.assetId),raw=read(a.collision.uri);for(let j=0;j<=32;j++)for(let k=0;k<=32;k++){const x=e*32+j,y=n*32+k,z=raw.heightsEN[j][k];if(Number.isFinite(grid[x][y]))assert.equal(grid[x][y],z);grid[x][y]=z;}}}
   assert(grid.every(row=>row.every(Number.isFinite)));
   const ground=(e:number,n:number)=>{const x=Math.min(255,Math.floor(e/2)),y=Math.min(255,Math.floor(n/2)),u=e/2-x,v=n/2-y,a=grid[x][y],b=grid[x+1][y],c=grid[x+1][y+1],d=grid[x][y+1];return u>=v?a+u*(b-a)+v*(c-b):a+v*(d-a)+u*(c-d);};
   const d=vec3(Math.cos(s.lat)*Math.cos(s.lon),Math.sin(s.lat),Math.cos(s.lat)*Math.sin(s.lon));
   const native=bridge.sample(d,12,true)!;assert(native);
   const east=Q.rotate(native.orientation,Vec.UNIT_X),north=Vec.negate(Q.rotate(native.orientation,Vec.UNIT_Z)),up=d;
   const padH=idx.landingCandidateENH[2];const anchor=Vec.sub(native.bodyFixed,Vec.scale(up,padH));
   const world=(e:number,n:number,h:number)=>Vec.add(anchor,Vec.add(Vec.scale(east,e-64),Vec.add(Vec.scale(north,n-64),Vec.scale(up,h))));
   let maxRoundtrip=0,above=0,below=0;const residuals:number[]=[],edge=[];
   const probe=(e:number,n:number,h:number)=>{
    const w=world(e,n,h),rel=Vec.sub(w,anchor);
    maxRoundtrip=Math.max(maxRoundtrip,Math.abs(Vec.dot(rel,east)+64-e),Math.abs(Vec.dot(rel,north)+64-n),Math.abs(Vec.dot(rel,up)-h));
    const hit=bridge.sample(Vec.normalize(w),12,true);assert(hit);
    const residual=Vec.length(w)-Vec.length(hit.bodyFixed);
    assert(Number.isFinite(residual));return {e,n,h,residual,nativeRadialHeight:hit.radialHeight,patchKey:hit.patchKey};
   };
   for(let k=0;k<=512;k+=8)for(const [e,n] of [[k,0],[k,512],...(k!==0&&k!==512?[[0,k],[512,k]]:[])]){const q=probe(e,n,ground(e,n));edge.push(q);residuals.push(q.residual);if(q.residual>.22)above++;if(q.residual<-.22)below++;}
   const pois=idx.pois.map((p:any)=>({id:p.id,...probe(...(p.positionENH as [number,number,number]))}));
   const pad=probe(64,64,padH),strip=probe(80,64,ground(80,64));assert(Math.abs(pad.residual)<1e-5);assert(maxRoundtrip<1e-6);
   const min=Math.min(...residuals),max=Math.max(...residuals);
   const directSeamAllowed=Math.max(Math.abs(min),Math.abs(max))<=.22;
   // A constant vertical offset is not the native terrain: the measured
   // residual range is only a diagnostic, no geometry replacement allowed.
   rows.push({candidate:s.id,body:b,lat:s.lat,lon:s.lon,padNativeRadialHeight:native.radialHeight,padSlopeRadians:native.slopeRadians,rigidAnchor:[anchor.x,anchor.y,anchor.z],basis:{east:[east.x,east.y,east.z],north:[north.x,north.y,north.z],up:[up.x,up.y,up.z]},edgeSamples:edge.length,minResidualM:min,maxResidualM:max,above22cm:above,below22cm:below,rangeM:max-min,pad,strip,pois,maxRoundtripM:maxRoundtrip,directSeamAllowed,approved:false,required:'C-owned canonical patch composition, exclusive S/V replacement and real seam tests; no independent competing terrain'});
  }finally{bridge.dispose();}
 }
 assert.equal(rows.length,6);assert(rows.some(r=>!r.directSeamAllowed));
 console.log('D18_SITE_SEAMS '+JSON.stringify({C17:pinned,sourceTree:'1750865548632ac679adbfe55ab39a49682f321c',radiusM:500000,rows,candidateOnly:true,mountAllowed:false,scope:'exact native C17 hit triangles at candidate lat/lon versus actual authored 512m height grid; rigid hypothesis only, no site replacement or authority'}));
});
