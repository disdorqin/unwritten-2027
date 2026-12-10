/** Reviewed original three-deck ring geometry: no travel or story permission. */
export const originalWeiyangDecks=[
 ['lower',-6,254164,'2e24951f097bec7f1bcefad3752bf1e5b0a1ee024325006be21292d47d80ea59'],
 ['middle',0,254536,'bfdce0cb494bf212a1f73ea8c9f0ae9db79d125756282fbc7f2546b115c95ad5'],
 ['upper',6,253724,'e1a09078949e3dd4bd640bd145fe39bdb812deb27dee4d399f9c282b891579a6']
] as const;
export const originalWeiyangRingPins=originalWeiyangDecks.map(([name,,bytes,sha256])=>Object.freeze({name,uri:'/models/world-v4/weiyang/original-ring-v1/'+name+'.glb',bytes,sha256}));
