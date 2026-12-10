import fs from 'node:fs';import assert from 'node:assert/strict';import ts from 'typescript';
const original=fs.readFileSync(process.argv[2],'utf8'),candidate=fs.readFileSync(process.argv[3],'utf8');
function kernel(src){
 const body=src.slice(src.indexOf('const overlap='),src.indexOf('/** One shared material'))+src.slice(src.indexOf(' const tiles:Tile[]='),src.indexOf(' function remove(id:'))+src.slice(src.indexOf(' function step('),src.indexOf('  const mask='))+
 ' live.set(t.id,{detailed,ownerKey:key});return [t.id,detailed,key];} enabled=true;return {step,assign:x=>{owners=x}}';
 const clean=ts.transpile('function run(){'+body+'}',{target:ts.ScriptTarget.ES2022});return Function('span','bounds','worldBounds',clean+';return run()')(64,{west:1.8,south:7.4,east:636.4000244140625,north:666.2999877929688},{width:1000,depth:1000});
}
const a=kernel(original),b=kernel(candidate);let decisions=0,changes=0;
const scopes=[{id:'front',scope:{west:150,east:240,south:110,north:209}},{id:'rear',scope:{west:280,east:413,south:240,north:600}}];
for(let i=0;i<900;i++){if(i%90===0){const o=i%180===0?scopes:scopes.slice(1);a.assign(o);b.assign(o)}const args=[223+180*Math.sin(i/100),180+87*Math.sin(i/67),i%160<110?'town':'west'];let x=a.step(...args),y=b.step(...args);assert.deepEqual(x,y);decisions++;if(x)changes++}
const raw={old:[],proposed:[]},ticks=2000;
for(let rep=0;rep<7;rep++)for(const n of ['old','proposed','proposed','old']){
 const m=kernel(n==='old'?original:candidate);const start=performance.now();for(let i=0;i<ticks;i++){const u=Math.min(1,i/100);m.step(223+2.935479*u,180-3.409723*u,'town')}raw[n].push((performance.now()-start)/ticks);
}
console.log(JSON.stringify({scope:'CPU scheduling only; source bounds 110 tiles; recorded spawn to real input endpoint interpolated over 100 ticks, then idle; no GPU or player frames',source:'918043f7',ticksPerRun:ticks,decisions,changes,rawMsPerTick:raw}));
