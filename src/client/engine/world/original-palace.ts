/** Original R30 palace: one atomic V/S owner, exact stair height, conservative
 * source-surveyed capsule cells and live server vault/guardian presentation.
 * No local loot, gate authorization, or combat state is manufactured. */
import type {Material,MeshInstance} from 'playcanvas';
import type {CompiledRegistry,CompiledChunk} from './domain-loader';
import type {SupportSurfaceProvider} from '../physics/support';
import type {VerifiedVisualPin} from '../assets/verified-texture-pool';
import type {DeepGameplayView} from '../network/underground-deep-gameplay';
import {r30DeepFrames,r30LayerLocal,r30LayerWorld} from '../../../../tools/voxel-tavern/town-blockout/town-c-r30-deep-layer-contract';
import {guardianBody,guardianTargets} from '../../../shared/vault-guardian-protocol';
import {originalPalacePins} from '../../../shared/original-palace-pins';
export {originalPalacePins};
const frame=r30DeepFrames.minus190,h=frame.worldOffset.height;
export const originalPalaceDomain='underground/palace',originalPalaceChunk='original-palace-r1',originalPalaceDynamicRoot=originalPalaceChunk+'.dynamic';
export const originalPalaceRequiredNodes=Object.freeze(['palace-vault-blind-backing','r30-vault-interior','u11-vault-door-leaves','u11-vault-original-dressing','vault-guardian','guardian/body','guardian/hip','guardian/arm-0','guardian/arm-1','guardian/sweep-warning','guardian/throw-warning','vault/navigation-core',...guardianTargets.map(t=>t.id)]);
type Grid={step:number;x0:number;n0:number;nx:number;nz:number;closedCells:number;openCells:number;rows:number[][]};
function decode(g:Grid){
 if(!g||JSON.stringify([g.x0,g.n0,g.step,g.nx,g.nz])!==JSON.stringify([-22.2,0,.2,222,835])||g.closedCells!==49811||g.openCells!==64381||!Array.isArray(g.rows)||g.rows.length!==g.nz)throw Error('palace grid identity');
 const data=new Uint16Array(g.nx*g.nz);let closed=0,open=0;
 for(let j=0;j<g.nz;j++){
  const row=g.rows[j]!;if(!Array.isArray(row)||row.length%3)throw Error('palace grid ranges');let last=-1;
  for(let k=0;k<row.length;k+=3){
   const a=row[k]!,b=row[k+1]!,c=row[k+2]!,lo=Math.floor(c/100),hi=c%100;
   if(!Number.isInteger(a)||!Number.isInteger(b)||!Number.isInteger(c)||a<=last||a<0||b<a||b>=g.nx||![0,18,32].includes(lo)||![18,32].includes(hi)||hi<lo)throw Error('palace invalid grid range');
   data.fill(c,j*g.nx+a,j*g.nx+b+1);if(lo)closed+=b-a+1;open+=b-a+1;last=b;
  }
 }
 if(closed!==g.closedCells||open!==g.openCells)throw Error('palace support count');
 return (e:number,n:number)=>{const i=Math.floor((e-g.x0)/g.step+1e-8),j=Math.floor((n-g.n0)/g.step+1e-8);return i>=0&&i<g.nx&&j>=0&&j<g.nz?data[j*g.nx+i]:undefined;};
}
function palaceState(view:DeepGameplayView|undefined){
 const open=view?.vault?.open===true,g=view?.guardian;
 const yielded=open||g?.pose==='yielded'||g?.pose==='yielding';
 return {open,g,yielded,guardianVisible:!!g||open};
}
export function originalGuardianBlocks(view:DeepGameplayView|undefined,e:number,n:number,radius:number){
 const {guardianVisible,yielded}=palaceState(view);
 return guardianVisible&&Math.hypot(Math.max(0,Math.abs(e-(yielded?5:0))-1.8),Math.max(0,Math.abs(n-guardianBody.north)-1.25))<radius;
}
export async function loadOriginalPalace(signal:AbortSignal,readView:()=>DeepGameplayView|undefined,get=async(u:string,s:AbortSignal)=>{const r=await fetch(u,{signal:s});if(!r.ok)throw Error('original palace '+r.status);return r.arrayBuffer()}){
 const {visual,support}=originalPalacePins,bytes=await get(support.uri+'?v='+support.sha256,signal);signal.throwIfAborted();
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
 if(bytes.byteLength!==support.bytes||hash!==support.sha256)throw Error('original palace support pin mismatch');
 const p=JSON.parse(new TextDecoder().decode(bytes));
 if(p.schema!==1||p.authority!=='none'||p.encoding!=='closed-open-decimetres'||JSON.stringify(p.frame)!==JSON.stringify(frame))throw Error('original palace source identity');
 const grid=decode(p.grid);
 function cell(e:number,n:number){
  const q=r30LayerLocal(frame,{east:e,north:n,height:h}),code=grid(q.east,q.north);
  if(code===undefined)return;
  const view=readView(),open=view?.vault?.open===true,clear=(open?code%100:Math.floor(code/100))/10;
  const floor=h-Math.min(16,Math.max(0,Math.floor(q.north+1e-9)))*.15;
  return {q,clear,floor,view};
 }
 const corners=[[-23,-2],[-23,168],[23,-2],[23,168]].map(([east,north])=>r30LayerWorld(frame,{east:east!,north:north!,height:0}));
 const bounds={west:Math.min(...corners.map(p=>p.east)),east:Math.max(...corners.map(p=>p.east)),south:Math.min(...corners.map(p=>p.north)),north:Math.max(...corners.map(p=>p.north)),bottomH:h-3,topH:h+15};
 const chunkId=originalPalaceChunk,domainId=originalPalaceDomain,instanceId=chunkId+'.0';
 const surface:SupportSurfaceProvider={id:chunkId+'.floor',chunkId,domainId,instanceId,sourceResource:support,bounds:{...bounds,bottomH:h-2.42,topH:h+.02},
  sample(e,n){const c=cell(e,n);return c?.clear&&!originalGuardianBlocks(c.view,c.q.east,c.q.north,.27)?{heightH:c.floor,normal:[0,0,1]}:null;},
  walkSupport(q){const c=cell(q.east,q.north);return !c?undefined:c.clear&&q.radius<=.27&&!originalGuardianBlocks(c.view,c.q.east,c.q.north,q.radius)&&Math.abs(q.standH-c.floor)<=q.maxStep+1e-6?c.floor:null;},
  blocksBody(q){const c=cell(q.east,q.north);return !!c&&(!c.clear||q.radius>.27||originalGuardianBlocks(c.view,c.q.east,c.q.north,q.radius)||q.standH<c.floor-.025||q.standH+q.bodyHeight>c.floor+c.clear);}
 };
 const transform={position:[frame.worldOffset.east,frame.worldOffset.north,h] as [number,number,number],rotation:[0,0,Math.sin(frame.yaw/2),Math.cos(frame.yaw/2)] as [number,number,number,number],scale:[1,1,1] as [number,number,number]};
 const chunk:CompiledChunk={chunkId,domainId,bounds:{min:[bounds.west,bounds.south,bounds.bottomH],max:[bounds.east,bounds.north,bounds.topH]},
  assets:visual.map(p=>({assetId:chunkId+'.'+p.id+'.asset',kind:p.id==='dynamic'?'dynamic-interactive':'fixed-static',revision:p.sha256,visual:{materialFamily:'original-palace',lods:[{level:0,uri:p.uri,sha256:p.sha256,byteLength:p.bytes}]},collision:p.id==='0'?{uri:'source-grid://'+chunkId,supportRequired:true}:{uri:'',supportRequired:false}})),
  instances:visual.map(p=>({assetId:chunkId+'.'+p.id+'.asset',instanceId:chunkId+'.'+p.id,chunkId,domainId,transform}))};
 const registry:CompiledRegistry={schemaVersion:1,domainId,chunks:[chunk]};
 return {registry,visualDependencies:new Map<string,readonly VerifiedVisualPin[]>(visual.map(p=>[p.uri,[p]])),sourceGridSurfaces:new Map([[chunkId,surface]])};
}
type ArtNode={enabled:boolean;render?:{meshInstances:readonly MeshInstance[]};setLocalPosition(x:number,y:number,z:number):unknown;setLocalScale(x:number,y:number,z:number):unknown;setLocalEulerAngles(x:number,y:number,z:number):unknown};
type ArtRoot={findByName(name:string):ArtNode|null};
const cache=new WeakMap<ArtRoot,{nodes:Map<string,ArtNode>;originalMaterials:Map<MeshInstance,Material|null>;dark?:Material|null;view?:DeepGameplayView;initialized:boolean}>();
/** Call once on the off-scene instantiated entity (undefined view = closed)
 * and subsequently before rendering from the current private snapshot. */
