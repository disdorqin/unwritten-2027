/** Fixed D R6 source identity review; no D state/selection changes. */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {test} from 'node:test';
import {SupportIndex} from '../../src/client/engine/physics/support';
import {SupportResourceRegistry} from '../../src/client/engine/physics/support-resource-registry';
const root=fileURLToPath(new URL('../..',import.meta.url)),review='assets-source/world-v4/review-d6-pre/';
const sha=(b:Buffer|string)=>createHash('sha256').update(b).digest('hex');
const bytes=(file:string,hash?:string)=>{const b=readFileSync(resolve(root,file));if(hash){const raw=sha(b);assert.equal(raw===hash||!file.endsWith('.json')?raw:sha(b.toString('utf8').replace(/\r?\n/g,'\r\n')),hash,file);}return b};
const json=(file:string,hash?:string)=>JSON.parse(bytes(file,hash).toString('utf8'));
type V=[number,number,number];
test('D fixed 59 BSP assets independently accounted and current providers exercised',()=>{
 const packets=['0-20','20-40','40-59'].map(s=>json(review+'r6-provider-bsp-'+s+'.json'));
 const assets=packets.flatMap(p=>p.assets);
 const source=packets[0].bspSharedSource;
 const registry=json(review+'registry-candidate.json',packets[0].sourceRegistrySha256);
 assert.equal(assets.length,59);assert.equal(new Set(assets.map(a=>a.assetId)).size,59);
 for(const p of packets){assert.equal(p.mountAllowed,false);assert.equal(p.candidateOnly,true);assert.deepEqual(p.bspSharedSource,source);assert.equal(p.sourceRegistrySha256,packets[0].sourceRegistrySha256)}
 for(const file of Object.values(source.files) as {path:string;sha256:string}[])bytes(file.path,file.sha256);
 const collision=json(source.files.planes.path),cells=json(source.files.supportCells.path);
 const cellMap=new Map<string,any>(cells.cells.map((c:any)=>[c.cell.join(','),c]));
 const worldBrushes=new Map<number,any>(collision.models.find((m:any)=>m.model===0).brushes.map((b:any)=>[b.brush,b]));
 const assembly=source.outerAssemblyTransform as {translationENH:V;yawRadians:number};
 assert.equal(assembly.yawRadians,0);assert.deepEqual(assembly.translationENH,[425,320,0]);
 const rows:any[]=[];let samples=0,positive=0,leases=0,doorFrames=0;
 const domainId='candidate-weiyang-tremor';
 // Independent vertical-line/halfspace intersection oracle. Only world
 // SOLID contents are eligible; no visual bounding boxes supply support.
 function expectedTop(brushIds:number[],e:number,n:number,lo:number,hi:number){
  let result=-Infinity;
  for(const id of brushIds){
   const brush=worldBrushes.get(id);assert.ok(brush);
   if(!(brush.contents&1))continue;
   let bottom=-Infinity,top=Infinity,possible=true;
   for(const index of brush.planes){
    const [nx,ny,nh,d]=collision.planes[index],remaining=d-nx*e-ny*n;
    if(Math.abs(nh)<1e-7){if(remaining< -1e-5){possible=false;break}}
    else if(nh>0)top=Math.min(top,remaining/nh);else bottom=Math.max(bottom,remaining/nh);
   }
   if(possible&&Number.isFinite(top)&&bottom<=top+1e-5&&top>=lo-1e-5&&top<=hi+1e-5)result=Math.max(result,top);
  }
  return Number.isFinite(result)?result:null;
 }
 for(const a of assets){
  const side=json(a.source,a.sourceSha256);bytes('public'+a.geometry.uri,a.geometry.sha256);
  assert.equal(a.mountAllowed,false);assert.equal(a.candidateOnly,true);
  const places=Object.entries(registry.placements).filter(([,p]:[string,any])=>p.assetId===a.assetId) as [string,any][];
  assert.equal(places.length,a.placementCount);assert.equal(places.length,1);
  const [instanceId,p]=places[0];
  assert.deepEqual(p.compiledTransform.position,p.sourceTransform.position.map((v:number,i:number)=>v+assembly.translationENH[i]));
  assert.deepEqual(p.compiledTransform.rotation,[0,0,0,1]);assert.deepEqual(p.compiledTransform.scale,[1,1,1]);
  const support=new SupportIndex(),reg=new SupportResourceRegistry(support,async()=>{throw Error('unexpected visual/sidecar fetch')},0);
  const spec={assetId:a.assetId,revision:a.sourceSha256,uri:a.geometry.uri,domainId,chunkId:p.sourceChunk,instanceId,assembly};
  const input=a.brushInput;
  if(a.kind==='source-bsp-cell'){
   assert.deepEqual(side.supportCells,input.sourceCells);
   const unique=[...new Set<number>(input.sourceCells.flatMap((cell:V)=>cellMap.get(cell.join(',')).brushIds))].sort((x,y)=>x-y);
   assert.equal(unique.length,input.uniqueBrushCount);assert.equal(sha(JSON.stringify(unique)),input.brushIdDigest);
   let hits=0,checks=0;
   try{
    for(const cell of input.sourceCells as V[]){reg.acquireSourceBspCell({...spec,cell},{collision,cells});leases++}
    for(const cell of input.sourceCells as V[]){
     const size=cells.cellSizeENH,lo=cell[2]*size[2],hi=lo+size[2];
     for(const [u,v] of [[.25,.25],[.5,.5],[.75,.75]]){
      const e=(cell[0]+u)*size[0],n=(cell[1]+v)*size[1],expected=expectedTop(cellMap.get(cell.join(',')).brushIds,e,n,lo,hi);
      const q={east:e+425,north:n+320,heightH:hi+1e-6,maxDrop:size[2]-1e-4,domainId};
      const hit=support.query(q);
      // The lower boundary is excluded so neighbouring vertical cells do
      // not contribute a floor outside the selected cell band.
      if(expected!==null&&expected>lo+.001){assert.ok(hit,a.assetId+' expected '+expected);assert.ok(Math.abs(hit.topH-expected)<1e-4,a.assetId+' top mismatch');hits++}
      else assert.equal(hit,null,a.assetId+' unexpected top');
      assert.equal(support.query({...q,domainId:'wrong-domain'}),null);checks++;
     }
    }
    assert.equal(reg.activeLeaseCount,input.sourceCells.length);
   }finally{assert.equal(reg.releaseDomain(domainId),input.sourceCells.length)}
   samples+=checks;positive+=hits;rows.push({assetId:a.assetId,kind:a.kind,status:'exact-cell-provider',checks,hits,cells:input.sourceCells.length});
  }else{
   const model=collision.models.find((m:any)=>m.model===input.model);assert.ok(model);
   assert.deepEqual(model.brushes.map((b:any)=>b.brush).sort((x:number,y:number)=>x-y),[...input.brushIds].sort((x:number,y:number)=>x-y));
   const motion=input.motionRecord;
   // Three lifts have no reviewed closed/open authority contract. Their
   // source geometry is accounted for, but no synthetic path is invented.
   if(!motion?.openOffsetENH){rows.push({assetId:a.assetId,kind:a.kind,status:'hold-motion-contract',model:input.model});continue}
   assert.deepEqual(motion.closedPlacementENH,p.sourceTransform.position);
   const open=motion.openOffsetENH as V,closed=[0,0,0] as V;
   const lease=reg.acquireSourceBspModel({...spec,modelId:input.model,brushIds:input.brushIds,closedOffsetENH:closed,openOffsetENH:open},{collision});leases++;
   const center=motion.closedBounds.min.map((v:number,i:number)=>(v+motion.closedBounds.max[i])/2) as V;
   const blocked=(offset:V)=>support.bodyBlocked({east:center[0]+425+offset[0],north:center[1]+320+offset[1],standH:center[2]+offset[2]-.05,bodyHeight:.1,radius:.01,domainId});
   try{
    assert.equal(blocked(closed),true,a.assetId+' closed center');
    for(let i=0;i<=16;i++){const off=open.map(v=>v*i/16) as V;lease.setMotionOffsetFromAuthority(off);assert.equal(blocked(off),true,a.assetId+' moving center');doorFrames++}
    assert.equal(blocked(closed),false,a.assetId+' stale closed pose');
    assert.throws(()=>lease.setMotionOffsetFromAuthority([1e6,0,0]),/outside authored/);
    lease.setMotionOffsetFromAuthority(closed);assert.equal(blocked(closed),true);
    assert.equal(support.query({east:center[0]+425,north:center[1]+320,heightH:center[2]+10,maxDrop:20,domainId}),null,'door must not grant walkable support');
   }finally{assert.equal(lease.release(),true)}
   rows.push({assetId:a.assetId,kind:a.kind,status:'exact-motion-provider',model:input.model,checks:17});
  }
  assert.equal(support.diagnostics.analyticSurfaces,0);assert.equal(support.size,0);assert.equal(reg.activeLeaseCount,0);assert.equal(reg.cacheDiagnostics.bspSources,0);
 }
 assert.equal(rows.filter(r=>r.status==='exact-cell-provider').length,40);
 assert.equal(rows.filter(r=>r.status==='exact-motion-provider').length,16);
 assert.equal(rows.filter(r=>r.status==='hold-motion-contract').length,3);
 console.log('C_D_BSP_COVERAGE '+JSON.stringify({rows,assets:rows.length,providerPass:56,holds:3,leases,samples,positive,doorFrames,authority:'none'}));
});
