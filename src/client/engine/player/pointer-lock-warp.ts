/** Chromium can report the exact inverse of the last pre-lock cursor move
 * after an explicit pointer-lock request. It is a synthetic coordinate warp
 * delivered as a trusted mouse event, not a player look. Only the first
 * exact inverse at the same four-coordinate anchor, before game consumption,
 * is discarded. Never use a wall-clock window: a busy first frame may take
 * arbitrarily long and a later genuine inverse movement must be preserved. */
export type PointerAnchor = Readonly<{
  clientX:number; clientY:number; screenX:number; screenY:number;
}>;
type PointerMovement = PointerAnchor & Readonly<{movementX:number;movementY:number}>;
const equalAnchor=(a:PointerAnchor,b:PointerAnchor)=>
  a.clientX===b.clientX&&a.clientY===b.clientY&&a.screenX===b.screenX&&a.screenY===b.screenY;
export class PointerLockWarpGuard {
  private last?:PointerMovement;
  private armed?:PointerMovement;
  observeUnlocked(e:PointerMovement):void{
    if(![e.clientX,e.clientY,e.screenX,e.screenY,e.movementX,e.movementY].every(Number.isFinite)){this.last=undefined;return;}
    this.last={clientX:e.clientX,clientY:e.clientY,screenX:e.screenX,screenY:e.screenY,movementX:e.movementX,movementY:e.movementY};
  }
  arm(anchor:PointerAnchor):void{
    const last=this.last;this.last=undefined;
    this.armed=last&&(last.movementX!==0||last.movementY!==0)&&equalAnchor(last,anchor)?last:undefined;
  }
  discardLocked(e:PointerMovement):boolean{
    // A zero-delta synthetic notification does not constitute a look.
    if(e.movementX===0&&e.movementY===0)return false;
    const armed=this.armed;this.armed=undefined;
    return !!armed&&equalAnchor(armed,e)&&e.movementX===-armed.movementX&&e.movementY===-armed.movementY;
  }
  consumed():void{this.armed=undefined;}
  cancel(keepUnlocked=false):void{this.armed=undefined;if(!keepUnlocked)this.last=undefined;}
}
