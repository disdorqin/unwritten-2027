// Diagnostic only; instrument the running page, not the product or the GPU. Preserve return values and teardown.
export function observeAssetStages(){
 const s=window.__uw4Slice,rows=[],restore=[],cap=4096;let dropped=0,active=true;
 const add=(asset,stage,start,end)=>{if(!active)return;if(rows.length>=cap){dropped++;return}rows.push({asset,stage,start,end})};
 const wrap=(obj,key,make)=>{if(typeof obj?.[key]!=='function')return false;const old=obj[key],own=Object.hasOwn(obj,key),fn=make(old);obj[key]=fn;
  restore.push(()=>{if(obj[key]!==fn)return;if(own)obj[key]=old;else delete obj[key]});return true};
 const registry=wrap(s?.containers,'recordStage',old=>function(asset,stage,start,...rest){const end=performance.now();const result=old.call(this,asset,stage,start,...rest);add(asset,stage,start,end);return result});
 const chunk=wrap(s?.loader,'mountChunk',old=>function(id,...rest){const start=performance.now(),p=old.call(this,id,...rest);
  p.then(r=>{if(r?.state==='mounted')add(id,'mount-resolved-wall',start,performance.now())},()=>{});return p});
 return window.__f5AssetClock={finish(){active=false;for(const f of restore)f();return {origin:performance.timeOrigin,registry,chunk,dropped,rows,parserCpuIsolated:false}}};
}
export function pairAssetStages(clock,frames,origin){
 if(!Number.isFinite(origin)||clock.origin!==origin)throw Error('unmatched browser performance time origin');
 return frames.map(({from,to})=>({from,to,over100:to-from>100,stages:clock.rows.flatMap(({asset,stage,start,end})=>{
  const overlapMs=Math.max(0,Math.min(to,end)-Math.max(from,start)),completed=end>from&&end<=to;
  return overlapMs||completed?[{asset,stage,overlapMs,completed}]:[];
 })}));
}
