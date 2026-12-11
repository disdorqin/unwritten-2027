// Offline visual QA: call on already-captured PNGs decoded to RGBA (no browser,
// game mutation, time override, extra light, or claim about FPS).
export function terrainLightingPair(day,night,rois) {
 const err=m=>{throw Error(m)},same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 for(const [x,phase] of [[day,'day'],[night,'deep-night']]){
  if(x.phase!==phase||x.domain!=='town'||!x.grounded||!(x.draws>0&&x.terrainChunks>0)||x.cover!==false||!Number.isFinite(x.authorityEpoch)||!Number.isFinite(x.dawnEpoch))err('missing ordinary authoritative visible town');
  if(!/^[a-f0-9]{40}$/.test(x.sha)||!x.device||!x.backend||!x.quality||!x.weather||!(x.width>0&&x.height>0)||x.rgba.length!==4*x.width*x.height)err('missing comparable image metadata');
  if(!Array.isArray(x.camera)||x.camera.length!==6||!x.camera.every(Number.isFinite))err('camera requires E,N,H,yaw,pitch,FOV');
 }
 for(const k of ['sha','device','backend','quality','weather','width','height','dawnEpoch'])if(!same(day[k],night[k]))err('mismatched '+k);
 if(day.authorityEpoch===night.authorityEpoch)err('same authority timestamp');
 for(let i=0;i<6;i++){const d=day.camera[i]-night.camera[i],angle=i===3?Math.abs(Math.atan2(Math.sin(d),Math.cos(d))):Math.abs(d);if(angle>(i<3?.10:i===5?.10:.01))err('mismatched camera')}
 const linear=x=>(x/=255)<=.04045?x/12.92:((x+.055)/1.055)**2.4;
 function measure(x,[left,top,w,h]){if(![left,top,w,h].every(Number.isInteger)||left<0||top<0||w<2||h<2||left+w>x.width||top+h>x.height)err('bad ROI');
  const l=[];for(let y=top;y<top+h;y++)for(let u=left;u<left+w;u++){const i=4*(y*x.width+u);if(x.rgba[i+3]!==255)err('transparent ROI');l.push(.2126*linear(x.rgba[i])+.7152*linear(x.rgba[i+1])+.0722*linear(x.rgba[i+2]))}
  l.sort((a,b)=>a-b);const q=p=>l[Math.ceil(l.length*p)-1];return {p10:q(.1),p50:q(.5),p90:q(.9),nearBlackFraction:l.filter(y=>y<=.005).length/l.length};
 }
 if(!rois?.ground||!rois?.facade)err('preselect ground and facade outside HUD, sky and lamps');return Object.fromEntries(Object.entries(rois).map(([k,v])=>[k,{day:measure(day,v),night:measure(night,v)}]));
}
