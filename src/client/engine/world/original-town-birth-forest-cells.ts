import type {Entity} from 'playcanvas';
import {createPinnedHorizonVisual,type PinnedHorizonPool} from './pinned-horizon-visual';
import manifest from './original-town-birth-forest-cells-pin.json';

export const originalTownBirthForestCellPins=manifest.cells.flatMap(cell=>[cell.far,cell.near].map(p=>({
  uri:p.uri,sha256:p.sha256,bytes:p.bytes,kind:'V' as const,
})));
const cellSize=manifest.cellSizeM;
export function originalTownForestCellDistance(east:number,north:number,x:number,n:number){
  const e0=x*cellSize,n0=n*cellSize;
  return Math.hypot(Math.max(0,e0-east,east-e0-cellSize),Math.max(0,n0-north,north-n0-cellSize));
}
export function originalTownForestCellWantsWide(distance:number,wasWide:boolean){
  return wasWide?distance>=manifest.nearBelowM:distance>manifest.wideAboveM;
}
/** The four original birth-bank V leases, not traversal or support. A pending
 * or failed detail tier keeps the matching far tier shown, never a blank gap. */
export function createOriginalTownBirthForestCells(world:Entity,pool:PinnedHorizonPool,error:(e:unknown)=>void,now?:()=>number){
  const cells=manifest.cells.map((cell,i)=>{
    function make(tier:'far'|'near'){
      const pin=originalTownBirthForestCellPins[i*2+(tier==='near'?1:0)]!;
      return createPinnedHorizonVisual(world,pool,{assetId:'original-town-forest-'+cell.x+'-'+cell.n+'-'+tier,
        uri:pin.uri,contentHash:pin.sha256,byteLength:pin.bytes,verifiedPins:[pin]},error,now);
    }
    return {x:cell.x,n:cell.n,far:make('far'),near:make('near'),wantsWide:false};
  });
  let started=false,wasVisible=false;
  return {
    update(active:boolean,east:number,north:number,visible=active){
      // The first certified ground frame can start one hidden bank resource
      // while the skyline is still decoding. Do not flood the mount queue,
      // change terrain authority, or show a partial horizon.
      const wasShown=wasVisible;
      wasVisible=active&&visible;
      if(active&&!visible&&wasShown){
        for(const c of cells){c.wantsWide=false;c.far.update(false);c.near.update(false);}
        started=true;
        return;
      }
      if(active&&!visible&&!started&&Number.isFinite(east)&&Number.isFinite(north)){
        started=true;
        let nearest=cells[0]!,best=Infinity;
        for(const c of cells){
          const distance=originalTownForestCellDistance(east,north,c.x,c.n);
          if(distance<best){best=distance;nearest=c;}
        }
        nearest.far.update(true,false);
        return;
      }
      if(active&&!visible)return;
      if(!active)started=false;
      for(const c of cells){
        if(!active||!Number.isFinite(east)||!Number.isFinite(north)){
          c.wantsWide=false;c.far.update(false);c.near.update(false);continue;
        }
        const distance=originalTownForestCellDistance(east,north,c.x,c.n);
        c.wantsWide=originalTownForestCellWantsWide(distance,c.wantsWide);
        const showNear=c.near.isReady()&&(!c.wantsWide||!c.far.isReady());
        // On a cold entry some detail may finish before far. Show it only
        // after the next synchronous tick; its async attach is always hidden.
        // Keep the far tier resident while near is shown for immediate exit.
        if(showNear){
          c.far.update(true,false);c.near.update(true,true);
        }else{
          c.near.update(!c.wantsWide||distance<manifest.wideAboveM,false);
          c.far.update(true,true);
        }
      }
    },
    dispose(){for(const c of cells){c.far.dispose();c.near.dispose();}},
  };
}
