import type {SkyDreamConversation} from '../network/sky-dream-bridge';
/** Native UI, no progression is recorded here. A final click sends the
 * original private ticket; dismissal never counts as reading the last line. */
export function createSkyDreamHud(panel:HTMLElement,release:()=>void,send:(action:'finish'|'cancel')=>boolean){
 const who=panel.querySelector<HTMLElement>('[data-dream-who]')!,line=panel.querySelector<HTMLElement>('[data-dream-line]')!,next=panel.querySelector<HTMLButtonElement>('[data-dream-next]')!,close=panel.querySelector<HTMLButtonElement>('[data-dream-close]')!;
 let current:SkyDreamConversation|undefined,index=0;
 const clear=()=>{current=undefined;index=0;panel.hidden=true;};
 const paint=()=>{if(!current)return;who.textContent=current.who;line.textContent=current.lines[index]!;next.textContent=index+1===current.lines.length?'确认最后一句':'继续';};
 const cancel=()=>{if(current)send('cancel');clear();release();};
 const advance=()=>{if(!current)return;if(index+1<current.lines.length){index++;paint();return;}if(send('finish')){clear();release();}};
 const key=(e:KeyboardEvent)=>{if(current&&e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();cancel();}};
 const visibility=()=>{if(document.hidden)cancel();};
 next.addEventListener('click',advance);close.addEventListener('click',cancel);window.addEventListener('keydown',key,true);document.addEventListener('visibilitychange',visibility);
 return {open:()=>!!current,sync(v:SkyDreamConversation|undefined){if(!v){if(current)clear();return;}if(current?.ticket.id===v.ticket.id)return;current=v;index=0;release();panel.hidden=false;paint();next.focus({preventScroll:true});},dispose(){clear();next.removeEventListener('click',advance);close.removeEventListener('click',cancel);window.removeEventListener('keydown',key,true);document.removeEventListener('visibilitychange',visibility);}};
}