export function syncOriginalPalaceArt(root:ArtRoot|undefined,view:DeepGameplayView|undefined){
 if(!root)return false;
 let c=cache.get(root);
 if(!c){
  const nodes=new Map<string,ArtNode>();
  for(const n of originalPalaceRequiredNodes){const node=root.findByName(n);if(!node)return false;nodes.set(n,node);}
  const originalMaterials=new Map<MeshInstance,Material|null>();
  for(const t of guardianTargets)for(const mesh of nodes.get(t.id)?.render?.meshInstances??[])originalMaterials.set(mesh,mesh.material);
  c={nodes,originalMaterials,dark:nodes.get('guardian/hip')?.render?.meshInstances[0]?.material,initialized:false};cache.set(root,c);
 }
 if(c.initialized&&c.view===view)return true;
 const node=(n:string)=>c!.nodes.get(n)!;
 const {open,g,yielded,guardianVisible}=palaceState(view);
 node('palace-vault-blind-backing').enabled=!open;node('u11-vault-door-leaves').enabled=!open;
 node('r30-vault-interior').enabled=open;node('u11-vault-original-dressing').enabled=open;
 // Original core remains a display after claim; the interaction bridge alone
 // removes the claim offer. Never animate or grant the core locally.
 node('vault/navigation-core').enabled=open;
 node('vault-guardian').enabled=guardianVisible;
 const body=node('guardian/body');body.setLocalPosition(yielded?5:0,guardianBody.height,-guardianBody.north);
 body.setLocalScale(1,yielded||g?.pose==='kneeling'?.68:1,1);
 body.setLocalEulerAngles(0,yielded?-.36*180/Math.PI:0,0);
 for(const [i,n] of ['guardian/arm-0','guardian/arm-1'].entries())node(n).setLocalEulerAngles(0,0,g?.warning?.kind==='sweep'?(i===0?-.85:.85)*180/Math.PI:0);
 const stage=g?.stage??1;
 for(const t of guardianTargets){
  const active=stage===1?t.kind==='joint':stage===2?t.kind==='armour':t.kind==='stone-core'||t.kind==='ice-core';
  const target=node(t.id);
  target.enabled=!yielded&&g?.pose==='fighting'&&active;
  const lit=stage!==3||g?.coreWindow==='both'||g?.coreWindow===(t.kind==='stone-core'?'stone':'ice');
  // Reuse the original dark/bright materials per mesh instance, never mutate
  // shared decoded materials or create a material per snapshot/frame.
  for(const mesh of target.render?.meshInstances??[]){const desired=!lit&&c.dark?c.dark:c.originalMaterials.get(mesh);if(desired&&mesh.material!==desired)mesh.material=desired;}
 }
 const sweep=node('guardian/sweep-warning'),throwRing=node('guardian/throw-warning');
 sweep.enabled=!yielded&&g?.warning?.kind==='sweep';
 const impact=g?.warning?.kind==='throw'?g.warning.impact:undefined;throwRing.enabled=!yielded&&!!impact;
 if(impact)throwRing.setLocalPosition(impact[0],impact[2]+.06,-impact[1]);
 c.view=view;c.initialized=true;return true;
}
