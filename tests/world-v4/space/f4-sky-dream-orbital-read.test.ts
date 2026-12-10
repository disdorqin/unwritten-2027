import {test} from 'node:test';import assert from 'node:assert/strict';
import {createSkyDreamOrbitalRead} from '../../../src/presence/sky-dream-orbital-read';
test('S1 reads earned ignition after the minute (including return), never grants X01 or skips the dream',()=>{
 const owner={};let s={principal:'A',owner,domain:'sky',fresh:true,connected:true},mask=15,ignited=true,rev=4;
 let installed:('booster'|'snow-wing'|'navigation-core')[]=['booster','snow-wing','navigation-core'];
 const gate=createSkyDreamOrbitalRead({active:()=>s,skyDreamFor:(o,id)=>o===owner&&id==='A'?mask:undefined,
 readAssembly:id=>id==='A'?{installed,ignited,revision:rev}:undefined});
 assert(gate('A','enter'));assert(!gate('B','enter'));assert(!gate('A','return'));
 for(const change of [()=>{mask=7;},()=>{mask=15;ignited=false;},()=>{ignited=true;rev=3;},()=>{rev=4;s.fresh=false;},()=>{s.fresh=true;s.connected=false;},()=>{s.connected=true;installed=['booster','booster','navigation-core'];}]){
 change();assert(!gate('A','enter'));}
 installed=['booster','snow-wing','navigation-core'];s.domain='weiyang-hub';assert(gate('A','return'));assert(!gate('A','enter'));
 const failed=createSkyDreamOrbitalRead({active:()=>{throw Error('ledger closed');},skyDreamFor:()=>15,readAssembly:()=>undefined});assert(!failed('A','enter'));
});
