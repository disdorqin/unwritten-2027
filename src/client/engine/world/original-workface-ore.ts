import {waterlineOrePins,workfaceOrePins} from '../../../shared/original-workface-pins';
import type {Entity} from 'playcanvas';
import type {ContainerRegistry} from '../assets/registry';

const domain='underground/mine';
const ordinary={id:'mine1/ore/workface-1',
 face:{east:-52.730252861971934,north:165.8426080527525,height:-89.95},
 stand:{east:-51.62451820231772,north:165.6096825047161,height:-91},mineral:'ordinary-ore',amount:1,pins:workfaceOrePins};
export const originalWaterlineSite={id:'mine1/ore/trace-waterline',
 face:{east:15.039515520708875,north:170.47275846291083,height:-89.95},
 stand:{east:13.982708600472463,north:170.6953772701586,height:-91},mineral:'stardust',amount:2,pins:waterlineOrePins};
type OreSite=typeof ordinary|typeof originalWaterlineSite;
type Point={east:number;north:number;height:number};
export type OriginalOreIntent={action:'mining';operation:'strike'|'pickup';targetId:string};
export type OriginalOreView={hits:0|1|2|3;pickaxe:boolean;coreId?:string};
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const distance=(a:Point,b:Point)=>Math.hypot(a.east-b.east,a.north-b.north,a.height-b.height);
const exact=(v:unknown,p:Point)=>record(v)&&v.layer===domain&&typeof v.east==='number'&&typeof v.north==='number'&&typeof v.height==='number'&&
 distance({east:v.east,north:v.north,height:v.height},p)<.00002;
function coreId(s:string,id:string){
 try{const x=JSON.parse(s);return Array.isArray(x)&&x.length===2&&x[0]===id&&Number.isSafeInteger(x[1])&&x[1]>=0;}
 catch{return false;}
}
export function readOriginalOre(v:unknown,site:OreSite=ordinary):OriginalOreView|undefined{
 const {id,face,stand,mineral,amount}=site;
 if(!record(v)||!record(v.mining)||!Array.isArray(v.mining.targets)||!Array.isArray(v.mining.cores))return;
 const targets=v.mining.targets.filter(x=>record(x)&&x.id===id);
 const t=targets[0];
 if(targets.length!==1||!exact(t.at,face)||t.kind!=='ore'||t.surface!=='rock'||t.mineral!==mineral||t.strikes!==3||
    (t.hits!==0&&t.hits!==1&&t.hits!==2&&t.hits!==3)||t.open!==(t.hits===3))return;
 const c=v.mining.cores.filter(x=>record(x)&&typeof x.id==='string'&&coreId(x.id,id));
 const one=c[0];
 return {hits:t.hits,pickaxe:v.held==='pickaxe',...(t.hits===3&&c.length===1&&exact(one.at,stand)&&one.mineral===mineral&&one.amount===amount?{coreId:one.id as string}:{})};
}
export function originalOreIntent(state:OriginalOreView|undefined,p:Point&{yaw:number},drawn:(stage:number)=>boolean,site:OreSite=ordinary):OriginalOreIntent|undefined{
 const {id,stand,face}=site;
 if(!state)return;
 const core=state.coreId,coord=core?stand:face,delta=Math.hypot(coord.east-p.east,coord.north-p.north);
 if(distance(coord,p)>2||delta>.20&&((coord.east-p.east)*Math.sin(p.yaw)+(coord.north-p.north)*Math.cos(p.yaw))/delta<Math.cos(.34))return;
 if(core&&drawn(4))return {action:'mining',operation:'pickup',targetId:core};
 if(state.hits<3&&state.pickaxe&&drawn(state.hits))return {action:'mining',operation:'strike',targetId:id};
}
export function sameOriginalOreIntent(i:OriginalOreIntent,state:OriginalOreView|undefined,site:OreSite=ordinary){
 return i.action==='mining'&&!!state&&(i.operation==='strike'?i.targetId===site.id&&state.hits<3&&state.pickaxe:
    i.operation==='pickup'&&state.hits===3&&i.targetId===state.coreId);
}
export function createOriginalWorkfaceOre(root:Entity,pool:Pick<ContainerRegistry,'load'|'acquire'|'release'|'disposeInstance'>,error:(e:unknown)=>void,site:OreSite=ordinary){
 const {id,pins,stand,face}=site;
 const keys=pins.map((p,i)=>({assetId:id+'-original-stage-'+i,uri:p.uri,contentHash:p.sha256,byteLength:p.bytes,verifiedPins:[p]}));
 const slots=keys.map((key,i)=>{
   let active:AbortController|undefined,release:(()=>void)|undefined,entity:Entity|undefined,wanted=false,retry=0;
   const update=(show:boolean)=>{
    if(wanted===show&&(active||entity||!show||performance.now()<retry))return;
    wanted=show;
    if(!show){active?.abort();active=undefined;release?.();release=undefined;entity=undefined;return;}
    const c=new AbortController();active=c;
    void pool.load(key,{signal:c.signal}).then(entry=>{
     if(c.signal.aborted||!wanted)return;
     if(!pool.acquire(key))throw Error('original ore container unavailable');
     release=()=>{if(entity)pool.disposeInstance(entry,entity);pool.release(key);};
     const p=i===4?stand:face;entity=entry.instantiate(key.assetId);
     root.addChild(entity);entity.setPosition(p.east,p.height+(i===4?.14:0),-p.north);
    }).catch(e=>{if(!c.signal.aborted){release?.();release=undefined;entity=undefined;retry=performance.now()+5000;error(e)}})
      .finally(()=>{if(active===c)active=undefined});
   };
   return {update,shown:()=>wanted&&!!entity};
 });
 return {shown:(i:number)=>slots[i]?.shown()??false,
   update(view:OriginalOreView|undefined){for(let i=0;i<slots.length;i++)slots[i]!.update(i===4?!!view?.coreId:view?.hits===i);},
   dispose(){for(const s of slots)s.update(false);}};
}
