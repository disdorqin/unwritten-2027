/** Canonical annex connector, verified through the existing C sidecars.
 * This work package is deliberately not part of the living registry yet. */
const v='/models/world-v4/sky/',s='assets-source/world-v4/sky/d-p01-closed-runtime-v1/',uri=v+'annex-link-exact-r1/';
export const originalSkyAnnexLinkPieces=[
 {chunkId:'original-sky-annex-west-link-r1',id:'uw.sky.main-island-r2.main-terrain-1-0',instanceId:'main-terrain-1-0',
  position:[64,0,750],scale:[1,1,1],bounds:{min:[63.86862446691439,-.005889434907919711,726.984480156482],max:[120.18,64,751.14]},
  visual:{uri:v+'main-island-r2/main-terrain-1-0-lod0.glb',bytes:18888,sha256:'1f17ca403a47c3f02a6de8fa0e4b881b7fad7230e4d1227e73edbd5bb603a008'},
  support:{uri:uri+'main-north.json',source:s+'uw.sky.main-island-r2.main-terrain-1-0.json',bytes:7919,sha256:'6919fed1c4be52f0cb8891d8ad38ef33d2637b27c531eeca523835367785c805'}},
 {chunkId:'original-sky-annex-west-link-r1',id:'uw.sky.annex.bridge64',instanceId:'annex-bridge-8m',
  position:[120,32,750],scale:[.125,1,1],bounds:{min:[119.9375,27.889999866485596,744.417133808136],max:[128.0625,36.110000133514404,751.2400000095367]},
  visual:{uri:v+'functional-islands-v1/bridge-lod0.glb',bytes:29792,sha256:'5aeabb4fe4884bf7e93fcd2db3eb8b9ff9b08f94a1f20307a80bc44449b190d3'},
  support:{uri:uri+'bridge.json',source:s+'uw.sky.annex.bridge64.json',bytes:488,sha256:'ad20513bf6ac9a61e43ea5ea77c1bb62e09b0657537cd71d27b203401fca699d'}},
 {chunkId:'original-sky-annex-receiving-floor-r1',id:'uw.sky.annex.terrain-0-0',instanceId:'residential-terrain-0-0',
  position:[128,0,750],scale:[1,1,1],bounds:{min:[127.75,-.25,710.5],max:[192,64,751.15]},
  visual:{uri:v+'residential-island-main-link-v2/terrain-0-0.glb',bytes:102224,sha256:'10a9e7d178229c818614aa8c8fefb76dca588a3a1db081fbc041cfe0d88ba13c'},
  support:{uri:uri+'receiving-terrain.json',source:s+'uw.sky.annex.terrain-0-0.json',bytes:528,sha256:'472e3b727e7ff597fad7f435f986811f0e7cb137fa5c5d5a1351dee5aef1731c'}}
] as const;

export const originalSkyNeighborhoodStatusUri='/__uw4/sky-neighborhood-ready';
