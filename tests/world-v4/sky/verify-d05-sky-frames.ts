import assert from 'node:assert/strict';
import fs from 'node:fs';
import {defaultPresenceWorldDomains,validatePresenceWorldDomains,worldFootToPresenceLocal,presenceLocalFootToWorld} from '../../../src/presence/world-domain-registry.ts';
import {readRecord,RECORD_BYTES} from '../../../src/presence/protocol.ts';
import {writePresencePose} from '../../../tools/voxel-tavern/town-blockout/town-presence-motion.ts';
const base='assets-source/world-v4/',read=(p:string)=>JSON.parse(fs.readFileSync(base+p,'utf8'));
const spec=read('review-d6-pre/d05-sky-frame-candidate.json');
assert(spec.candidateOnly&&!spec.mountAllowed&&spec.notNewDomains);
const orig=validatePresenceWorldDomains(defaultPresenceWorldDomains).get('sky')!;
assert.deepEqual({id:orig.id,width:orig.width,depth:orig.depth,height:orig.height,origin:orig.origin},Object.fromEntries(Object.entries(spec.legacy).filter(([k])=>k!=='unchanged')));
const frames=[...validatePresenceWorldDomains(spec.frames).values()];
const routes:{id:string,pointsENH:number[][]}[]=[];
const add=(id:string,pointsENH:number[][])=>routes.push({id,pointsENH});
const main=read('sky/main-island-r2/index.json');
for(const r of main.routes)if(['main-ring','main-to-residential','main-to-starport'].includes(r.id))add(r.id,r.pointsENH);
add('residential-to-craft',[[192,64,750],[250,64,750],[256,64,750],[320,64,750],[328,64,750],[432,64,750]]);
add('residential-to-ecology',[[192,64,750],[192,122,750],[192,128,750],[192,192,750],[192,200,750],[192,204,750],[160,204,750],[160,244,750],[192,244,750]]);
add('core-bridge-to-ring',[[95.08,-5,750],[101,-5,750],[101,32,750]]);
add('nursery-access',[[192,204,750],[218,204,750],[218,220,750]]);
add('craft-yard-access',[[338,64,750],[338,48,750]]);
for(const h of read('review-d-r5/housing/placed-route-report.json').results)add(h.id,h.worldPointsENH);
add('main-ring-to-housing-street',[[-470,-32,750],[-435,-32,750],[-399,-32,750],[-354,-32,750],[-318,-32,750],[-120,-32,750]]);
for(const r of read('sky/civic-r3/index.json').routes)if(r.id!=='academy-court')add(r.id,r.pointsENH);
const fn=read('sky/functional-islands-v1/index.json');
for(const [name,rr] of Object.entries(fn.walkRoutes) as [string,number[][][]][]){for(const [k,r] of rr.entries()){if(name==='craft'&&(k===0||k===5))continue;add(name+'-poi-'+k,name==='ecology'&&k===0?r.slice(0,6):r)}}
const academy=read('sky/academy-full-v1/assembly.json'),angle=academy.yawRadians,origin=academy.placementCandidateENH;
for(const [id,points] of Object.entries(academy.routesLocalENH) as [string,number[][]][]){add('academy-'+id,points.map(([e,n,h])=>[origin[0]+e*Math.cos(angle)-n*Math.sin(angle),origin[1]+e*Math.sin(angle)+n*Math.cos(angle),origin[2]+h]))}
add('legacy-core-link',read('review-d6-pre/d03-core-link-receipt.json').route.pointsENH);
const p=(v:number[])=>({east:v[0],north:v[1],height:v[2]});
let maxError=0,oldRejected=0,overlap=0,count=0;
const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
function round(frame:typeof orig,v:number[]){
 const local=worldFootToPresenceLocal(frame,p(v));assert(local,frame.id+' '+v.join(','));
 const buffer=new DataView(new ArrayBuffer(RECORD_BYTES));writePresencePose({...local,yaw:1.25},42,buffer);
 const r=readRecord(new Uint8Array(buffer.buffer));assert(r&&r.seq===42);
 const decoded=presenceLocalFootToWorld(frame,{east:r.east/100,north:r.north/100,height:r.height/100});assert(decoded);
 const out=[decoded.east,decoded.north,decoded.height];
 for(let i=0;i<3;i++){const e=Math.abs(v[i]-out[i]);maxError=Math.max(e,maxError);assert(e<=.0051);}
 return out;
}
function check(v:number[]){
 count++;for(let i=0;i<3;i++){min[i]=Math.min(min[i],v[i]);max[i]=Math.max(max[i],v[i]);}
 if(!worldFootToPresenceLocal(orig,p(v)))oldRejected++;
 const cover=frames.filter(f=>worldFootToPresenceLocal(f,p(v)));assert(cover.length,'uncovered '+v.join(','));
 for(const f of cover)round(f,v);
 if(cover.length>1){overlap++;assert.deepEqual(round(cover[0],v),round(cover[1],v));}
}
for(const r of routes){assert(r.pointsENH.length>1,r.id);for(let i=0;i<r.pointsENH.length-1;i++){const a=r.pointsENH[i],b=r.pointsENH[i+1],n=Math.max(1,Math.ceil(Math.hypot(...a.map((x,j)=>b[j]-x))/.25));for(let k=0;k<=n;k++)check(a.map((x,j)=>x+(b[j]-x)*k/n));}}
for(const anchor of [[-14,-250,796],[-14,-37,750],[0,0,763.8]]){round(orig,anchor);check(anchor);}
for(const crossing of spec.candidateCrossings){assert.deepEqual(round(frames[0],crossing.footENH),round(frames[1],crossing.footENH));}
assert(oldRejected>0&&overlap>0);
for(const f of frames)for(const v of [[-9999,0,750],[9999,0,750],[0,0,749],[0,0,901],[NaN,0,750]])assert.equal(worldFootToPresenceLocal(f,p(v)),undefined);
assert.equal(RECORD_BYTES,12);
console.log('D05_FRAME '+JSON.stringify({routes:routes.length,coordinateSamples:count,extentsENH:{min,max},oldRejected,overlap,maxErrorMetres:maxError,recordBytes:RECORD_BYTES,legacyUnchanged:true,invalidRejected:true,scope:'coordinate encoding only, geometry route evidence separate; no registration or mount'}));
