/** Small held-key adapter for touch screens. Visibility is controlled by the
 * caller's authoritative scene lease; this element never grants mission input. */
const codes=['KeyA','KeyW','KeyS','KeyD','KeyR','KeyF','ArrowLeft','ArrowRight','ArrowUp','ArrowDown','KeyZ','KeyX','Space'] as const;
export function createSpaceMissionTouchControls(root:HTMLElement|null,input:{keyDown:(code:string)=>boolean;keyUp:(code:string)=>boolean},touch:()=>boolean){
 if(!root)return {update(_active:boolean){},destroy(){}};
 const container=root;
 const buttons=[...container.querySelectorAll<HTMLButtonElement>('[data-space-code]')];
 if(buttons.length!==codes.length||buttons.some((b,i)=>b.dataset.spaceCode!==codes[i]))throw Error('space touch control markup mismatch');
 let enabled=false;
 const pressed=new Set<HTMLButtonElement>();
 function release(button:HTMLButtonElement){if(!pressed.delete(button))return;input.keyUp(button.dataset.spaceCode!);try{button.releasePointerCapture(Number(button.dataset.pointerId));}catch{}}
 for(const button of buttons){
  button.addEventListener('pointerdown',event=>{
   if(!enabled||!event.isTrusted||event.button!==0||pressed.has(button))return;
   event.preventDefault();button.dataset.pointerId=String(event.pointerId);
   try{button.setPointerCapture(event.pointerId);}catch{}
   if(input.keyDown(button.dataset.spaceCode!))pressed.add(button);
  });
  for(const type of ['pointerup','pointercancel','lostpointercapture'] as const)button.addEventListener(type,()=>release(button));
 }
 function update(active:boolean){
  enabled=active&&touch();container.hidden=!enabled;
  if(!enabled)for(const b of [...pressed])release(b);
 }
 return {update,destroy(){update(false);container.remove();}};
}
