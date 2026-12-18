/** Reviewed source strengths lost when GLTFExporter exports MeshLambertMaterial.
 * A future loader hook must supply a SHA verified from the actual bytes. This
 * inventory is deliberately not connected to default loading or rendering. */
const tavernHash='43e03f5147e1ec636e50eb07cd166e241e775b2c7051623ddc83c708c614ed3b';
const glasshouseHash='0cff4bbed2392106001a235c61ad6f7859b7828be2b86e48ba8a86102a73dff8';
const wood=new Map([[9,'dark'],[10,'plank'],[15,'wood'],[33,'timberTrim'],[40,'claddingLight'],[41,'cladding']]);
const tavernFactor=[.015208514418949472,.006512090790025684,.0027317428517647058];
const glassFactor=[.02955683443236377,.06662593863608139,.06662593863608139];
type RawMaterial={emissiveFactor?:readonly number[];emissiveTexture?:unknown;alphaMode?:string;doubleSided?:boolean;
 pbrMetallicRoughness?:{baseColorFactor?:readonly number[]};extensions?:Record<string,unknown>};
const same=(a:readonly number[]|undefined,b:readonly number[])=>a?.length===b.length&&a.every((n,i)=>n===b[i]);
/** Exact active slot + signature, never a name-only match or global fallback. */
export function pinnedLambertEmission(verifiedSha:string,index:number,raw:RawMaterial){
 if(raw.emissiveTexture!==undefined||raw.extensions&&
  ('KHR_materials_unlit' in raw.extensions||'KHR_materials_emissive_strength' in raw.extensions))return;
 if(verifiedSha===tavernHash&&same(raw.emissiveFactor,tavernFactor)&&!raw.alphaMode){
  const label=wood.get(index);
  if(label)return {strength:.12,sourceNode:'酒馆 · '+label};
 }
 if(verifiedSha===glasshouseHash&&index===136&&same(raw.emissiveFactor,glassFactor)&&
  raw.alphaMode==='BLEND'&&raw.doubleSided===true&&raw.pbrMetallicRoughness?.baseColorFactor?.[3]===.24)
  return {strength:.35,sourceNode:'glasshouse pane'};
}
