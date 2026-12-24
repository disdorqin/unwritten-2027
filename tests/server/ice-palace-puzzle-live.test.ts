/** Isolated original pressure-block contact. One actual authenticated guest,
 * real ordinary 12-byte native FormalPresence footsteps; no fake key,
 * progress or inventory. Starts at an explicit fixture checkpoint. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash,randomBytes} from 'node:crypto';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve,sep} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {WebSocket} from 'ws';
import {createServer as freePort,type AddressInfo} from 'node:net';
import {startPresence} from '../../src/presence/start';
import {createGoalBMountedPolicy} from '../../tools/voxel-tavern/town-blockout/goal-b-mounted-policy';
import {createTerrainGrid} from '../../tools/voxel-tavern/town-blockout/terrain';
import {FormalPresenceClient,type WebSocketLike,type SelfJoinInfo} from '../../src/client/engine/network/formal-presence';
import {SupportIndex} from '../../src/client/engine/physics/support';
import {parseCollisionSidecar,toSupportColliders} from '../../src/client/engine/physics/collision-sidecar';
import {icePuzzleSource as source,icePuzzleBlocked,type PalaceFoot,type IcePuzzleState} from '../../src/shared/ice-palace-puzzle';
import core from '../../src/shared/original-ice-palace-core-pin.json';
async function until(f:()=>boolean,ms=15000){const end=Date.now()+ms;while(Date.now()<end){if(f())return;await delay(40);}throw Error('ice puzzle actual fixture timeout');}
const distance=(a:PalaceFoot,b:PalaceFoot)=>Math.hypot(a.east-b.east,a.north-b.north,a.height-b.height);
test('actual isolated native ice puzzle host same guest: push, real maze steps, durable key, physical throne approach, stage2',{timeout:240000},async()=>{
 const resume=process.env.ICE_PUZZLE_RESUME_DIR;
 const dir=resume?resolve(resume):await mkdtemp(join(tmpdir(),'uw4-ice-puzzle-live-'));
 assert(dir.startsWith(resolve(tmpdir())+sep+'uw4-ice-puzzle-live-'),'only own isolated test fixture');
 const token=resume?JSON.parse(await readFile(join(dir,'isolated-fixture-auth.json'),'utf8')).token:randomBytes(32).toString('base64url');
 const hash=createHash('sha256').update(token).digest('hex'),restored=resume?JSON.parse(await readFile(join(dir,hash+'.json'),'utf8')):undefined;
 const principal=restored?.principal??randomBytes(16).toString('hex'),start=restored?.checkpoint?.foot??{east:506.25,north:47.75,height:12.12,yaw:0};
 if(resume)assert.equal(restored?.checkpoint?.domain,'town');else await writeFile(join(dir,hash+'.json'),JSON.stringify({version:1,principal,expiresAt:Date.now()+3600000,revoked:false,checkpoint:{domain:'town',revision:7,foot:start}}));
 const env:Record<string,string>={PRESENCE_HOST:'127.0.0.1',PRESENCE_PORT:'0',PRESENCE_PERSISTENT_GUESTS:'on',PRESENCE_UNIFIED_DOMAINS:'on',PRESENCE_GUEST_LEDGER_DIR:dir,PRESENCE_SECURE_GUEST_COOKIE:'off',PRESENCE_CANDIDATE_MOTION:'on',PRESENCE_WAKE_FRONT_ON_START:'on',TOWN_NIGHT_BEACON_RECEIPT:join(dir,'beacon.json'),TOWN_WEATHER_WARNING_RECEIPT:join(dir,'weather.json'),TEST_FIREWORKS:'off'};
 const old=Object.fromEntries(Object.keys(env).map(k=>[k,process.env[k]]));Object.assign(process.env,env);
 let service:Awaited<ReturnType<typeof startPresence>>|undefined,client:FormalPresenceClient|undefined,timer:ReturnType<typeof setInterval>|undefined,policy:Awaited<ReturnType<typeof createGoalBMountedPolicy>>|undefined;
 let info:SelfJoinInfo|undefined,foot={...start};const motion:PalaceFoot[]=[];let failed=false;
 try{
  const probe=freePort();await new Promise<void>(r=>probe.listen(0,'127.0.0.1',r));const port=(probe.address() as AddressInfo).port;await new Promise<void>(r=>probe.close(()=>r()));
  process.env.PRESENCE_PORT=String(port);service=await startPresence(undefined,0,{nativeIcePuzzleCandidate:true,createCablePolicy:async context=>policy=await createGoalBMountedPolicy({...context,candidateOriginalTour:true})});
  const origin='http://127.0.0.1:'+service.address().port,cookie='unwritten_guest_v1='+token;
  client=new FormalPresenceClient({name:'IcePuzzle',origin,knownDomains:new Set(['town']),visibility:()=> 'visible',
   fetchImpl:async(input,opts)=>{const headers=new Headers(opts?.headers);headers.set('cookie',cookie);return fetch(typeof input==='string'?new URL(input,origin):input,{...opts,headers});},
   socketFactory:url=>new WebSocket(url,{headers:{cookie}}) as unknown as WebSocketLike,
   onSelfJoin:i=>{info=i;},onEvent:m=>{if(m.type==='world-domain-foot'&&m.domain==='town')motion.push(m.foot as PalaceFoot);},
  });
  client.connect();await until(()=>!!info,30000);assert.equal(info?.worldDomain,'town');assert.equal(info?.worldRevision,7);
  timer=setInterval(()=>{client!.sample(true,foot.east,foot.north,foot.height,foot.yaw);client!.update(.1);},100);
  await until(()=>!!client!.icePuzzleView);
  const idx=new SupportIndex(),grid=createTerrainGrid(),floorBoxes:{min:number[];max:number[]}[]=[];
  for(const [raw,id] of [[JSON.parse(readFileSync('assets-source/world-v4/legacy/runtime/c-ice-palace-forecourt-r2.collision.json','utf8')),'maze'],[JSON.parse(readFileSync('public'+core.dynamicSupport.uri,'utf8')),'palace']] as const){
   floorBoxes.push(...raw.floors);const r=toSupportColliders(parseCollisionSidecar(raw,raw.assetId),id,undefined,{domainId:'town'});for(const c of [...r.floors,...r.blockers])idx.insert(c);
  }
  // Terrain/index preparation is complete before actuating a guest block.
  // Refresh actual packet after the synchronous source work.
  await until(()=>!!client!.icePuzzleView);
  if(!client.icePuzzleView!.key&&client.icePuzzleView!.positions[0]!.north>46.251){
   await until(()=>client!.icePuzzleView?.offer?.kind==='push');assert(!client.requestIcePuzzle({kind:'key'}));
   assert(client.requestIcePuzzle({kind:'push',index:0}));
   await until(()=>client!.icePuzzleView?.platePressed===true&&client!.icePuzzleView?.grottoOpen===true&&client!.icePuzzleView!.positions[0]!.north<=46.251);
   console.log('ICE_PUZZLE_GATE '+JSON.stringify({state:client.icePuzzleView,foot}));
  }
  function route(from:PalaceFoot,target:PalaceFoot,s:IcePuzzleState){
   const gap=.25,origin=from,startKey='0,0',nodes=new Map<string,{p:PalaceFoot;g:number;prev?:string}>([[startKey,{p:from,g:0}]]),queue:{key:string;score:number}[]=[{key:startKey,score:distance(from,target)}];
   let goal:string|undefined;
   for(let k=0;queue.length&&k<60000;k++){
    queue.sort((a,b)=>b.score-a.score);const q=queue.pop()!,u=nodes.get(q.key)!;if(distance(u.p,target)<(target===source.throne?1.05:.28)){goal=q.key;break;}
    const [x,n]=q.key.split(',').map(Number);
    for(const [dx,dn]of [[1,0],[-1,0],[0,1],[0,-1]]){
     const e=origin.east+(x!+dx!)*gap,north=origin.north+(n!+dn!)*gap;
     if(e<457||e>510||north<37||north>92)continue;
     const key=(x!+dx!)+','+(n!+dn!),g=u.g+gap,old=nodes.get(key);if(old&&old.g<=g)continue;
     const floor=idx.query({east:e,north,heightH:u.p.height+.23,maxDrop:.46,domainId:'town'});
     const rim=floorBoxes.filter(b=>Math.hypot(Math.max(b.min[0]!-e,e-b.max[0]!,0),Math.max(b.min[1]!-north,north-b.max[1]!,0))<=.27&&Math.abs(b.max[2]!-u.p.height)<=.221).map(b=>b.max[2]!);
     const heights=[...new Set([floor?.topH??grid.heightAt(e,north),...rim.sort((a,b)=>b-a),grid.heightAt(e,north)])];
     const h=heights.find(h=>Math.abs(h-u.p.height)<=.221&&!icePuzzleBlocked({east:e,north,height:h},s)&&!idx.bodyBlocked({east:e,north,standH:h,supportHeight:h,radius:.27,domainId:'town'})&&policy?.mountedGuestMotion?.supportsStep('town',{...u.p,yaw:0},{east:e,north,height:h,yaw:0},.12)===true);
     if(h===undefined)continue;const p={east:e,north,height:h};
     nodes.set(key,{p,g,prev:q.key});queue.push({key,score:g+2.5*distance(p,target)});
    }
   }
   if(!goal){const closest=[...nodes.values()].reduce((a,b)=>distance(a.p,target)<distance(b.p,target)?a:b);throw Error('no actual authored route to '+JSON.stringify({target,closest:closest.p,visited:nodes.size}));}
   const out:PalaceFoot[]=[];for(let k:string|undefined=goal;k&&k!==startKey;){const node:{p:PalaceFoot;g:number;prev?:string}=nodes.get(k)!;out.unshift(node.p);k=node.prev;}
   return out;
  }
  async function walk(path:readonly PalaceFoot[]){
   for(const p of path){const yaw=Math.atan2(p.east-foot.east,p.north-foot.north);foot={...p,yaw};await delay(115);}
   await delay(300);const target=path.at(-1)!;await until(()=>motion.some(p=>distance(p,target)<.04));
  }
  let toKey:PalaceFoot[]=[];
  if(!client.icePuzzleView!.key){
   const view=client.icePuzzleView;assert(view&&view.grottoOpen);toKey=route(foot,source.key,view);await walk(toKey);
   await until(()=>client!.icePuzzleView?.offer?.kind==='key');assert(client.requestIcePuzzle({kind:'key'}));await until(()=>client!.icePuzzleView?.key===true);
   console.log('ICE_PUZZLE_KEY '+JSON.stringify({steps:toKey.length,foot,state:client.icePuzzleView}));
  }else console.log('ICE_PUZZLE_RESUME durable previously earned key');
  const toThrone=route(foot,source.throne,client.icePuzzleView!);await walk(toThrone);
  await until(()=>client!.icePuzzleView?.offer?.kind==='throne');assert(client.requestIcePuzzle({kind:'throne'}));await until(()=>client!.icePuzzleView?.throne===true);
  const durable=JSON.parse(await readFile(join(dir,'ice-palace-puzzle-v1.json'),'utf8')).players[principal];
  assert(durable.key&&durable.throne&&durable.blocks[0]);assert(client.icePuzzleView?.key);
  console.log('ICE_PUZZLE_STAGE2_REAL_WS '+JSON.stringify({acceptedSamples:motion.length,steps:[toKey.length,toThrone.length],foot,revision:durable.revision,stage:2,scope:'isolated admitted source pressure-block checkpoint, real mounted server wire and same guest accepted walk to both objectives'}));
 }catch(e){failed=true;console.log('ICE_PUZZLE_FAILURE '+JSON.stringify({foot,accepted:motion.at(-1),state:client?.icePuzzleView}));throw e;}
 finally {if(timer)clearInterval(timer);client?.close();await service?.close();Object.entries(old).forEach(([k,v])=>{if(v===undefined)delete process.env[k];else process.env[k]=v;});if(failed&&process.env.ICE_PUZZLE_KEEP_FAILURE==='on'){await writeFile(join(dir,'isolated-fixture-auth.json'),JSON.stringify({token}),{mode:0o600});console.log('ICE_PUZZLE_ISOLATED_EVIDENCE '+dir);}else await rm(dir,{recursive:true,force:true});}
});
