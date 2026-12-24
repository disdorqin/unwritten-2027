/** Candidate migration of the original locally saved pressure/key/throne
 * first stage to the existing single-writer guest ledger directory. Every
 * action requires the same authenticated physically accepted contact. */
import {existsSync,readFileSync,writeFileSync,renameSync,rmSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {join} from 'node:path';
import {icePuzzleSource as source,palaceScope,nearPalaceSite,palaceBlockPosition,palaceFootHitsBox,palaceBlockSweepBox,icePuzzleBlocked,readIcePuzzleAction,sameIcePuzzleAction,type PalaceFoot,type IcePuzzleState,type IcePuzzleAction} from '../shared/ice-palace-puzzle.js';
type Row=Readonly<{revision:number;blocks:readonly [boolean,boolean,boolean];key:boolean;throne:boolean}>;
const empty=():Row=>({revision:0,blocks:[false,false,false],key:false,throne:false});
const principal=(id:string)=>/^[a-f0-9]{32}$/.test(id);
const valid=(v:unknown):v is Row=>{
 if(!v||typeof v!=='object')return false;const r=v as Row;
 return Number.isSafeInteger(r.revision)&&r.revision>=0&&Array.isArray(r.blocks)&&r.blocks.length===3&&r.blocks.every(x=>typeof x==='boolean')&&typeof r.key==='boolean'&&typeof r.throne==='boolean'&&(!r.throne||r.key);
};
export function createIcePalacePuzzleStore(dir:string){
 const path=join(dir,'ice-palace-puzzle-v1.json');
 const document=existsSync(path)?JSON.parse(readFileSync(path,'utf8')):{version:1,players:{}};
 let rows:Record<string,Row>=document.players;
 if(document.version!==1||!rows||!Object.entries(rows).every(([id,r])=>principal(id)&&valid(r)))throw Error('invalid palace puzzle ledger');
 return {read(id:string){return principal(id)?structuredClone(rows[id]??empty()):undefined;},commit(id:string,expected:number,next:Row){
  if(!principal(id)||!valid(next)||next.revision!==expected+1||(rows[id]?.revision??0)!==expected)return false;
  const value={...rows,[id]:structuredClone(next)},tmp=path+'.'+randomUUID()+'.tmp';
  try{writeFileSync(tmp,JSON.stringify({version:1,players:value}),{encoding:'utf8',flag:'wx',mode:0o600,flush:true});renameSync(tmp,path);rows=value;return true;}catch(e){try{rmSync(tmp,{force:true});}catch{}return false;}
 }};
}
type Contact=Readonly<{id:string;foot:PalaceFoot;revision:number;acceptedAt:number;grounded:boolean}>;
type Motion={index:number;fraction:number;direction:1|-1;at:number};
type Transient={motion?:Motion;platePressed:boolean;plateUntil:number;grottoOpen:boolean};
type Options={store:ReturnType<typeof createIcePalacePuzzleStore>;now:()=>number;contact:(id:string)=>Contact|undefined;mounted:(p:PalaceFoot)=>boolean};
export function createIcePalacePuzzleAuthority(o:Options){
 const visits=new Map<string,Transient>();
 const current=(id:string)=>{
  const c=o.contact(id),t=o.now();return c?.id===id&&c.grounded&&Number.isFinite(c.acceptedAt)&&t>=c.acceptedAt&&t-c.acceptedAt<=2000&&palaceScope(c.foot)&&o.mounted(c.foot)?c:undefined;
 };
 const visit=(id:string)=>{let m=visits.get(id);if(!m){m={platePressed:false,plateUntil:-Infinity,grottoOpen:false};visits.set(id,m);}return m;};
 const positions=(r:Row,m:Transient)=>r.blocks.map((on,i)=>palaceBlockPosition(i,m.motion?.index===i?m.motion.fraction:on?1:0));
 function advance(id:string,r:Row,m:Transient,c:Contact|undefined,t:number){
  const q=m.motion;
  if(q&&Number.isFinite(t)&&t>=q.at){
   const b=source.blocks[q.index],dist=Math.hypot(b.target.east-b.home.east,b.target.north-b.home.north);
   // Exact source 6m/s, bounded by accepted current presence. A stale or
   // obstructed body cannot teleport a block to its pressure plate.
   const dt=Math.min(.1,Math.max(0,(t-q.at)/1000));q.at=t;
   if(c&&dist>0){
    const f=Math.max(0,Math.min(1,q.fraction+q.direction*source.pushSpeed*dt/dist));
    if(!palaceFootHitsBox(c.foot,palaceBlockSweepBox(palaceBlockPosition(q.index,q.fraction),palaceBlockPosition(q.index,f))))q.fraction=f;
    if(q.fraction===0&&q.direction<0||q.fraction===1&&q.direction>0){
     const blocks=[...r.blocks] as [boolean,boolean,boolean];blocks[q.index]=q.fraction===1;
     const next={...r,blocks,revision:r.revision+1};
     if(o.store.commit(id,r.revision,next)){m.motion=undefined;r=next;}
    }
   }
  }
  const ps=positions(r,m),pressed=ps.some(p=>nearPalaceSite(p,source.plate,source.pressureRadius))||!!c&&nearPalaceSite(c.foot,source.plate,source.pressureRadius);
  if(m.platePressed&&!pressed)m.plateUntil=t+source.plateReleaseMs;
  m.platePressed=pressed;
  m.grottoOpen=pressed||t<m.plateUntil||m.grottoOpen&&!!c&&palaceFootHitsBox(c.foot,source.doors.grotto);
  return r;
 }
 function view(id:string,advanceNow=true):IcePuzzleState|undefined{
  if(!principal(id))return;
  let r=o.store.read(id);if(!r)return;const m=visit(id),c=current(id),time=o.now();
  if(advanceNow)r=advance(id,r,m,c,time);
  const ps=positions(r,m);
  let offer:IcePuzzleAction|null=null;
  if(c){
   if(!m.motion){
    const i=ps.findIndex(p=>nearPalaceSite(c.foot,p,1.2));
    if(i>=0)offer={kind:'push',index:i};
   }
   if(!r.key&&m.grottoOpen&&nearPalaceSite(c.foot,source.key,1.05))offer={kind:'key'};
   if(r.key&&!r.throne&&nearPalaceSite(c.foot,source.throne,1.2))offer={kind:'throne'};
  }
  return {revision:r.revision,positions:ps,key:r.key,throne:r.throne,platePressed:m.platePressed,grottoOpen:m.grottoOpen,offer};
 }
 function action(id:string,revision:number,raw:unknown){
  const intent=readIcePuzzleAction(raw),s=view(id),r=o.store.read(id),c=current(id);
  if(!intent||!s||!r||!c||s.revision!==revision||r.revision!==revision||!sameIcePuzzleAction(intent,s.offer))return false;
  const next={...r,revision:revision+1,...(intent.kind==='key'?{key:true}:intent.kind==='throne'?{throne:true}:{})};
  if(!o.store.commit(id,revision,next))return false;
  if(intent.kind==='push'){const on=r.blocks[intent.index];visit(id).motion={index:intent.index,fraction:on?1:0,direction:on?-1:1,at:o.now()};}
  return true;
 }
 function permitsStep(id:string,from:PalaceFoot,to:PalaceFoot){
  if(!palaceScope(from)&&!palaceScope(to))return true;
  const s=view(id);if(!s)return false;
  const length=Math.hypot(to.east-from.east,to.north-from.north,to.height-from.height),count=Math.max(1,Math.ceil(length/.12));
  if(!Number.isFinite(length)||count>1000)return false;
  for(let i=1;i<=count;i++){
   const t=i/count;if(icePuzzleBlocked({east:from.east+(to.east-from.east)*t,north:from.north+(to.north-from.north)*t,height:from.height+(to.height-from.height)*t},s))return false;
  }
  return true;
 }
 function disconnect(id:string){visits.delete(id);}
 return {view,action,permitsStep,disconnect};
}
