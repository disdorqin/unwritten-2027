import './town-opening-artwork.css';
import frameManifest from './opening-keyframes/manifest.json';

// Asset URLs only; eager Vite URL modules do not load or decode images.
const assets=import.meta.glob<string>('./opening-keyframes/*.webp',{
  eager:true,query:'?url&no-inline',import:'default',
});
const frames=frameManifest.frames.map(row=>({...row,url:assets['./opening-keyframes/'+row.file]}))
  .filter((row):row is typeof row&{url:string}=>typeof row.url==='string');
type Connection=EventTarget&{saveData?:boolean;effectiveType?:string};

export function openingFrameOrder(progress:number,reduced:boolean,previous:number,frameCount:number):number[]{
  if(!Number.isFinite(frameCount)||frameCount<1)return [];
  if(reduced)return [0];
  const p=Number.isFinite(progress)?Math.max(0,Math.min(.999,progress)):0;
  const byScene=Math.min(Math.ceil(frameCount/2)-1,Math.floor(p*Math.ceil(frameCount/2)))*2;
  const next=byScene+(previous===byScene?1:0);
  return next<frameCount&&next!==byScene?[next,byScene]:[byScene,...(byScene+1<frameCount?[byScene+1]:[])];
}

/** Optional art observes existing real app loading. It neither awaits nor
 * modifies startup, progress, cache warmup, error recovery, or controls. */
export function mountTownOpeningArtwork(vista:HTMLElement,loading:HTMLElement,progress:HTMLProgressElement){
  if(!vista||!loading||!progress||!frames.length||typeof window.matchMedia!=='function'||typeof MutationObserver!=='function')return;
  const motion=matchMedia('(prefers-reduced-motion: reduce)'),data=matchMedia('(prefers-reduced-data: reduce)');
  const connection=(navigator as Navigator&{connection?:Connection}).connection;
  const saveData=()=>!!(data.matches||connection?.saveData||/^(?:slow-)?2g$/.test(connection?.effectiveType??''));
  const bad=new Set<number>();
  // Visit all six places before showing a second angle. The sequence
  // keeps advancing when real loading progress is between milestones.
  const indices=frames.map((_,i)=>i);
  const reel=[...indices.filter(i=>i%2===0),...indices.filter(i=>i%2===1)];
  let timer:number|undefined,cleanup:number|undefined;
  let pending:HTMLImageElement|undefined,displayed:HTMLImageElement|undefined,leaving:HTMLImageElement|undefined;
  let previous=-1;
  const active=()=>!loading.hidden&&!vista.hidden&&!document.hidden&&!saveData();
  function discard(image:HTMLImageElement|undefined){
    if(!image)return;
    image.onload=null;image.onerror=null;image.removeAttribute('src');image.remove();
  }
  function cancelPending(){
    if(timer!==undefined)window.clearTimeout(timer);
    timer=undefined;discard(pending);pending=undefined;
  }
  function cancelFade(){
    if(cleanup!==undefined)window.clearTimeout(cleanup);
    cleanup=undefined;discard(leaving);leaving=undefined;
  }
  function clearArt(){
    cancelPending();cancelFade();discard(displayed);displayed=undefined;previous=-1;
    vista.classList.remove('town-opening-has-image');
  }
  function schedule(delay:number){
    if(timer!==undefined||pending||leaving||!active()||(motion.matches&&displayed))return;
    timer=window.setTimeout(()=>{timer=undefined;next();},delay);
  }
  function next(){
    if(!active()||pending||leaving||(motion.matches&&displayed))return;
    const j=reel.indexOf(previous);
    const choices=motion.matches?[0]:j<0?
      [...openingFrameOrder(progress.value,false,-1,frames.length),...reel]:
      [...reel.slice(j+1),...reel.slice(0,j)];
    const index=choices.find(i=>i!==previous&&!bad.has(i));
    if(index===undefined)return;
    const row=frames[index];
    const image=new Image(row.width,row.height);
    image.className='town-opening-keyframe';image.alt='';image.decoding='async';image.fetchPriority='low';
    pending=image;
    image.onload=()=>{
      if(pending!==image)return;
      pending=undefined;
      if(!active()||(motion.matches&&displayed)){discard(image);return;}
      leaving=displayed;displayed=image;previous=index;
      vista.classList.add('town-opening-has-image');
      vista.append(image);
      if(motion.matches||!leaving){cancelFade();schedule(3600);return;}
      leaving.classList.add('town-opening-keyframe-leaving');
      cleanup=window.setTimeout(()=>{cancelFade();schedule(3000);},600);
    };
    image.onerror=()=>{
      if(pending!==image)return;
      pending=undefined;bad.add(index);discard(image);
      // Keep any good frame, otherwise the original CSS illustration.
      schedule(250);
    };
    image.src=row.url;
  }
  function update(){
    vista.classList.toggle('town-opening-no-motion',saveData()||motion.matches);
    if(loading.hidden||vista.hidden||saveData()){
      clearArt();return;
    }
    if(document.hidden){cancelPending();cancelFade();return;}
    if(motion.matches){cancelFade();if(displayed)cancelPending();}
    schedule(displayed?1200:120);
  }
  const observer=new MutationObserver(update);
  observer.observe(loading,{attributes:true,attributeFilter:['hidden']});
  observer.observe(vista,{attributes:true,attributeFilter:['hidden']});
  observer.observe(progress,{attributes:true,attributeFilter:['value']});
  document.addEventListener('visibilitychange',update);
  motion.addEventListener?.('change',update);data.addEventListener?.('change',update);
  connection?.addEventListener?.('change',update);
  update();
}
