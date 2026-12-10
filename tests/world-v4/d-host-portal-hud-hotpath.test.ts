import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {Entity,type Application} from 'playcanvas';
import {DomainLoader,type CompiledRegistry} from '../../src/client/engine/world/domain-loader';
import {ChunkStreamPlanner} from '../../src/client/engine/world/streaming';
import {SupportIndex} from '../../src/client/engine/physics/support';
import {createPortalHudLookup,findReadyDomainPortal,type DomainPortalBinding} from '../../src/client/engine/world/domain-portal-transfer';
test('HUD reads fixed metadata only; current readiness, ambiguity and diagnostic updates remain live',()=>{
 const portal:DomainPortalBinding={portalId:'a',fromDomain:'town',toDomain:'sky',radius:1,sourceAnchor:{east:10,north:20,height:30},targetFoot:{east:1,north:2,height:3}};
 const data=[portal];let reads=0,allowed=false;
 const read=()=>{reads++;return structuredClone(data)};
 const fixed=createPortalHudLookup(read,new Set(['town']));
 const current=()=>findReadyDomainPortal(fixed('town'),'town',()=>allowed);
 assert.equal(reads,1);assert.equal(current(),undefined);allowed=true;assert.deepEqual(current(),portal);
 allowed=false;assert.equal(current(),undefined);assert.equal(reads,1);
 assert.throws(()=>{fixed('town')[0]!.sourceAnchor.east=99},TypeError);
 assert.equal(data[0]!.sourceAnchor.east,10);
 const live=createPortalHudLookup(read);
 assert.equal(live('town').length,1);data.push({...portal,portalId:'b'});
 assert.equal(live('town').length,2);assert.equal(findReadyDomainPortal(live('town'),'town',()=>true),undefined);
 // No cache applied outside the original fixed registry's domain set.
 assert.equal(fixed('new').length,2);
});
test('ordinary HUD observes late indexed portals once per domain revision, never grants entry',()=>{
 const app={root:new Entity('late-metadata-test')} as unknown as Application;
 const loader=new DomainLoader({app,planner:new ChunkStreamPlanner(),support:new SupportIndex(),containers:{} as never,assetBaseUrl:'/'});
 const chunk=(id:string,domainId:string,portalId:string)=>({chunkId:id,domainId,bounds:{min:[0,0,0],max:[32,32,10]},assets:[],instances:[],portals:[{id:portalId,toDomain:'sky',radius:1,source:{position:[1,2,3]},target:{position:[4,5,6]}}]}) as CompiledRegistry['chunks'][number];
 let reads=0;const hud=createPortalHudLookup(d=>{reads++;return loader.getPortals(d)},undefined,d=>loader.portalMetadataRevision(d));
 assert.equal(hud('town').length,0);assert.equal(hud('sky').length,0);assert.equal(reads,2);
 const a:CompiledRegistry={schemaVersion:1,domainId:'town',chunks:[chunk('a','town','a-to-sky')]};
 loader.index(a);assert.equal(hud('town').length,1);assert.equal(reads,3);
 assert.equal(hud('sky').length,0);assert.equal(reads,3);
 for(let i=0;i<1000;i++)assert.equal(hud('town').length,1);
 loader.index(a);assert.equal(hud('town').length,1);assert.equal(reads,3);
 loader.index({schemaVersion:1,domainId:'town',chunks:[chunk('b','town','b-to-sky')]});
 assert.equal(hud('town').length,2);assert.equal(reads,4);
 assert.equal(findReadyDomainPortal(hud('town'),'town',()=>true),undefined);
 assert.equal(findReadyDomainPortal(hud('town'),'town',()=>false),undefined);
 assert.equal(loader.report().runtime.chunks,0);
 app.root.destroy();
});

test('HUD metadata lookup uses actual 704-chunk frozen D registry without scanning it every frame',()=>{
 const raw=JSON.parse(readFileSync('assets-source/world-v4/review-d6-pre/registry-candidate.json','utf8'));
 const registry=raw.registryPayload as CompiledRegistry;
 assert.equal(registry.chunks.length,704);assert.equal(raw.mountAllowed,false);
 const app={root:new Entity('metadata-test')} as unknown as Application;
 const loader=new DomainLoader({app,planner:new ChunkStreamPlanner(),support:new SupportIndex(),containers:{} as never,assetBaseUrl:'/'});
 loader.index(registry);
 const domains=new Set(registry.chunks.map(c=>c.domainId));
 let reads=0;const read=(d:string)=>{reads++;return loader.getPortals(d)};
 const fixed=createPortalHudLookup(read,domains);
 for(const d of domains)assert.deepEqual(fixed(d),loader.getPortals(d));
 assert.equal(reads,domains.size);
 const run=(f:(d:string)=>readonly DomainPortalBinding[])=>{let sum=0;const ds=[...domains],start=performance.now();for(let i=0;i<20000;i++)sum+=f(ds[i%ds.length]!).length;return {ms:performance.now()-start,sum}};
 const before:number[]=[],after:number[]=[];
 for(let i=0;i<5;i++){const a=run(d=>loader.getPortals(d)),b=run(fixed);assert.equal(a.sum,b.sum);before.push(a.ms);after.push(b.ms);}
 assert.equal(reads,domains.size);
 assert.equal(loader.report().runtime.chunks,0);
 console.log('D_PORTAL_HUD_CPU '+JSON.stringify({chunks:704,domains:domains.size,iterations:20000,before,after,metadataOnly:true,admission:false}));
 app.root.destroy();
});
