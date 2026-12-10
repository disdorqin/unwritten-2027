import {cleanTownChatText,parseTownChat,type TownChatScope} from '../../../../tools/voxel-tavern/town-blockout/town-chat';
import {acceptsGameplayKey} from './input';

/** Original chat channels and limits on the single formal Presence host.
 * Sending is a transport acceptance, never a claimed server delivery. */
export function createTownChatHud(o:{canvas:HTMLCanvasElement;release:()=>void;send:(text:string,scope:TownChatScope)=>boolean;available:()=>boolean}){
 const toggle=document.querySelector<HTMLButtonElement>('#town-chat-toggle')!;
 const panel=document.getElementById('town-chat')!,form=document.querySelector<HTMLFormElement>('#town-chat-form')!;
 const field=document.querySelector<HTMLInputElement>('#town-chat-text')!,channel=document.querySelector<HTMLSelectElement>('#town-chat-channel')!;
 const log=document.getElementById('town-chat-log')!,status=document.getElementById('town-chat-status')!,close=document.getElementById('town-chat-close')!;
 let connected=false,tokens=2,tokenAt=performance.now(),composing=false;
 const append=(speaker:string,message:string,scope:TownChatScope)=>{
   const row=document.createElement('div'),name=document.createElement('bdi');
   name.textContent=speaker;row.append(scope==='near'?'[近场] ':'[本域] ',name,'：',message);
   log.append(row);while(log.childElementCount>12)log.firstElementChild?.remove();log.scrollTop=log.scrollHeight;
 };
 const hide=()=>{panel.hidden=true;toggle.setAttribute('aria-expanded','false');field.blur();};
 const show=()=>{if(!connected||!o.available())return;o.release();panel.hidden=false;toggle.setAttribute('aria-expanded','true');status.textContent='';field.focus({preventScroll:true});};
 const onToggle=()=>{if(panel.hidden)show();else hide();};
 const onKey=(e:KeyboardEvent)=>{
   if(!panel.hidden&&e.key==='Escape'&&!e.isComposing&&e.keyCode!==229){e.preventDefault();e.stopPropagation();hide();o.canvas.focus({preventScroll:true});return;}
   if(e.key==='Enter'&&!e.repeat&&acceptsGameplayKey(e,o.canvas)&&panel.hidden&&connected&&o.available()){
    e.preventDefault();show();
   }
 };
 const limit=()=>{if([...field.value].length>100)field.value=[...field.value].slice(0,100).join('');};
 const onInput=(e:Event)=>{if(!composing&&!(e as InputEvent).isComposing)limit();};
 const onCompositionStart=()=>{composing=true;};
 const onCompositionEnd=()=>{composing=false;limit();};
 const submit=(e:Event)=>{
  e.preventDefault();if(composing||!connected||!o.available()||panel.hidden)return;
  const message=cleanTownChatText(field.value);if(!message)return;
  const now=performance.now();tokens=Math.min(2,tokens+(now-tokenAt)/1500);tokenAt=now;
  if(tokens<1){status.textContent='发送过快，请稍后再试';return;}
  const scope:TownChatScope=channel.value==='near'?'near':'town';
  if(!o.send(message,scope)){status.textContent='连接暂不可用，消息未发送';return;}
  tokens--;append('你（已提交）',message,scope);field.value='';status.textContent='';field.focus({preventScroll:true});
 };
 const onClose=()=>{hide();o.canvas.focus({preventScroll:true});};
 toggle.addEventListener('click',onToggle);close.addEventListener('click',onClose);form.addEventListener('submit',submit);
 field.addEventListener('input',onInput);field.addEventListener('compositionstart',onCompositionStart);field.addEventListener('compositionend',onCompositionEnd);
 window.addEventListener('keydown',onKey,true);
 return {
  setConnected(value:boolean){if(connected===value)return;connected=value;toggle.disabled=!value;
   if(value){tokens=2;tokenAt=performance.now();}else{hide();field.value='';log.replaceChildren();}},
  receive(value:unknown){const m=parseTownChat(value);if(connected&&m)append(m.name,m.text,m.scope);},
  dispose(){hide();toggle.removeEventListener('click',onToggle);close.removeEventListener('click',onClose);form.removeEventListener('submit',submit);
   field.removeEventListener('input',onInput);field.removeEventListener('compositionstart',onCompositionStart);field.removeEventListener('compositionend',onCompositionEnd);window.removeEventListener('keydown',onKey,true);}
 };
}
