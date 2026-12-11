/** Pinned original palace bytes; no renderer dependencies. */
const base='/models/world-v4/legacy/original-palace-r1/';
const v=(id:string,bytes:number,sha256:string)=>Object.freeze({id,uri:base+id+'.glb',bytes,sha256,kind:'V' as const});
export const originalPalacePins=Object.freeze({
 visual:Object.freeze([
 v('0',299024,'1e88d6a2afeacaf09e35db92d44dbfb15822e2ea94661365507da6a251e4e535'),
 v('1',368384,'73b0f48ceadbc443fa682fe17999deeef4b6d48542079344421828f7b8c2ce77'),
 v('2',396616,'f2414985147ccee679ee5ce91ee324d25e54fd784e22861594ccf2469138f842'),
 v('3',165356,'b2a4784e430ae361ec7da42000f8b6c6426a37b04a5821240e9965f41b8bdd59'),
 v('dynamic',281232,'51b2e41d4f7bd76639cc5e900e748ece405d9e6e2a73b0baa762e4a8461d5a00')
 ]),
 support:Object.freeze({uri:base+'support.json',bytes:21061,sha256:'d896e60a1421098fe0f8710722b85c6091da7f9015d006031093f3f85049ad81'})
});
