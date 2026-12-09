import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import test from 'node:test';
import {originalFixedTerraceFrame} from '../../src/client/engine/world/original-fixed-terrace-frame';
import {SupportIndex} from '../../src/client/engine/physics/support';
import {loadOriginalFrontRidgeConnector} from '../../src/client/engine/world/original-front-ridge-connector';
import {mountC2FrontSeam} from '../../tools/voxel-tavern/town-blockout/town-night-c2-front-seam';
import {emitFixedTerraceFrame} from '../../tools/voxel-tavern/town-blockout/town-fixed-terrace-frame';

test('actual fixed frame stays solid when the centre opens; no visual-derived barriers or floors',async()=>{
 const {chunk,pin,surface}=originalFixedTerraceFrame(),index=new SupportIndex();
 const b=readFileSync('public'+pin.uri);assert.equal(b.length,pin.bytes);assert.equal(createHash('sha256').update(b).digest('hex'),pin.sha256);
 const gltf=JSON.parse(b.subarray(20,20+b.readUInt32LE(12)).toString());
 assert.equal(gltf.meshes.length,1);const primitive=gltf.meshes[0].primitives[0];assert(gltf.accessors[primitive.attributes.COLOR_0]);
 assert.equal(gltf.accessors[primitive.indices].count,228*3);assert.equal(chunk.instances[0].domainId,'mountain');
 const frame:{e:number;n:number;y:number;w:number;d:number;h:number;solid:boolean}[]=[];
 emitFixedTerraceFrame({east:300,north:663.25},(e,n,y,w,d,h,_,solid=false)=>frame.push({e,n,y,w,d,h,solid}));
 assert.equal(frame.length,19);assert.equal(frame.filter(p=>p.solid).length,12);
 const {support,manifest}=await loadOriginalFrontRidgeConnector({fetchBytes:async(uri:string)=>Uint8Array.from(readFileSync('public'+uri.split('?')[0])).buffer});
 const dynamic=mountC2FrontSeam((e,n)=>support.sample(e,n)?.heightH,true);
 const blocked=(e:number,n:number,y=347,r=.27,body=1.8)=>index.bodyBlocked({domainId:'mountain',east:e,north:n,standH:y,radius:r,bodyHeight:body});
 assert(dynamic.plan.supported);
 const release=index.registerSurface(surface);
 try{
   assert(!index.query({domainId:'mountain',east:300,north:663.25,heightH:347,maxDrop:.1}));
   for(const mode of ['closed','open','closed'] as const){
     if(mode==='open')dynamic.open();else dynamic.close();
     assert(blocked(296.2,663.25));assert(blocked(303.8,663.25));
     assert(!blocked(300,663.25));assert.equal(dynamic.blocked(300,663.25,347),mode==='closed');
     assert(!blocked(300,663.25,350.4)); // decorative lintel is not an authored blocker
     assert(!index.bodyBlocked({domainId:'summit',east:296.2,north:663.25,standH:347,radius:.27}));
   }
   // Independent circle-to-authored-box oracle, including capsule boundaries,
   // feet on top, jumping above panels and crouching below upper uprights.
   let n=0,hits=0;
   for(let e=293;e<=307;e+=.25)for(let dn=-3;dn<=3;dn++)for(const y of [346.7,347,348.1,349.1,350.55])for(const r of [.1,.27,.4])for(const h of [1.1,1.8]){
     const north=663.25+dn*.125;
     const expected=frame.some(p=>{if(!p.solid||y+h<=p.y-p.h/2||y>=p.y+p.h/2)return false;
       const u=Math.max(p.e-p.w/2,Math.min(e,p.e+p.w/2)),v=Math.max(p.n-p.d/2,Math.min(north,p.n+p.d/2));const dist=(e-u)**2+(north-v)**2;
       // Exact decimal tangencies can straddle a ULP when subtracting two
       // world coordinates. On those cases use the original operation order.
       if(Math.abs(dist-r*r)<1e-12)return Math.hypot(Math.max(0,Math.abs(e-p.e)-p.w/2),Math.max(0,Math.abs(north-p.n)-p.d/2))<r;
       return dist<r*r;});
     assert.equal(blocked(e,north,y,r,h),expected,JSON.stringify({e,north,y,r,h}));n++;if(expected)hits++;
   }
   assert(hits>0&&hits<n);assert.equal(n,11970);
   const tile=manifest.tiles.find(t=>t.scope.west<=300&&t.scope.east>300&&t.scope.south<=663.25&&t.scope.north>663.25)!;
   const releaseFloor=index.registerSurface(support.createProvider(tile.id,tile.scope));
   try{assert.equal(index.query({domainId:'mountain',east:300,north:663.25,heightH:347,maxDrop:.1})?.topH,347);}
   finally{releaseFloor();}
 }finally{dynamic.dispose();release();}
 assert(!blocked(296.2,663.25));assert.equal(index.diagnostics.analyticSurfaces,0);
});

test('the rear owner matches its original arrival doorway in both directions and never grants a floor',async()=>{
 const {originalRearGateFrame}=await import('../../src/client/engine/world/original-fixed-terrace-frame');
 const {createTownD2R30Ropeway}=await import('../../tools/voxel-tavern/town-blockout/town-d2-r30-ropeway');
 const source=createTownD2R30Ropeway({arrivalHeight:347,controlPointSupports:false});
 const {chunk,pin,surface}=originalRearGateFrame(),index=new SupportIndex(),drop=index.registerSurface(surface);
 try{
  assert.equal(chunk.domainId,'summit');const bytes=readFileSync('public'+pin.uri);
  assert.equal(createHash('sha256').update(bytes).digest('hex'),pin.sha256);assert.equal(bytes.length,pin.bytes);
  const g=JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)).toString());
  assert.equal(g.meshes.length,1);assert.equal(g.accessors[g.meshes[0].primitives[0].indices].count,36*3);
  const b=(e:number,n:number,h:number,r=.27,body=1.8)=>index.bodyBlocked({east:300+e,north:676+n,standH:h,radius:r,bodyHeight:body,domainId:'summit'});
  let n=0,blocked=0,clear=0;
  for(let e=-3.75;e<=3.75;e+=.25)for(let nn=-9;nn<=-4;nn+=.5)for(const h of [346,347,351.9,352,353.175,353.2])for(const radius of [.1,.27,.4]){
    const actual=b(e,nn,h,radius),expected=source.stations.blocked(e,nn,h,radius,1.8);
    assert.equal(actual,expected,JSON.stringify({e,nn,h,radius}));n++;if(actual)blocked++;else clear++;
  }
  assert.equal(n,6138);assert(blocked>0&&clear>0);
  assert(!b(0,-3,347));assert(b(2.5,-3,347));assert(b(0,-3,351.9));
  assert(!index.query({domainId:'summit',east:302.5,north:673,heightH:355,maxDrop:10}));
 }finally{drop();source.dispose();}
 assert.equal(index.diagnostics.analyticSurfaces,0);
});
