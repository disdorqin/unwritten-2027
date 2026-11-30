import {DataTexture,NearestFilter,SRGBColorSpace,RepeatWrapping} from 'three';
/** Reusable low-frequency pixel material: coherent panels, wear concentrated
 * on joints rather than confetti noise. Neutral maps retain authored hues. */
export function industrialSurface(kind:'metal'|'paint'|'solar'|'stone'|'survey'|'star-chart'){
 const size=64,data=new Uint8Array(size*size*4);
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){
  const g=((x*17+y*23+x*y*7)%19)/18;
  const t=.5+.5*Math.sin(x*.11+y*.07);
  let rgb:number[];
  if(kind==='star-chart'){
   const r=Math.hypot(x-31.5,y-31.5);
   const ring=[12,21,29].some(v=>Math.abs(r-v)<.58);
   const bearing=(x===31||y===31)&&r<29;
   const star=((x*71+y*47+x*y*7)%197)===0&&r<28;
   const trace=Math.abs(y-(18+Math.sin(x*.2)*4+x*.19))<.7&&x>11&&x<53;
   rgb=star?[214,229,225]:ring||bearing?[64,116,133]:trace?[99,173,173]:[20,39,53];
  }else if(kind==='survey'){
   const ridge=Math.floor((y+Math.sin(x*.19)*5+Math.sin(x*.09)*6)/6);
   const contour=(y+Math.round(Math.sin(x*.19)*5+Math.sin(x*.09)*6)+128)%6===0;
   const route=Math.abs(x-(12+y*.65+Math.sin(y*.24)*4))<1.3;
   rgb=route?[190,151,75]:contour?[80,112,89]:[30+ridge*3,55+ridge*4,49+ridge*2];
  }else if(kind==='solar'){
   const u=x%16,v=y%16;
   const joint=u===0||v===0,edge=u===1||v===1;
   rgb=joint?[36,49,64]:edge?[88,119,143]:[45+Math.round(g*8),72+Math.round(t*14),103+Math.round(t*18)];
  }else{
   let tone=kind==='stone'?Math.round(177+35*t+12*g):Math.round(207+24*t+7*g);
   if(kind==='paint'){
    if(y<2||x<2)tone-=43;
    else if(y===2||x===2)tone+=13;
    if(x>53&&y>49&&x+y>114)tone-=22;
   }else if(kind==='metal'&&(y===0||y===32))tone-=22;
   rgb=[tone,tone,tone];
  }
  data.set([...rgb,255],(y*size+x)*4);
 }
 const map=new DataTexture(data,size,size);map.name='goal-a/industrial/'+kind+'-64px';
 map.colorSpace=SRGBColorSpace;map.minFilter=map.magFilter=NearestFilter;map.wrapS=map.wrapT=RepeatWrapping;map.needsUpdate=true;
 return map;
}
