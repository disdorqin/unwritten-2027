/** Exact underground visual/support bytes shared by browser and authority image. No renderer import. */
export const {originalGalleryPins}=(()=>{
const base='/models/world-v4/legacy/original-second-mine-gallery-r1/';
const originalGalleryPins=Object.freeze({
 visual:{uri:base+'gallery.glb',bytes:737192,sha256:'8ff2800e509050e6af7a04efe6282722ff36d899a66e7829c263a45e4f71143e',kind:'V' as const},
 support:{uri:base+'support.json',bytes:5671,sha256:'394ebeb3b2afd1d7888f80cecc45a4d9918a010b0f9b1e8078163b3ebf7d8d45'},
 headroom:{uri:base+'headroom.json',bytes:20503,sha256:'e3fe1faaf832a293d134d4ec2203c65cf21e43d7faeb74baab284d326eeaca61'}
});
return {originalGalleryPins};
})();
export const {originalRiverNearChunk,originalRiverFarChunk,originalRiverPumpRoot,originalRiverBankPins}=(()=>{
const base='/models/world-v4/legacy/original-river-';
const originalRiverNearChunk='original-river-near-r1',originalRiverFarChunk='original-river-far-r1';
const originalRiverPumpRoot=originalRiverNearChunk+'.pump';
const v=(uri:string,bytes:number,sha256:string)=>({uri,bytes,sha256,kind:'V' as const});
const originalRiverBankPins=Object.freeze({
 near:{chunkId:originalRiverNearChunk,visual:v(base+'near-r1/bank.glb',322368,'bf3b427ca91c623731ab7c098512c6f6bbcf0b15ace5d2253d2d511fe1d87e14'),
 pump:v(base+'near-r1/pump.glb',129096,'2696cf5d0a05e596a3b348ce0839d2d6c7141decb6fb7d80ce4beb965801fc2d'),
 support:{uri:base+'near-r1/support.json',bytes:16043,sha256:'21e03a6226b0b1e3a2045402bbf59eb152b3a4e98ce14570a39ce3940a510e00'}},
 far:{chunkId:originalRiverFarChunk,visual:v(base+'far-r1/bank.glb',312288,'22f2a0d9523c3acf16967e67b48ab907f1f3f1844cd10ce598239a4f628a43c5'),
 support:{uri:base+'far-r1/support.json',bytes:11863,sha256:'ed113cef795c76abf17ee1a8e263b454f94fd0bcd9cdcf7afe5efe04026abdbf'}}
});
return {originalRiverNearChunk,originalRiverFarChunk,originalRiverPumpRoot,originalRiverBankPins};
})();
export const {originalRiverCenterChunk,originalRiverWaterRoot,originalRiverCenterPins}=(()=>{
const base='/models/world-v4/legacy/original-river-center-r1/';
const originalRiverCenterChunk='original-river-center-r1',originalRiverWaterRoot=originalRiverCenterChunk+'.water';
const originalRiverCenterPins=Object.freeze({
 shell:{uri:base+'shell.glb',bytes:89404,sha256:'c74da8389c8129fdf9978d824dab11f7ed64c02d30eb2bbed3b2a32a219c4672',kind:'V' as const},
 water:{uri:base+'water.glb',bytes:2160,sha256:'450bc375d99fa1d7e813399103942d288929a2130d6c29563cd7f6e3e02c71fd',kind:'V' as const},
 support:{uri:base+'support.json',bytes:7892,sha256:'7515d17db87df7543d4886d9f84baeea20699c0eec7ba40860a185d730158385'}
});
return {originalRiverCenterChunk,originalRiverWaterRoot,originalRiverCenterPins};
})();
export const {originalFerryPin}=(()=>{
const originalFerryPin=Object.freeze({uri:'/models/world-v4/legacy/original-river-ferry-r1/ferry.glb',bytes:9084,sha256:'7ec09533995aac52aba08f768e6cbaccc693cb05a9811e8e1fea8b4763e476b1',kind:'V' as const});
return {originalFerryPin};
})();
