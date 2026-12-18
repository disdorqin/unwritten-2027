/** Authored bridge and east-apron V/S pins. No movement or entry grants. */
const base='/models/world-v4/sky/';
const proof='assets-source/world-v4/sky/d-p01-closed-runtime-v1/';
const server=base+'east-link-exact-r1/';
export const originalSkyEastLinkPieces=[
 {chunkId:'core-link-r3-0--1-0',id:'uw.sky.core-link-r3.east-overpass',instanceId:'east-overpass',
  position:[43,-5,750],bounds:{min:[42.92,-6.6,749.88],max:[95.16,-3.4,753.12]},
  visual:{uri:base+'core-link-r3/east-overpass-lod0.glb',sha256:'54f8d299a83640c397aa78c6654e2e310740afe5e329fa79baebbcf3e4c0370f',bytes:34448},
  support:{uri:server+'bridge.json',source:proof+'uw.sky.core-link-r3.east-overpass.json',sha256:'a2ea5a334482b44019d64560e058a66febefe2bcf3343608d9f687e768fdab7b',bytes:8571}},
 {chunkId:'main-island-r2-1--1-0',id:'uw.sky.main-island-r2.main-terrain-1--1',instanceId:'main-terrain-1--1',
  position:[64,-64,750],bounds:{min:[63.8686244669144,-64,728.5029560974011],max:[120.18,.005889434907913937,751.14]},
  visual:{uri:base+'main-island-r2/main-terrain-1--1-lod0.glb',sha256:'01bd57ab352f55d182ded6dd674d72e43bc1d0d9600e4d534bae38b571d0ede6',bytes:18612},
  support:{uri:server+'east-apron.json',source:proof+'uw.sky.main-island-r2.main-terrain-1--1.json',sha256:'9e9264be133cec541e08621d933ee3dade9ab06d4ea5dd3daead35714f593c27',bytes:7843}},
] as const;
