/* The original hub frame starts at H=-8; source machine deck and
 * cargo route extend below it. Validate a coordinate-only lower frame,
 * never register new gameplay domains or change saved checkpoints. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {defaultPresenceWorldDomains,validatePresenceWorldDomains,worldFootToPresenceLocal,presenceLocalFootToWorld} from '../../../src/presence/world-domain-registry.ts';
import {readRecord,RECORD_BYTES} from '../../../src/presence/protocol.ts';
import {writePresencePose} from '../../../tools/voxel-tavern/town-blockout/town-presence-motion.ts';
const base='assets-source/world-v4/space/usstremor-v1/spatial-v1/',read=(p:string)=>JSON.parse(fs.readFileSync(base+p,'utf8'));
const legacy=validatePresenceWorldDomains(defaultPresenceWorldDomains).get('weiyang-hub')!;
assert.deepEqual(legacy.origin,{east:0,north:0,height:-8});
const f=validatePresenceWorldDomains([{id:'weiyang-hub/frame-tremor-lower-v1',width:512,depth:512,height:64,origin:{east:0,north:0,height:-32}}]).values().next().value!;
const world=(p:number[])=>({east:p[0]+425,north:p[1]+320,height:p[2]});
const lift=read('cargo-lift-probes.json'),machine=read('machine-deck-routes.json');
const raw=read('dynamic-geometry.json').cargoLift;
assert.equal(lift.posesENH.length,4);assert.equal(lift.platformTopLocal,.75);
assert.deepEqual(raw.sourcePath.find((p:any)=>p.id==='lift6').sourceENH,lift.posesENH[0]);
const pts:number[][]=machine.routes.flatMap((r:any)=>r.samples);
for(const d of lift.adaptedDockProbes){assert.equal(d.status,'offline-plate-dock-witness');pts.push(...d.pathENH);}
let loops=0;for(let i=0;i<lift.posesENH.length;i++){
 const a=lift.posesENH[i],b=lift.posesENH[(i+1)%lift.posesENH.length],n=Math.ceil(Math.hypot(...b.map((x:number,j:number)=>x-a[j]))/.15);
 for(let j=0;j<=n;j++){const p=a.map((x:number,k:number)=>x+(b[k]-x)*j/n);for(const [e,no] of lift.clearRiderOffsetsEN){pts.push([p[0]+e,p[1]+no,p[2]+lift.platformTopLocal]);loops++;}}
}
let oldRejected=0,maxError=0;
for(const p of pts){
 const w=world(p),old=worldFootToPresenceLocal(legacy,w);if(!old)oldRejected++;
 const l=worldFootToPresenceLocal(f,w);assert(l);
 const view=new DataView(new ArrayBuffer(RECORD_BYTES));writePresencePose({...l,yaw:0},9,view);
 const rec=readRecord(new Uint8Array(view.buffer));assert(rec&&rec.seq===9);
 const r=presenceLocalFootToWorld(f,{east:rec.east/100,north:rec.north/100,height:rec.height/100});assert(r);
 for(const k of ['east','north','height'] as const){const e=Math.abs(r[k]-w[k]);assert(e<=.0051);maxError=Math.max(maxError,e);}
}
assert(oldRejected>0);
for(const p of [{east:256,north:294,height:0},{east:256,north:294,height:6},{east:218,north:256,height:0},{east:294,north:256,height:6},{east:256,north:218,height:-6}])assert(worldFootToPresenceLocal(legacy,p));
console.log('D08_FRAME '+JSON.stringify({logicalDomain:'weiyang-hub',legacy:legacy.origin,frame:f,actualRouteAndLiftSamples:pts.length,liftRiderSamples:loops,oldRejected,maxErrorM:maxError,recordBytes:RECORD_BYTES,mountAllowed:false,frameSwitchAuthority:null}));
