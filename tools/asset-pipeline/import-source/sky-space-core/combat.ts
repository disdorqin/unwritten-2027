/** Independently authored offline PvE simulation. No network/reward authority. */
import { Vec, Quaternion as Q, vec3 } from './vendor/inertialref/spatial/index.ts';
import type { Vec3, Quat } from './vendor/inertialref/spatial/index.ts';
import { rootSeed,deriveSeed } from './vendor/inertialref/procedural/seed.ts';
import { Rng } from './vendor/inertialref/procedural/rng.ts';
import { integrateBody,resolveThrust } from './vendor/inertialref/physics/rigidBody.ts';
import { DT,SHIPS } from './flight.ts';
import type { ShipRole,OfflinePermit } from './flight.ts';

export type Mode='escort'|'defense';
export type Outcome='active'|'victory'|'defeat'|'returned';
type Team='allied'|'hostile';
export interface Actor {id:string;role:ShipRole;team:Team;position:Vec3;velocity:Vec3;orientation:Quat;angularVelocity:Vec3;shield:number;hull:number;nextFire:number;lastHit:number;objective:boolean}
export interface Bolt {id:number;owner:string;team:Team;position:Vec3;velocity:Vec3;damage:number;expires:number}
export interface Battle {mission:string;mode:Mode;seed:string;tick:number;outcome:Outcome;result:'victory'|'defeat'|null;actors:Actor[];bolts:Bolt[];nextBolt:number;wave:number;playerHits:number;playerDamage:number;unlockIntent:null|string;events:string[]}
export interface Campaign {wins:Mode[];completed:string[];unlockProposed:boolean}
export interface Pilot {move:Vec3;turn:Vec3;fire:boolean}
const v=(x:number,y:number,z:number)=>vec3(x,y,z);
const permitted=(p:OfflinePermit)=>p.allow&&p.device==='pc'&&p.scope==='offline-candidate';
const cap=(a:Vec3,m:number)=>Vec.length(a)>m?Vec.scale(a,m/Vec.length(a)):a;
const actor=(id:string,role:ShipRole,team:Team,pos:Vec3,objective=false):Actor=>({id,role,team,position:pos,velocity:Vec.ZERO,orientation:Q.IDENTITY,angularVelocity:Vec.ZERO,shield:SHIPS[role].shield,hull:SHIPS[role].hull,nextFire:0,lastHit:-1000,objective});
const objective=(s:Battle)=>s.actors.find(a=>a.objective)!;
const alive=(a:Actor)=>a.hull>0;
const radius=(a:Actor)=>a.objective?10:a.role==='transport-engineering'?4:2.5;
function spawn(seed:string,wave:number):Actor[]{
 const rng=new Rng(deriveSeed(rootSeed(seed),'wave-'+wave));
 return Array.from({length:wave+1},(_,i)=>{
   const theta=rng.nextFloat53()*Math.PI*2;
   const a=actor('enemy-'+wave+'-'+i,i%2?'escort':'interceptor','hostile',v(Math.cos(theta)*140,8+i*3,Math.sin(theta)*140-60));
   return {...a,shield:Math.round(a.shield*.65),hull:Math.round(a.hull*.8)};
 });
}
export function createBattle(mode:Mode,seed:string,role:ShipRole,permit:OfflinePermit):Battle{
 if(!permitted(permit)||!['escort','defense'].includes(mode)||!Object.hasOwn(SHIPS,role)||!seed)throw Error('battle denied');
 // Mission objective is a reinforced convoy transport or station defense core,
 // not an ordinary player transport. Gameplay tuning, not final balance.
 const target={...actor('objective','transport-engineering','allied',v(0,0,0),true),hull:mode==='defense'?1000:600,shield:mode==='defense'?450:350};
 return {mission:mode+':'+seed,mode,seed,tick:0,outcome:'active',result:null,actors:[actor('player',role,'allied',v(0,12,18)),actor('wing-escort','escort','allied',v(-15,6,12)),actor('wing-interceptor','interceptor','allied',v(15,6,12)),target,...spawn(seed,1)],bolts:[],nextBolt:0,wave:1,playerHits:0,playerDamage:0,unlockIntent:null,events:['start']};
}
function choose(a:Actor,actors:Actor[],target:Actor):Actor|undefined{
 const candidates=actors.filter(b=>b.team!==a.team&&alive(b)).sort((b,c)=>Vec.distance(a.position,b.position)-Vec.distance(a.position,c.position)||b.id.localeCompare(c.id));
 // Raiders prioritize the objective unless a close interceptor forces them
 // to defend themselves. Wing pilots can therefore draw fire off the convoy.
 if(a.team==='hostile'&&alive(target)){
   const threat=candidates.find(b=>!b.objective&&Vec.distance(a.position,b.position)<65);
   return threat??target;
 }
 return candidates[0];
}
function move(a:Actor,desired:Vec3,orient:Vec3):Actor{
 const p=SHIPS[a.role], target=Vec.normalize(orient);
 const q=Vec.length(target)>0?Q.fromUnitVectors(v(0,0,-1),target):a.orientation;
 const error=Q.multiply(Q.conjugate(a.orientation),q);
 const sign=error.w<0?-1:1;
 const turn=cap(Vec.sub(Vec.scale(v(error.x,error.y,error.z),8*sign),Vec.scale(a.angularVelocity,4)),p.torque);
 const local=Q.rotateInverse(a.orientation,cap(Vec.scale(Vec.sub(desired,a.velocity),2),p.rcsThrust));
 const thrust=resolveThrust(p,{translation:v(local.x/p.rcsThrust,local.y/p.rcsThrust,-local.z/p.rcsThrust),rotation:Vec.scale(turn,1/p.torque),throttle:0});
 return {...a,...integrateBody(a,Q.rotate(a.orientation,thrust.linear),thrust.angular,DT)};
}
// earliest relative sphere intersection, including initial overlap.
function impact(start:Vec3,end:Vec3,r:number){
 const d=Vec.sub(end,start),a=Vec.dot(d,d),b=2*Vec.dot(start,d),c=Vec.dot(start,start)-r*r;
 if(c<=0)return 0; if(a<1e-12)return null;
 const disc=b*b-4*a*c;if(disc<0)return null;
 const t=(-b-Math.sqrt(disc))/(2*a);
 return t>=0&&t<=1?t:null;
}
const zeroPilot: Pilot={move:Vec.ZERO,turn:Vec.ZERO,fire:false};
export function tickBattle(s:Battle,input:Pilot=zeroPilot):Battle{
 if(s.outcome!=='active')return s;
 if(![...Object.values(input.move),...Object.values(input.turn)].every(Number.isFinite))throw Error('invalid control');
 const tick=s.tick+1, events:string[]=[], target=objective(s);
 const old=new Map(s.actors.map(a=>[a.id,a]));
 let actors=s.actors.map(a=>{
   if(!alive(a))return {...a};
   if(a.objective){
     const desired=s.mode==='escort'?v(0,0,-5):Vec.ZERO;
     return move(a,desired,desired);
   }
   const enemy=choose(a,s.actors,target);
   if(a.id==='player'){
      const p=SHIPS[a.role], thrust=resolveThrust(p,{translation:cap(input.move,1),rotation:cap(input.turn,1),throttle:0});
      return {...a,...integrateBody(a,Q.rotate(a.orientation,thrust.linear),thrust.angular,DT)};
   }
   const delta=enemy?Vec.sub(enemy.position,a.position):Vec.sub(target.position,a.position);
   const distance=Vec.length(delta), desired=enemy?Vec.add(enemy.velocity,Vec.scale(Vec.normalize(delta),Math.min(24,Math.max(-10,(distance-40)*.7)))):target.velocity;
   return move(a,desired,delta);
 });
 let bolts=s.bolts.slice(), nextBolt=s.nextBolt;
 actors=actors.map(a=>{
   if(!alive(a)||a.objective||tick<a.nextFire||a.id==='player'&&!input.fire)return a;
   const p=SHIPS[a.role], enemy=choose(a,actors,target);
   const forward=Q.rotate(a.orientation,v(0,0,-1));
   if(!enemy)return a;
   const delta=Vec.sub(enemy.position,a.position),dist=Vec.length(delta);
   if(dist>p.range||Vec.dot(Vec.normalize(delta),forward)<(a.id==='player'?.90:.94))return a;
   const speed=240;
   // Physical bolt, not immediate damage; collision is continuous over each tick.
   bolts.push({id:nextBolt++,owner:a.id,team:a.team,position:a.position,velocity:Vec.add(a.velocity,Vec.scale(forward,speed)),damage:a.team==='hostile'?p.damage*.55:p.damage,expires:tick+Math.ceil(p.range/speed/DT)});
   return {...a,nextFire:tick+p.cooldown*(a.team==='hostile'?3:1)};
 });
 const byId=new Map(actors.map(a=>[a.id,a]));
 const surviving:Bolt[]=[];
 let playerHits=s.playerHits,playerDamage=s.playerDamage;
 for(const b of bolts.sort((a,b)=>a.id-b.id)){
   if(b.expires<tick)continue;
   const end=Vec.add(b.position,Vec.scale(b.velocity,DT));
   const hits=actors.filter(a=>a.team!==b.team&&alive(byId.get(a.id)!)).map(a=>({a,t:impact(Vec.sub(b.position,old.get(a.id)!.position),Vec.sub(end,a.position),radius(a))})).filter(h=>h.t!==null).sort((a,b)=>a.t!-b.t!||a.a.id.localeCompare(b.a.id));
   if(!hits.length){surviving.push({...b,position:end});continue;}
   const a=byId.get(hits[0]!.a.id)!;
   const shield=Math.max(0,a.shield-b.damage),hull=Math.max(0,a.hull-Math.max(0,b.damage-a.shield));
   byId.set(a.id,{...a,shield,hull,lastHit:tick});
   if(b.owner==='player'){
     playerHits++;playerDamage+=(a.shield-shield)+(a.hull-hull);
   }
   if(hull===0)events.push('destroyed:'+a.id);
 }
 actors=actors.map(a=>{
   const b=byId.get(a.id)!;
   const maxShield=b.objective?(s.mode==='defense'?450:350):b.team==='hostile'?Math.round(SHIPS[b.role].shield*.65):SHIPS[b.role].shield;
   return alive(b)&&tick-b.lastHit>80?{...b,shield:Math.min(maxShield,b.shield+.22)}:b;
 });
 const goal=actors.find(a=>a.objective)!,player=actors.find(a=>a.id==='player')!;
 let wave=s.wave, outcome:Outcome='active';
 if(!alive(goal)||!alive(player)||tick>=6000)outcome='defeat';
 else if(!actors.some(a=>a.team==='hostile'&&alive(a))){
   if(wave<3){wave++;actors.push(...spawn(s.seed,wave));events.push('wave:'+wave);}
   else if(s.mode==='defense'||goal.position.z<=-150)outcome='victory';
 }
 if(outcome!=='active')events.push(outcome);
 return {...s,tick,actors,bolts:surviving,nextBolt,wave,playerHits,playerDamage,outcome,result:outcome==='active'?null:outcome,events:[...s.events,...events]};
}
export function returnToPort(s:Battle,p:OfflinePermit,physicalDockCaptured:boolean):Battle{
 if(!permitted(p)||!physicalDockCaptured||!['victory','defeat'].includes(s.outcome))throw Error('return denied');
 return {...s,outcome:'returned',events:[...s.events,'returned'],bolts:[]};
}
export function campaignReceipt(c:Campaign,s:Battle):{campaign:Campaign;unlockIntent:string|null}{
 if(s.outcome!=='returned'||!s.result||c.completed.includes(s.mission))return {campaign:c,unlockIntent:null};
 // A squad can win while an idle guest never engages. Record completion
 // but do not grant personal progression for a zero-contribution victory.
 const wins=s.result==='victory'&&s.playerHits>0&&s.playerDamage>0?[...new Set([...c.wins,s.mode])]:c.wins.slice();
 const unlock=wins.length===2&&!c.unlockProposed;
 return {campaign:{wins,completed:[...c.completed,s.mission],unlockProposed:c.unlockProposed||unlock},unlockIntent:unlock?'candidate:weiyang-pve-complete':null};
}
// Test/replay AI pilot. Same movement/aim/fire input as manual player; never edits combat state.
export function assistedPilot(s:Battle):Pilot{
 const a=s.actors.find(x=>x.id==='player')!;
 const enemy=choose(a,s.actors,objective(s));
 if(!enemy)return zeroPilot;
 const delta=Vec.sub(enemy.position,a.position),distance=Vec.length(delta);
 const aim=Q.fromUnitVectors(v(0,0,-1),Vec.normalize(delta));
 const q=Q.multiply(Q.conjugate(a.orientation),aim),sign=q.w<0?-1:1;
 const p=SHIPS[a.role];
 const torque=cap(Vec.sub(Vec.scale(v(q.x,q.y,q.z),8*sign),Vec.scale(a.angularVelocity,4)),p.torque);
 const desired=Vec.add(enemy.velocity,Vec.scale(Vec.normalize(delta),Math.min(25,Math.max(-8,(distance-35)*.6))));
 const local=Q.rotateInverse(a.orientation,cap(Vec.scale(Vec.sub(desired,a.velocity),2),p.rcsThrust));
 return {move:v(local.x/p.rcsThrust,local.y/p.rcsThrust,-local.z/p.rcsThrust),turn:Vec.scale(torque,1/p.torque),fire:true};
}
