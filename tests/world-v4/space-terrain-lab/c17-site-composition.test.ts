import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {createTerrainLab,protectedLegacyHeight} from '../../../tools/asset-pipeline/import-source/space-terrain-lab/candidate.ts';
import {createSiteComposition,type SiteInput} from '../../../tools/asset-pipeline/import-source/space-terrain-lab/site-composition.ts';
import {directionToFace} from '../../../tools/asset-pipeline/import-source/space-terrain-lab/vendor/inertialref/packages/universe/src/regions.ts';
const REF='262cf899895266e726eea5d9a34136a9751b0cae',BASE='assets-source/world-v4/';
const sha=(b:Buffer)=>createHash('sha256').update(b).digest('hex');
function blobs(paths:string[]){const raw=execFileSync('git',['cat-file','--batch'],{input:paths.map(p=>REF+':'+p).join('\n')+'\n',maxBuffer:128*1024*1024});let at=0;return paths.map(p=>{const end=raw.indexOf(10,at),h=raw.toString('ascii',at,end).split(' ');assert.equal(h[1],'blob',p);const n=Number(h[2]);assert(Number.isSafeInteger(n));const b=raw.subarray(end+1,end+1+n);at=end+2+n;return b;});}
const json=(b:Buffer)=>JSON.parse(b.toString('utf8'));
const receipt=json(blobs([BASE+'review-d6-pre/d18-authored-site-seams-receipt.json'])[0]);
const names=['x01-red-canyon-mining','x02-red-plateau-power','x03-garden-lakeside-ecology','x04-garden-pillar-sanctuary','x05-silent-rift-antenna','x06-silent-crater-archive'];
type V=[number,number,number];
const unit=(p:V)=>p.map(x=>x/Math.hypot(...p)) as V,mid=(a:V,b:V)=>a.map((x,i)=>(x+b[i])/2) as V,dist=(a:V,b:V)=>Math.hypot(...a.map((x,i)=>x-b[i]));
function load(k:number):{input:SiteInput;index:any}{
 const dir=BASE+'alien/'+names[k]+'/',ib=blobs([dir+'index.json'])[0],index=json(ib),row=receipt.rows[k],grid=new Float32Array(257*257).fill(NaN);
 const manifest=blobs(index.chunks.map((p:string)=>dir+p)).map(json);
 const tiles=manifest.flatMap((m:any)=>m.instances.filter((i:any)=>i.instanceId.startsWith('terrain-')).map((i:any)=>({i,a:m.assets.find((a:any)=>a.assetId===i.assetId)})));
 assert.equal(tiles.length,64);
 const sb=blobs(tiles.map((t:any)=>t.a.collision.uri)),vb=blobs(tiles.map((t:any)=>'public'+t.a.visual.lods.find((l:any)=>l.level===0).uri));
 const refs=[];
 for(let k=0;k<64;k++){const {i,a}=tiles[k],s=json(sb[k]),v=vb[k];assert.equal(s.nearSha256,sha(v));assert.equal(s.spacingMetres,2);assert.equal(s.resolution,33);assert.equal(s.diagonal,'(e,n)->(e+1,n+1)');
 const [e,n,h]=i.transform.position;assert.equal(h,0);assert.deepEqual(i.transform.rotation,[0,0,0,1]);assert.deepEqual(i.transform.scale,[1,1,1]);
 for(let x=0;x<33;x++)for(let y=0;y<33;y++){const q=(e/2+x)*257+n/2+y,z=s.heightsEN[x][y];if(Number.isFinite(grid[q]))assert.equal(grid[q],z);grid[q]=z;}
 const jl=v.readUInt32LE(12),j=JSON.parse(v.toString('utf8',20,20+jl)),bin=28+jl,prim=j.meshes[0].primitives[0],pa=j.accessors[prim.attributes.POSITION],ia=j.accessors[prim.indices],po=bin+j.bufferViews[pa.bufferView].byteOffset+(pa.byteOffset??0),io=bin+j.bufferViews[ia.bufferView].byteOffset+(ia.byteOffset??0);
 assert.equal(pa.count,1089);assert.equal(pa.componentType,5126);assert.equal(ia.count,6144);assert.equal(ia.componentType,5125);
 const map=[];for(let t=0;t<pa.count;t++){const x=v.readFloatLE(po+t*12)/2,y=-v.readFloatLE(po+t*12+8)/2,z=v.readFloatLE(po+t*12+4);assert(Number.isInteger(x)&&Number.isInteger(y)&&x>=0&&x<33&&y>=0&&y<33);assert.equal(z,s.heightsEN[x][y]);map.push(x*33+y);}
 assert.equal(new Set(map).size,1089);
 const expected=new Set<string>();for(let x=0;x<32;x++)for(let y=0;y<32;y++){const a=x*33+y,b=a+33,c=b+1,d=a+1;for(const t of [[a,b,c],[a,c,d]])expected.add(t.sort((a,b)=>a-b).join(','));}
 for(let t=0;t<ia.count;t+=3){const key=[0,1,2].map(z=>map[v.readUInt32LE(io+(t+z)*4)]).sort((a,b)=>a-b).join(',');assert(expected.delete(key),i.instanceId+' '+key);}assert.equal(expected.size,0);
 refs.push({id:i.instanceId,visualSha256:sha(v),supportSha256:sha(sb[k])});}
 assert(grid.every(Number.isFinite));const npy=blobs([dir+index.heightGrid.file])[0];assert.equal(sha(npy),index.heightGrid.sha256);assert.equal(npy[6],1);const start=10+npy.readUInt16LE(8);assert.equal(npy.length-start,grid.byteLength);for(let i=0;i<grid.length;i++)assert.equal(npy.readFloatLE(start+i*4),grid[i]);
 const input:SiteInput={id:row.candidate,planetId:(['red-gravel','floating-garden','silent-signal'] as const)[Math.floor(k/2)],sourceRevision:REF,sourceDigest:sha(Buffer.from(JSON.stringify([sha(ib),refs,row]))),lat:row.lat,lon:row.lon,anchor:row.rigidAnchor,east:row.basis.east,north:row.basis.north,up:row.basis.up,grid,size:257,spacing:2,tileRefs:refs};
 return {input,index};
}
for(let k=0;k<6;k++){if(process.env.UW_C17_SITE&&process.env.UW_C17_SITE!==receipt.rows[k].candidate)continue;
 test('actual D chart + native transition '+receipt.rows[k].candidate,async()=>{
 const {input,index}=load(k),api=await createTerrainLab('lab-new-'+input.id,input.planetId);
 try{const s=await createSiteComposition(api,input);console.log('SITE',input.id,JSON.stringify(s.metrics));
 assert.equal(s.metrics.retainedConstructionPatches,0);const state={selectionKey:s.key,chartV:true,chartS:true,transitionV:true,transitionS:true,borderReady:s.coverage.borderRegions,generation:2,expectedGeneration:2};assert.equal(s.readySelection(state),'exclusive-chart-transition');assert.equal(s.readySelection({...state,generation:1}),'native-parent-visual-only');assert.equal(s.readySelection({...state,borderReady:state.borderReady.slice(1)}),'native-parent-visual-only');assert.equal(s.sampleGround(input.up,false),undefined);assert.equal(s.sampleReadyGround(input.up,{...state,selectionKey:'wrong'}),undefined);assert.equal(s.sampleReadyGround(input.up,{...state,transitionS:false}),undefined);assert.equal(s.sampleReadyGround(input.up,state)?.kind,'chart');
 let inner=0,outer=0,centroids=0,chart=0;
 const check=(p:V,hit:ReturnType<typeof s.sampleGround>)=>{assert(hit,'missing hit');return dist(p,hit.bodyFixed);};
 for(let i=0;i<s.inner.length;i++){for(const p of [s.inner[i],mid(s.inner[i],s.inner[(i+1)%s.inner.length])]){const d=unit(p);inner=Math.max(inner,check(p,s.chartHit(d)),check(p,s.transitionHit(d)));}}
 for(let i=0;i<s.outer.length;i++){for(const p of [s.outer[i],mid(s.outer[i],s.outer[(i+1)%s.outer.length])]){const d=unit(p);outer=Math.max(outer,check(p,s.transitionHit(d)));const f=directionToFace({x:d[0],y:d[1],z:d[2]} as any),N=4096,u=(f.u+1)*N/2,v=(f.v+1)*N/2,r={face:f.face,level:12,i:Math.floor(u),j:Math.floor(v)},patch=api.patch(r,65),h=api.surfaceAt(patch,u-r.i,v-r.j,true);assert(h);outer=Math.max(outer,Math.abs(h.height+500000-Math.hypot(...p)));}}
 for(let x=0;x<=256;x+=16)for(let y=0;y<=256;y+=16){const p=s.chartPoint(x*2,y*2,input.grid[x*257+y]),h=s.sampleGround(unit(p),true);assert.equal(h?.kind,'chart');chart=Math.max(chart,check(p,h));}
 let steepRejected=0;const {origin,positions,indices}=s.mesh;const v=(i:number)=>[0,1,2].map(k=>origin[k]+positions[3*i+k]) as V;const edges=new Map<string,number>();
 for(let i=0;i<indices.length;i+=3){const a=indices[i],b=indices[i+1],c=indices[i+2];for(const [p,q] of [[a,b],[b,c],[c,a]]){const key=Math.min(p,q)+'/'+Math.max(p,q);edges.set(key,(edges.get(key)??0)+1);}if(i%99===0){const p=v(a).map((x,j)=>(x+v(b)[j]+v(c)[j])/3) as V,d=unit(p),h=s.sampleGround(d,true);centroids=Math.max(centroids,check(p,h));const slope=Math.acos(Math.min(1,d.reduce((n,x,j)=>n+x*h!.normal[j],0)))*180/Math.PI;const walk=s.sampleReadyGround(d,state,35);if(slope>35){assert.equal(walk,undefined);steepRejected++;}else assert(walk);}}
 assert([...edges.values()].every(n=>n===1||n===2));assert.equal([...edges.values()].filter(n=>n===1).length,s.inner.length+s.outer.length);
 assert(inner<.002&&outer<.002&&chart<.002&&centroids<.002,JSON.stringify({inner,outer,chart,centroids}));
 const {data,transfer}=s.workerData(2),cloned=structuredClone(data,{transfer});assert.equal(cloned.positions.length,positions.length);assert.equal(data.positions.byteLength,0);assert(positions.byteLength>0);
 if(k===0){const repeat=await createSiteComposition(api,input);assert.equal(repeat.key,s.key);assert.equal(repeat.meshHash,s.meshHash);repeat.dispose();assert.throws(()=>repeat.sampleGround(input.up,true),/disposed/);}s.dispose();assert.throws(()=>s.sampleReadyGround(input.up,state),/disposed/);
 console.log('SEAMS',input.id,JSON.stringify({inner,outer,chart,centroids,steepRejected,tiles:64,poiCount:index.pois.length,meshHash:s.meshHash,sourceDigest:s.sourceDigest}));
 }finally{api.dispose();}
 });
}
