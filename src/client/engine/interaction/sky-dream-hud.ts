type Dialogue=Readonly<{who:string;handoff:boolean;lines:readonly string[];ticket:string}>;
export function createSkyDreamHud(release:()=>void,finish:()=>boolean,cancel:()=>void){
 const overlay=document.createElement('div'),card=document.createElement('section'),title=document.createElement('h2'),line=document.createElement('p'),next=document.createElement('button'),close=document.createElement('button');
 overlay.style.cssText='position:fixed;inset:0;z-index:80;background:#182b2866;display:flex;align-items:flex-end;justify-content:center;padding:24px;box-sizing:border-box;';
 card.style.cssText='width:min(560px,100%);padding:20px;background:#fff9ed;border:1px solid #b4c2ac;border-radius:16px;color:#304d43;box-shadow:0 8px 36px #182b2866;font-family:SimSun,serif;box-sizing:border-box;';
 title.style.cssText='font-size:20px;margin:0 0 14px;';line.style.cssText='min-height:3em;line-height:1.7;white-space:pre-wrap;';
 for(const b of [next,close]){b.type='button';b.style.cssText='padding:10px 18px;border:1px solid #879d89;border-radius:9px;background:#f3f6ea;color:#304d43;margin-right:10px;cursor:pointer;';}
 close.textContent='暂别';card.append(title,line,next,close);overlay.append(card);document.body.append(overlay);
 overlay.setAttribute('role','dialog');overlay.setAttribute('aria-modal','true');overlay.style.display='none';
 let current:Dialogue|undefined,index=0;
 const hide=()=>{current=undefined;index=0;overlay.style.display='none';};
 const paint=()=>{if(!current)return;title.textContent=current.handoff?'站长的托付':current.who;line.textContent=current.lines[index]??'';next.textContent=index===current.lines.length-1?'确认最后一句':'继续听';};
 next.addEventListener('click',()=>{if(!current)return;if(index+1<current.lines.length){index++;paint();}else if(finish())hide();});
 close.addEventListener('click',()=>{cancel();hide();});
 const escape=(e:KeyboardEvent)=>{if(current&&e.key==='Escape'){cancel();hide();}};
 window.addEventListener('keydown',escape);
 return {sync(d:Dialogue|undefined){if(!d){hide();return;}if(d.ticket===current?.ticket)return;current=d;index=0;release();overlay.style.display='flex';paint();},open:()=>!!current,dispose(){window.removeEventListener('keydown',escape);overlay.remove();}};
}
