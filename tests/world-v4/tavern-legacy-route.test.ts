import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {test} from 'node:test';
import {SupportIndex} from '../../src/client/engine/physics/support';
import {parseCollisionSidecar,toSupportColliders} from '../../src/client/engine/physics/collision-sidecar';
import {LocalWalkSim,WALK_METRES_PER_SECOND} from '../../src/client/engine/player/walk-sim';
import type {CompiledRegistry} from '../../src/client/engine/world/domain-loader';
const root='assets-source/world-v4/legacy/';
const json=(p:string)=>JSON.parse(readFileSync(root+p,'utf8'));
const hash=(p:string)=>createHash('sha256').update(readFileSync(root+p)).digest('hex');
test('old tavern source door and original stair sidecars, actual public walk controller',()=>{
 const registry=json('legacy-world.registry.json') as CompiledRegistry;
 const anchor=json('q1/tavern/tavern-anchors.json');
 const asset=registry.sharedAssets![anchor.asset.assetId];
 assert.equal(hash(asset.visual.lods[0].uri),asset.visual.lods[0].sha256);
 const collision=readFileSync(root+asset.collision.uri);
 const historic=Buffer.from(collision.toString('utf8').replace(/\r?\n/g,'\r\n'));
 assert([collision,historic].some(bytes=>bytes.length===anchor.asset.collisionBytes
  &&createHash('sha256').update(bytes).digest('hex').slice(0,16)===anchor.asset.collisionSha256_16),'exact original tavern collision pin and byte count');
 const support=new SupportIndex();
 for(const chunk of registry.chunks.filter(c=>c.domainId==='town'))for(const i of chunk.instances){
 const a=registry.sharedAssets![i.assetId];
 if(a.collision.uri==='unresolved://original-r31-visual-only'||/^unresolved:\/\/town-walk-subtree\/\d+$/.test(a.collision.uri)){assert.equal(a.collision.supportRequired,false);continue;}
 const r=toSupportColliders(parseCollisionSidecar(json(a.collision.uri),a.assetId),i.instanceId,i.transform,{domainId:'town'});
 for(const c of [...r.floors,...r.blockers])support.insert({...c,chunkId:chunk.chunkId,instanceId:i.instanceId});
 for(const s of r.surfaces)support.registerSurface(s);
 }
 const foot={east:159,north:220.9,height:16},sim=new LocalWalkSim(foot,support);sim.setDomainId('town');
 const path=[[159,225.6],[159,226.65],[165.65,226.65],[165.65,235.3],[165.65,226.65],[159,226.65],[159,225.6],[159,220.9]];
 const rows=[];let frames=0,metres=0;
 for(const [e,n] of path){
 for(let k=0;k<2000;k++){
  const p=sim.pose,dx=e-p.east,dy=n-p.north,d=Math.hypot(dx,dy);if(d<.005)break;
  const m=Math.sqrt(Math.min(1,d/(WALK_METRES_PER_SECOND/60)));
  const q=sim.update(1/60,{forward:dy/d*m,right:dx/d*m,lookDx:0,lookDy:0,jumpPressed:false,sprintHeld:false});
  frames++;metres+=Math.hypot(q.east-p.east,q.north-p.north);
  if(sim.blockedCount){console.log('TAVERN_BLOCKED '+JSON.stringify({p,q,target:[e,n],blockers:support.bodyBlockingColliders({east:q.east+dx/d*.13,north:q.north+dy/d*.13,standH:q.height,radius:.27,domainId:'town'}).map(c=>[c.id,c.footprint,c.bottomH,c.topH]),hits:[0,.27,-.27].map(x=>support.query({east:q.east,north:q.north+x,heightH:q.height+.43,maxDrop:.89,domainId:'town'}))}));break}
 }
 rows.push(sim.pose);
 assert.ok(Math.hypot(sim.pose.east-e,sim.pose.north-n)<.005,JSON.stringify({target:[e,n],pose:sim.pose}));
 }
 assert.equal(sim.blockedCount,0);assert.ok(Math.abs(rows[3].height-21.4)<1e-6);assert.ok(Math.abs(sim.pose.height-16)<1e-6,JSON.stringify(sim.pose));
 console.log('C_TAVERN_ROUTE '+JSON.stringify({rows,frames,metres,colliders:support.size,blocked:sim.blockedCount}));
});
