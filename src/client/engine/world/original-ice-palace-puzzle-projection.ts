/** Original source puzzle V/S projection. Dynamic snow blocks are the three
 * exact original GPU instances split only at node level. No second floor. */
import type {Entity,GraphNode} from 'playcanvas';
import type {SupportIndex} from '../physics/support';
import {icePuzzleSource as source,emptyIcePuzzleState,icePuzzleBlocked,type IcePuzzleState} from '../../../shared/ice-palace-puzzle';
const bound={west:450,east:518,south:36,north:108,bottomH:11.8,topH:15};
export function createOriginalIcePalacePuzzleProjection(support:SupportIndex,read:()=>IcePuzzleState|undefined){
 let fore:Entity|undefined,core:Entity|undefined,release:(()=>void)|undefined,ready=false;
 let door:GraphNode|null|undefined,key:GraphNode|null|undefined,throne:GraphNode|null|undefined,blocks:(GraphNode|null)[]=[];
 let last='';
 const current=()=>ready?read()??emptyIcePuzzleState():emptyIcePuzzleState();
 // All static world source support remains independently mounted. Only
 // the previously omitted door/block body boxes are owned here.
 release=support.registerSurface({id:'original-town-ice-palace-dynamic',domainId:'town',bounds:bound,obstacleOnly:true,
  sample:()=>null,blocksBody:q=>icePuzzleBlocked({east:q.east,north:q.north,height:q.standH},current(),q.radius,q.bodyHeight)});
 return {
  sync(f:Entity|undefined,c:Entity|undefined){
   if(f!==fore||c!==core){
    fore=f;core=c;ready=false;last='';door=undefined;key=undefined;throne=undefined;blocks=[];
    if(fore&&core){door=fore.findByName('石窟冰门');key=fore.findByName('石窟冰钥匙');throne=core.findByName('Ice palace throne door');blocks=source.blocks.map(b=>fore!.findByName(b.name));}
    ready=!!door&&!!key&&!!throne&&blocks.length===3&&blocks.every(Boolean);
   }
   if(!ready||!door||!key||!throne)return;
   const s=current(),signature=JSON.stringify([s.positions,s.grottoOpen,s.key,s.throne]);if(signature===last)return;last=signature;
   // Original old activity hides the actual leaf/key; no invented alternate
   // pivot or translation. Snow block bottom is original foot plus .6.
   door.enabled=!s.grottoOpen;key.enabled=!s.key;throne.enabled=!s.throne;
   for(let i=0;i<blocks.length;i++){const p=s.positions[i]!;blocks[i]!.setPosition(p.east,p.height+.6,-p.north);}
  },
  ready:()=>ready,dispose(){release?.();release=undefined;fore=undefined;core=undefined;ready=false;}
 };
}
