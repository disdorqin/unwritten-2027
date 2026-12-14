import {assertPinned} from '../underground/pinned-file.mjs';
/** D-only consumption proof of C17's committed canonical site composition.
 * No second seam algorithm, no production registry or authority.
 * Verify real D routes/POIs in the unchanged chart and disjoint two-site
 * coverage on each body. C owns the generated ring and exact hit triangles. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {SITES,createSystem,siteWorld,worldToSite,fixedFrame,COMPACT_MODEL,getFlightSite} from '../../../tools/asset-pipeline/import-source/sky-space-core/system.ts';
import {PHYSICAL_PLANETS} from '../../../tools/asset-pipeline/import-source/sky-space-core/physical-expedition.ts';
import {directionToFace} from '../../../tools/asset-pipeline/import-source/sky-space-core/vendor/inertialref/universe/regions.ts';
import {vec3,universeToLocal} from '../../../tools/asset-pipeline/import-source/sky-space-core/vendor/inertialref/spatial/index.ts';
import {verifyRadialMesh,ENVELOPE_SOURCE} from '../../../tools/asset-pipeline/import-source/sky-space-core/planet-envelope.ts';
import {surveyRing} from './d18-ring-route-proof.ts';
import {C_PROFILE} from '../../../tools/asset-pipeline/import-source/sky-space-core/terrain-bridge.ts';
type V=[number,number,number];
const auditCurrent=process.env.UW_D18_PROVIDER_AUDIT==='1',cRoot=resolve(auditCurrent?'.':process.env.UW_C_WORKTREE??'../window-c'),prefix='tools/asset-pipeline/import-source/space-terrain-lab',pinned='ce5bbaa0582bb9775f828cc4fa2f643a7d1d7ff7',sourceTree='7ebefd55975054bbf05f8199fb10f22e32ed120d',dRef='262cf899895266e726eea5d9a34136a9751b0cae';
const root='assets-source/world-v4/',review=root+'review-d6-pre/',read=(p:string)=>JSON.parse(fs.readFileSync(p,'utf8')),sha=(v:Buffer|string)=>createHash('sha256').update(v).digest('hex');
const unit=(v:V)=>v.map(x=>x/Math.hypot(...v)) as V,dist=(a:V,b:V)=>Math.hypot(...a.map((x,i)=>x-b[i]));
const dot=(a:V,b:V)=>a.reduce((s,v,i)=>s+v*b[i],0);
const receipt=read(review+'d18-authored-site-seams-receipt.json'),routeReceipt=read(review+'d12-selected-landing-receipt.json');
// Use immutable Git blobs for cross-machine identity (Windows checkout can
// convert LF to CRLF). Verify checked-out semantic content independently.
function blobs(paths:string[]){
 const raw=execFileSync('git',['cat-file','--batch'],{input:paths.map(p=>dRef+':'+p).join('\n')+'\n',maxBuffer:128*1024*1024});let at=0;
 return paths.map(p=>{const end=raw.indexOf(10,at),h=raw.toString('ascii',at,end).split(' ');assert.equal(h[1],'blob',p);const n=Number(h[2]);assert(Number.isSafeInteger(n));const b=raw.subarray(end+1,end+1+n);at=end+2+n;return b;});
}
function inputFor(s:typeof SITES[number]){
 const dir=root+s.package+'/',ib=fs.readFileSync(dir+'index.json'),index=JSON.parse(ib.toString('utf8')),r=receipt.rows.find((r:any)=>r.candidate===s.id),dr=routeReceipt.rows.find((r:any)=>r.candidateDomain===s.id);
 assertPinned(dir+'index.json',dr.sourceIndexSha256);assertPinned(dir+index.heightGrid.file,dr.gridSha256);
 const grid=new Float32Array(257*257).fill(NaN),refs=[],tiles:Array<{i:any;a:any}>=[];
 for(const name of index.chunks){const ch:{instances:any[];assets:any[]}=read(dir+name);for(const i of ch.instances){if(!i.instanceId.startsWith('terrain-'))continue;const a=ch.assets.find((a:any)=>a.assetId===i.assetId);tiles.push({i,a});}}
 const [canonicalIndex,...canonicalSidecars]=blobs([dir+'index.json',...tiles.map(({a})=>a.collision.uri)]);
 assert.deepEqual(JSON.parse(canonicalIndex.toString('utf8')),index);
 for(let k=0;k<tiles.length;k++){const {i,a}=tiles[k],sb=canonicalSidecars[k],raw=JSON.parse(sb.toString('utf8')),vb=fs.readFileSync('public'+a.visual.lods.find((l:any)=>l.level===0).uri);
  assert.deepEqual(raw,read(a.collision.uri));
  assert.equal(sha(vb),raw.nearSha256);assert.equal(raw.spacingMetres,2);assert.equal(raw.diagonal,'(e,n)->(e+1,n+1)');assert.deepEqual(i.transform.rotation,[0,0,0,1]);assert.deepEqual(i.transform.scale,[1,1,1]);assert.equal(i.transform.position[2],0);
  const [e,n]=i.transform.position;for(let x=0;x<33;x++)for(let y=0;y<33;y++){const q=(e/2+x)*257+n/2+y,z=raw.heightsEN[x][y];if(Number.isFinite(grid[q]))assert.equal(grid[q],z);grid[q]=z;}
  refs.push({id:i.instanceId,visualSha256:sha(vb),supportSha256:sha(sb)});
 }
 assert.equal(refs.length,64);assert(grid.every(Number.isFinite));
 const input={id:s.id,planetId:C_PROFILE[s.planet],sourceRevision:dRef,sourceDigest:sha(JSON.stringify([sha(canonicalIndex),refs,r])),lat:r.lat,lon:r.lon,anchor:r.rigidAnchor as V,east:r.basis.east as V,north:r.basis.north as V,up:r.basis.up as V,grid,size:257,spacing:2,tileRefs:refs};
 const ground=(e:number,n:number)=>{assert(e>=0&&e<=512&&n>=0&&n<=512);const x=Math.min(255,Math.floor(e/2)),y=Math.min(255,Math.floor(n/2)),u=e/2-x,v=n/2-y,a=grid[x*257+y],b=grid[(x+1)*257+y],c=grid[(x+1)*257+y+1],d=grid[x*257+y+1];return u>=v?a+u*(b-a)+v*(c-b):a+v*(d-a)+u*(c-d);};
 return {input,index,dr,ground};
}
test('D18 consume committed C17 composition: unchanged actual authored routes and two-site isolation',async()=>{
 if(auditCurrent){assert.equal(execFileSync('git',['-C',cRoot,'status','--porcelain','--',prefix],{encoding:'utf8'}),'','audit requires committed provider bytes');console.log('D18_PROVIDER_AUDIT_ONLY '+JSON.stringify({reviewed:pinned,actualTree:execFileSync('git',['-C',cRoot,'rev-parse','HEAD:'+prefix],{encoding:'utf8'}).trim(),productionAdmission:false}));}
 else{assert.equal(execFileSync('git',['-C',cRoot,'rev-parse',pinned+':'+prefix],{encoding:'utf8'}).trim(),sourceTree);assert.equal(execFileSync('git',['-C',cRoot,'diff',pinned,'--',prefix],{encoding:'utf8'}),'');}
 const C=await import(pathToFileURL(resolve(cRoot,prefix,'candidate.ts')).href),M=await import(pathToFileURL(resolve(cRoot,prefix,'site-composition.ts')).href);
 const cReceipt=execFileSync('git',['-C',cRoot,'show',pinned+':assets-source/world-v4/research/space-terrain-lab/c17-site-composition-test-receipt.txt'],{encoding:'utf8'});
 const expected=new Map(cReceipt.split(/\r?\n/).filter(l=>l.startsWith('SEAMS ')).map(l=>{const m=l.match(/^SEAMS (\S+) (\{.*\})$/)!;return [m[1],JSON.parse(m[2])];}));
 assert.equal(expected.size,6);
 const rows=[],bodyChecks=[],ringRoutes=[],envelopeRows=[],inputs=SITES.filter(s=>s.kind==='candidate').map(s=>({s,...inputFor(s)}));
 const sites=inputs.map(({s,input})=>({id:s.id,planet:s.planet,entry:s.entry,return:s.return,lat:s.lat,lon:s.lon,bodyFixedAnchorRadius:dot(input.anchor,input.up)}));
 const model={revision:'d18-authored-six-frame-offline-v1',starMu:2e12,starRadius:100000,dockOrbit:2800000,planets:PHYSICAL_PLANETS,sites,physical:{planeY:1600000,cruiseSpeed:6000,approachSpeed:1800,segmentClear:()=>false}};
 const graph=createSystem(model),oldGraph=createSystem();
 assert.throws(()=>createSystem({...COMPACT_MODEL,sites}),/invalid system model/);
 assert.throws(()=>createSystem({...model,sites:[{...sites[0],id:'alien-red-landing'}]}),/invalid system model/);
 assert.throws(()=>createSystem({...model,sites:[{...sites[0],bodyFixedAnchorRadius:NaN}]}),/invalid system model/);
 assert.throws(()=>getFlightSite(graph,'alien-red-landing'));
 assert.equal(getFlightSite(oldGraph,'alien-red-landing').bodyFixedAnchorRadius,undefined);
 for(const body of ['red','garden','silent'] as const){
  const api=await C.createTerrainLab('lab-new-d18-body-'+body,C_PROFILE[body]),comps:Array<typeof inputs[number]&{comp:any}>=[];
  try{
   for(const d of inputs.filter(d=>d.s.planet===body)){const comp=await M.createSiteComposition(api,d.input);comps.push({...d,comp});}
   assert.equal(comps.length,2);
   if(process.env.UW_D19_ENVELOPE==='1'){
    const native=[];
    for(const level of [0,6,12])for(let face=0;face<6;face++){
     const n=2**level,i=Math.floor(n/2),j=Math.floor(n/3),p=api.patch({face,level,i,j},65);
     native.push(verifyRadialMesh(body,p));
    }
    assert.equal(native.length,18);
    for(const {comp,input,s} of comps){
     const ring=verifyRadialMesh(body,comp.mesh);
     const a=read(review+'d19-approach-'+s.id+'.json'),v=a.actualMaxENH,l=a.actualMinENH;
     // All authored geometry lies in this measured actual vertex AABB.
     // Norm is convex, so its maximum over the box occurs at a corner.
     const authoredRadius=Math.max(...[l[0],v[0]].flatMap(e=>[l[1],v[1]].flatMap(n=>[l[2],v[2]].map(h=>Math.hypot(...comp.chartPoint(e,n,h))))));
     assert(authoredRadius<ring.maxAdmittedRadiusM);
     envelopeRows.push({site:s.id,body,ring,authoredRadiusUpperM:authoredRadius,sourceDigest:comp.sourceDigest,meshHash:comp.meshHash});
    }
    console.log('D19_ENVELOPE_NATIVE '+JSON.stringify({body,patches:native.length,vertices:native.reduce((n,r)=>n+r.vertices,0),triangles:native.reduce((n,r)=>n+r.triangles,0),maxVertexRadiusM:Math.max(...native.map(r=>r.maxVertexRadiusM)),maxAdmittedRadiusM:ENVELOPE_SOURCE.radiusM+ENVELOPE_SOURCE.reliefM[body]}));
   }
   const seen=new Set<string>();
   for(const {comp} of comps)for(const r of comp.coverage.coveredRegions){const k=[r.face,r.level,r.i,r.j].join(':');assert(!seen.has(k),'overlapping site selection on same body');seen.add(k);}
   const owns=(c:any,d:V)=>{const f=directionToFace(vec3(...d)),n=2**c.coverage.level,u=(f.u+1)*n/2,v=(f.v+1)*n/2;return f.face===c.coverage.face&&u>=c.coverage.i0&&u<=c.coverage.i1+1&&v>=c.coverage.j0&&v<=c.coverage.j1+1;};
   const states=new Map(comps.map(({comp})=>[comp.key,{selectionKey:comp.key,chartV:true,chartS:true,transitionV:true,transitionS:true,borderReady:comp.coverage.borderRegions,generation:7,expectedGeneration:7}]));
   // Candidate dispatch witness, NOT a new support provider. The future
   // single host must choose exactly one owning selection, deny unready S,
   // and never fall through to the other site's native ground inside a mask.
   const query=(d:V,overrides?:Map<string,any>)=>{const matches=comps.filter(({comp})=>owns(comp,d));assert(matches.length<=1);if(matches.length===0)return;const c=matches[0].comp;return c.sampleReadyGround(d,(overrides??states).get(c.key));};
   for(const {input,index,dr,ground,comp} of comps){
    assert.equal(comp.sourceDigest,expected.get(input.id).sourceDigest);assert.equal(comp.meshHash,expected.get(input.id).meshHash);
    let count=0,maxGround=0,maxRoundtrip=0,maxGraphError=0,maxGraphRoundtrip=0,graphSamples=0,minOffset=Infinity,maxOffset=-Infinity,poiCount=0;
    const check=(p:V)=>{
     const h=ground(p[0],p[1]),w=comp.chartPoint(p[0],p[1],h),direction=unit(w),hit=query(direction);
     assert.equal(hit?.kind,'chart',input.id+' lost authored chart at '+p.join(','));
     assert.equal(hit.key,comp.key);maxGround=Math.max(maxGround,dist(w,hit.bodyFixed));
     const wp=comp.chartPoint(...p),delta=wp.map((x:number,i:number)=>x-input.anchor[i]) as V;
     maxRoundtrip=Math.max(maxRoundtrip,dist(p,[dot(delta,input.east)+64,dot(delta,input.north)+64,dot(delta,input.up)]));
     // Real graph conversion at shared host times, not a duplicate local formula.
     for(const t of [0,100,100000]){const uw=siteWorld(graph,input.id,p,t),actual=universeToLocal(graph.pose(fixedFrame(body),t),uw);
      maxGraphError=Math.max(maxGraphError,dist(wp,[actual.x,actual.y,actual.z]));maxGraphRoundtrip=Math.max(maxGraphRoundtrip,dist(p,worldToSite(graph,input.id,uw,t) as V));graphSamples++;}
     minOffset=Math.min(minOffset,p[2]-h);maxOffset=Math.max(maxOffset,p[2]-h);count++;
    };
    for(const route of index.routes){const p=route.pointsENH as V[];for(let k=1;k<p.length;k++){const a=p[k-1],b=p[k],n=Math.max(1,Math.ceil(dist(a,b)/.5));for(let j=0;j<=n;j++)check(a.map((v,i)=>v+(b[i]-v)*j/n) as V);}}
    for(const poi of index.pois){check(poi.positionENH);poiCount++;}
    const anchors=dr.originalAndCandidateAnchors;
    for(const p of [anchors.newLanding,anchors.newReturnCandidate,anchors.newSurveyStripEnd,dr.facilityEndActualENH])check(p);
    assert(maxGround<.002&&maxRoundtrip<.000001&&maxGraphError<.002&&maxGraphRoundtrip<.002);
    const pad=unit(comp.chartPoint(64,64,ground(64,64)));
    if(process.env.UW_D18_RING_SURVEY==='1'){const route=surveyRing(comp,input);ringRoutes.push(route);console.log('D18_RING '+JSON.stringify(route));}
    assert.equal(query(pad)?.key,comp.key);
    const stale=new Map(states);stale.set(comp.key,{...states.get(comp.key)!,generation:6});assert.equal(query(pad,stale),undefined);
    const missing=new Map(states);missing.set(comp.key,{...states.get(comp.key)!,transitionS:false});assert.equal(query(pad,missing),undefined);
    const other=comps.find(x=>x.comp!==comp)!;assert(!owns(other.comp,pad));
    rows.push({site:input.id,body,sourceDigest:comp.sourceDigest,meshHash:comp.meshHash,routeAndPoiSamples:count,poiCount,maxGroundM:maxGround,maxChartRoundtripM:maxRoundtrip,graphSamples,maxGraphErrorM:maxGraphError,maxGraphRoundtripM:maxGraphRoundtrip,bodyFixedAnchorRadius:getFlightSite(graph,input.id).bodyFixedAnchorRadius,minAuthoredRouteAboveTerrainM:minOffset,maxAuthoredRouteAboveTerrainM:maxOffset,coveredCells:comp.coverage.coveredRegions.length,transitionBytes:comp.mesh.bytes,triangles:comp.metrics.triangles,edgeGapM:comp.metrics.edgeGap,nativeNeighborGapM:comp.metrics.nativeNeighborGap,maxSlopeDegrees:comp.metrics.maxSlopeDegrees,staleDenied:true,missingSDenied:true,oldAnchorsUntouched:true,scope:'terrain below route only; facility/bridge/ship/water/occupancy separate S; no proof of walkable ring'});
   }
   bodyChecks.push({body,sites:comps.map(x=>x.input.id),disjointCoveredCells:seen.size,singleNativeApi:true,wrongSiteRejectedBySelection:true,sourceIdentityMatchesC:true});
  }finally{for(const x of comps)x.comp.dispose();api.dispose();}
 }
 assert.equal(rows.length,6);
 if(process.env.UW_D19_ENVELOPE==='1'){
  assert.equal(envelopeRows.length,6);
  assert.throws(()=>verifyRadialMesh('red',{origin:[517000,0,0],positions:[1,0,0,0,1,0,0,0,1],indices:[0,1,2]}),/outside/);
  assert.throws(()=>verifyRadialMesh('red',{origin:[500000,0,0],positions:[0,0,0,0,1,0,0,0,1],indices:[0,1,3]}),/index/);
  console.log('D19_ENVELOPE '+JSON.stringify({rows:envelopeRows,source:ENVELOPE_SOURCE,overboundRejected:true,invalidIndexRejected:true,admittedGeometryOnly:true,candidateOnly:true,mountAllowed:false}));
 }
 if(process.env.UW_D18_RING_SURVEY==='1'){assert.equal(ringRoutes.length,6);assert(ringRoutes.every(r=>r.route&&r.route.maxRingTriangleSlopeDegrees<=30&&r.route.maxStepM<=.18));assert(ringRoutes.filter(r=>r.steepTriangleCount>0).every(r=>r.steepRejected));}
 console.log('D18_C_COMPOSE '+JSON.stringify({C17:pinned,sourceTree,DSource:dRef,rows,bodyChecks,totalRouteAndPoiSamples:rows.reduce((n,r)=>n+r.routeAndPoiSamples,0),totalGraphSamples:rows.reduce((n,r)=>n+r.graphSamples,0),maxGraphErrorM:Math.max(...rows.map(r=>r.maxGraphErrorM)),singleSixSiteGraph:true,maxGroundM:Math.max(...rows.map(r=>r.maxGroundM)),mountAllowed:false,candidateOnly:true,limits:['local chart terrain underneath existing D route/POI; actual local geometry D12 separate','no production host or water/hull/occupancy proof','steep transition triangles require explicit route/slope gate','same-body dispatch must be exclusive; unready site never falls back to native support']}));
});
