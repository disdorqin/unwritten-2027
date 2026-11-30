import {DataTexture,NearestFilter,SRGBColorSpace,RepeatWrapping} from 'three';
/** Reusable low-frequency pixel material: coherent panels, wear concentrated
 * on joints rather than confetti noise. Neutral maps retain authored hues. */
export function industrialSurface(kind:'metal'|'paint'|'solar'|'stone'){
 const size=64,data=new Uint8Array(size*size*4);
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){
  const g=((x*17+y*23+x*y*7)%19)/18;
  const t=.5+.5*Math.sin(x*.11+y*.07);
  let rgb:number[];
  if(kind==='solar'){
   const u=x%16,v=y%16;
   const joint=u===0||v===0,edge=u===1||v===1;
   rgb=joint?[36,49,64]:edge?[88,119,143]:[45+Math.round(g*8),72+Math.round(t*14),103+Math.round(t*18)];
  }else{
   let tone=kind==='stone'?Math.round(177+35*t+12*g):Math.round(207+24*t+7*g);
   if(kind==='paint'){
    if(y===0||x===0)tone-=38;
    else if(y===1||x===1)tone+=8;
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
