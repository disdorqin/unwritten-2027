/** Exact first stage of original town palace puzzle, sourced from the
 * original forecourt and castle door transforms. ENH metres. */
import source from './original-ice-palace-puzzle-pin.json' with {type:'json'};
export type PalaceFoot=Readonly<{east:number;north:number;height:number}>;
type Box=Readonly<{min:readonly number[];max:readonly number[]}>;
export type IcePuzzleAction=Readonly<{kind:'push';index:number}|{kind:'key'}|{kind:'throne'}>;
export type IcePuzzleState=Readonly<{revision:number;positions:readonly PalaceFoot[];key:boolean;throne:boolean;platePressed:boolean;grottoOpen:boolean;offer:IcePuzzleAction|null}>;
export const icePuzzleSource=source;
export const palaceScope=(p:PalaceFoot)=>Number.isFinite(p.east)&&Number.isFinite(p.north)&&Number.isFinite(p.height)&&Math.abs(p.east-484)<=34&&Math.abs(p.north-72)<=36;
export const nearPalaceSite=(a:PalaceFoot,b:PalaceFoot,reach:number,heightTolerance=.45)=>Math.abs(a.height-b.height)<=heightTolerance&&Math.hypot(a.east-b.east,a.north-b.north)<=reach;
export function palaceBlockPosition(index:number,fraction:number):PalaceFoot{
 const b=source.blocks[index];if(!b||!Number.isFinite(fraction)||fraction<0||fraction>1)throw RangeError('invalid palace block fraction');
 return {east:b.home.east+(b.target.east-b.home.east)*fraction,north:b.home.north+(b.target.north-b.home.north)*fraction,height:b.home.height};
}
export function palaceFootHitsBox(p:PalaceFoot,b:Box,radius=source.bodyRadius,height=1.8){
 return p.height+.025<b.max[2]!&&p.height+height-.025>b.min[2]!&&
  Math.hypot(Math.max(b.min[0]!-p.east,p.east-b.max[0]!,0),Math.max(b.min[1]!-p.north,p.north-b.max[1]!,0))<radius;
}
export function palaceBlockBox(p:PalaceFoot):Box{
 const r=source.blockHalfWidth;return {min:[p.east-r,p.north-r,p.height],max:[p.east+r,p.north+r,p.height+1.2]};
}
export function palaceBlockSweepBox(a:PalaceFoot,b:PalaceFoot):Box{
 const x=palaceBlockBox(a),y=palaceBlockBox(b);return {min:x.min.map((v,i)=>Math.min(v,y.min[i]!)),max:x.max.map((v,i)=>Math.max(v,y.max[i]!))};
}
export function icePuzzleBlocked(p:PalaceFoot,state:IcePuzzleState,radius=source.bodyRadius,height=1.8){
 if(!palaceScope(p))return false;
 for(const [name,b]of Object.entries(source.doors)){
  if(name==='grotto'&&state.grottoOpen||name==='throne'&&state.throne)continue;
  if(palaceFootHitsBox(p,b,radius,height))return true;
 }
 return state.positions.some(b=>palaceFootHitsBox(p,palaceBlockBox(b),radius,height));
}
export const emptyIcePuzzleState=():IcePuzzleState=>({revision:0,positions:source.blocks.map((_,i)=>palaceBlockPosition(i,0)),key:false,throne:false,platePressed:false,grottoOpen:false,offer:null});
const object=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==='object'&&!Array.isArray(x);
const nat=(x:unknown):x is number=>Number.isSafeInteger(x)&&Number(x)>=0;
export function readIcePuzzleAction(raw:unknown):IcePuzzleAction|undefined{
 if(!object(raw))return;
 const keys=Object.keys(raw).sort().join(',');
 if(raw.kind==='push'&&keys==='index,kind'&&nat(raw.index)&&raw.index<3)return {kind:'push',index:raw.index};
 if(keys==='kind'&&(raw.kind==='key'||raw.kind==='throne'))return {kind:raw.kind};
}
export function sameIcePuzzleAction(a:IcePuzzleAction|undefined|null,b:IcePuzzleAction|undefined|null){return !!a&&!!b&&a.kind===b.kind&&(a.kind!=='push'||b.kind==='push'&&a.index===b.index);}
export function readIcePuzzleState(raw:unknown):IcePuzzleState|undefined{
 if(!object(raw)||Object.keys(raw).sort().join(',')!=='grottoOpen,key,offer,platePressed,positions,revision,throne'||
     !nat(raw.revision)||typeof raw.key!=='boolean'||typeof raw.throne!=='boolean'||raw.throne&&!raw.key||
     typeof raw.platePressed!=='boolean'||typeof raw.grottoOpen!=='boolean'||raw.platePressed&&!raw.grottoOpen||
     !Array.isArray(raw.positions)||raw.positions.length!==3)return;
 const positions:PalaceFoot[]=[];
 for(const [i,v]of raw.positions.entries()){
  if(!object(v)||Object.keys(v).sort().join(',')!=='east,height,north'||![v.east,v.north,v.height].every(n=>typeof n==='number'&&Number.isFinite(n)))return;
  const p=v as PalaceFoot,b=source.blocks[i]!,minE=Math.min(b.home.east,b.target.east),maxE=Math.max(b.home.east,b.target.east),minN=Math.min(b.home.north,b.target.north),maxN=Math.max(b.home.north,b.target.north);
  if(p.east<minE-1e-7||p.east>maxE+1e-7||p.north<minN-1e-7||p.north>maxN+1e-7||Math.abs(p.height-b.home.height)>1e-7)return;
  positions.push({...p});
 }
 const offer=raw.offer===null?null:readIcePuzzleAction(raw.offer);if(offer===undefined||offer?.kind==='key'&&raw.key||offer?.kind==='throne'&&(!raw.key||raw.throne))return;
 return {revision:raw.revision,positions,key:raw.key,throne:raw.throne,platePressed:raw.platePressed,grottoOpen:raw.grottoOpen,offer};
}
