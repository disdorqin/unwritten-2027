/** First-finger ownership for the public mobile two-zone controls. PlayCanvas'
 * general dual-gesture source lets a second finger on the same side reset the
 * joystick and releasing either finger resets both. Keep independent owners
 * for the original 70 CSS-pixel left joystick and right relative-look drag.
 * Never promote a rejected finger; only a fresh down can claim its side. */
type Owner={id:number;x:number;y:number};
type StickFeedback=(position:number[])=>void;
export class OwnedTouchGestures {
  private canvas?:HTMLCanvasElement;
  private left?:Owner;
  private right?:Owner;
  private leftInput:[number,number]=[0,0];
  private rightInput:[number,number]=[0,0];
  constructor(private readonly feedback:StickFeedback){}
  attach(canvas:HTMLCanvasElement):void{
    if(this.canvas===canvas)return;
    this.detach();this.canvas=canvas;
    canvas.addEventListener('pointerdown',this.down);
    canvas.addEventListener('pointermove',this.move);
    canvas.addEventListener('pointerup',this.up);
    canvas.addEventListener('pointercancel',this.cancel);
    canvas.addEventListener('lostpointercapture',this.cancel);
  }
  detach():void{
    const canvas=this.canvas;
    if(canvas){
      canvas.removeEventListener('pointerdown',this.down);canvas.removeEventListener('pointermove',this.move);
      canvas.removeEventListener('pointerup',this.up);canvas.removeEventListener('pointercancel',this.cancel);
      canvas.removeEventListener('lostpointercapture',this.cancel);
    }
    const ids=[this.left?.id,this.right?.id];
    this.left=this.right=undefined;this.leftInput=[0,0];this.rightInput=[0,0];
    this.feedback([-1,-1,-1,-1]);
    this.canvas=undefined;
    for(const id of ids)if(id!==undefined&&canvas?.hasPointerCapture?.(id))try{canvas.releasePointerCapture(id)}catch{/* pointer already ended */}
  }
  read(){
    const rightInput=this.rightInput;this.rightInput=[0,0];
    return {leftInput:[...this.leftInput],rightInput};
  }
  private down=(e:PointerEvent)=>{
    if(e.pointerType!=='touch'||!this.canvas||this.left?.id===e.pointerId||this.right?.id===e.pointerId)return;
    const left=e.clientX<window.innerWidth*.5;
    if(left?this.left:this.right)return;
    const owner={id:e.pointerId,x:e.clientX,y:e.clientY};
    if(left){this.left=owner;this.leftInput=[0,0];this.feedback([owner.x,owner.y,owner.x,owner.y]);}
    else this.right=owner;
    try{this.canvas.setPointerCapture(e.pointerId)}catch{/* capture is optional if the pointer has already ended */}
  };
  private move=(e:PointerEvent)=>{
    if(e.pointerType!=='touch')return;
    if(this.left?.id===e.pointerId){
      const x=e.clientX-this.left.x,y=e.clientY-this.left.y,d=Math.hypot(x,y),s=d>70?70/d:1;
      const dx=x*s,dy=y*s;this.leftInput=[dx/70,dy/70];
      this.feedback([this.left.x,this.left.y,this.left.x+dx,this.left.y+dy]);
    }else if(this.right?.id===e.pointerId){
      this.rightInput[0]+=e.clientX-this.right.x;this.rightInput[1]+=e.clientY-this.right.y;
      this.right.x=e.clientX;this.right.y=e.clientY;
    }
  };
  private finish(e:PointerEvent,cancel:boolean){
    // lostpointercapture can be delivered without pointerType. Identity is
    // sufficient to clear an existing owner and cannot claim a new one.
    let owned=false;
    if(this.left?.id===e.pointerId){this.left=undefined;this.leftInput=[0,0];this.feedback([-1,-1,-1,-1]);owned=true;}
    if(this.right?.id===e.pointerId){this.right=undefined;if(cancel)this.rightInput=[0,0];owned=true;}
    if(owned&&this.canvas?.hasPointerCapture?.(e.pointerId))try{this.canvas.releasePointerCapture(e.pointerId)}catch{/* pointer already ended */}
  }
  private up=(e:PointerEvent)=>this.finish(e,false);
  private cancel=(e:PointerEvent)=>this.finish(e,true);
}
