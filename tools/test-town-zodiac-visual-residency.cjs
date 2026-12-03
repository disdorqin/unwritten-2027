
const assert=require('node:assert/strict'),{stripTypeScriptTypes}=require('node:module');
const versions=["let zodiacArtKey='';\nfunction syncZodiacArt(){\n const s=presence.zodiacStars.read(),key=s?JSON.stringify([s.domainId,s.stones,s.sites.map(p=>p.id)]):'';\n zodiacStoneMaterial.emissiveIntensity=s?.story?.phase==='resonance'?1.5+Math.sin(performance.now()/150)*.9:s?.firstKeyLit?1.4:1;\n if(key===zodiacArtKey)return;zodiacArtKey=key;zodiacArt.clear();\n if(!s){zodiacArt.removeFromParent();return;}\n const target=s.domainId==='summit'?cloudRoute.scene:scene;\n target.add(zodiacArt);\n const add=(p:{east:number;north:number;height:number},lift:number)=>{const mesh=new Mesh(zodiacStoneGeometry,zodiacStoneMaterial);mesh.position.set(p.east,p.height+lift,-p.north);zodiacArt.add(mesh);};\n for(const stone of s.stones){\n  if(stone.phase==='origin'&&stone.origin&&!s.sites.find(p=>p.id===stone.id)?.authoredArt)add(stone.origin,stone.id==='dog'?.97:stone.id==='tiger'?.94:.55);\n  if(stone.phase==='dropped'&&stone.dropPosition)add(stone.dropPosition,.16);\n  if(stone.phase==='ring'&&s.domainId==='town'){\n   const slot=STAR_RING_SOCKETS[zodiacStarStoneIds.indexOf(stone.id)],plot=layout.plots.find(p=>p.id==='town-office');\n   if(slot&&plot)add({east:plot.origin[0]+slot[0],height:plot.origin[2]+slot[1],north:plot.origin[1]-slot[2]},0);\n  }\n }\n}\n","let zodiacArtKey='';\nlet previousZodiacArtState:ReturnType<typeof presence.zodiacStars.read>;\nconst zodiacStonePool:Mesh<BoxGeometry,MeshLambertMaterial>[]=[];\nfunction syncZodiacArt(){\n const s=presence.zodiacStars.read();\n zodiacStoneMaterial.emissiveIntensity=s?.story?.phase==='resonance'?1.5+Math.sin(performance.now()/150)*.9:s?.firstKeyLit?1.4:1;\n // Presence keeps the parsed snapshot object unchanged until a wire update,\n // expiry, or disconnect. Keep pulsing every frame, but compare shape only on change.\n if(s===previousZodiacArtState)return;\n previousZodiacArtState=s;\n const key=s?JSON.stringify([s.domainId,s.stones,s.sites.map(p=>p.id)]):'';\n if(key===zodiacArtKey)return;zodiacArtKey=key;zodiacArt.clear();\n if(!s){zodiacArt.removeFromParent();return;}\n const target=s.domainId==='summit'?cloudRoute.scene:scene;\n target.add(zodiacArt);\n let used=0;\n const add=(p:{east:number;north:number;height:number},lift:number)=>{\n  const slot=used++;\n  let mesh=zodiacStonePool[slot];\n  if(!mesh){\n   mesh=new Mesh(zodiacStoneGeometry,zodiacStoneMaterial);\n   // Only retain the bounded canonical roster; oversized, unexpected snapshots can GC.\n   if(slot<zodiacStarStoneIds.length)zodiacStonePool[slot]=mesh;\n  }\n  mesh.position.set(p.east,p.height+lift,-p.north);zodiacArt.add(mesh);\n };\n for(const stone of s.stones){\n  if(stone.phase==='origin'&&stone.origin&&!s.sites.find(p=>p.id===stone.id)?.authoredArt)add(stone.origin,stone.id==='dog'?.97:stone.id==='tiger'?.94:.55);\n  if(stone.phase==='dropped'&&stone.dropPosition)add(stone.dropPosition,.16);\n  if(stone.phase==='ring'&&s.domainId==='town'){\n   const slot=STAR_RING_SOCKETS[zodiacStarStoneIds.indexOf(stone.id)],plot=layout.plots.find(p=>p.id==='town-office');\n   if(slot&&plot)add({east:plot.origin[0]+slot[0],height:plot.origin[2]+slot[1],north:plot.origin[1]-slot[2]},0);\n  }\n }\n}\n"];
function build(src){
 let alloc=0,strings=0,time=0,state;
 class Node{ constructor(name){this.name=name;this.children=[];} add(c){c.removeFromParent();c.parent=this;this.children.push(c);} removeFromParent(){if(this.parent){this.parent.children.splice(this.parent.children.indexOf(this),1);this.parent=undefined;}} clear(){for(const c of [...this.children])c.removeFromParent();}}
 class Mesh extends Node {constructor(g,m){super('mesh');alloc++;this.position={set:(...p)=>this.xyz=p};}}
 const zodiacArt=new Node('zodiac'),scene=new Node('town'),cloudRoute={scene:new Node('summit')};
 const mat={};
 const run=new Function('scope','with(scope){'+stripTypeScriptTypes(src,{mode:'transform'})+';return syncZodiacArt;}')({
  presence:{zodiacStars:{read:()=>state}},zodiacArt,scene,cloudRoute,Mesh,zodiacStoneGeometry:{},zodiacStoneMaterial:mat,
  zodiacStarStoneIds:['dog','tiger','rat'],STAR_RING_SOCKETS:[[3,4,5],[7,8,9],[10,11,12]],
  layout:{plots:[{id:'town-office',origin:[10,20,30]}]},performance:{now:()=>time},JSON:{stringify(x){strings++;return JSON.stringify(x);}}
 });
 return {step(s){state=s;time+=17;run();return {meshes:zodiacArt.children.map(m=>m.xyz),parent:zodiacArt.parent?.name,emissive:mat.emissiveIntensity};},stats(){return{alloc,strings}}};
}
const game=(domainId,stones,story='',firstKeyLit=false)=>JSON.parse(JSON.stringify({domainId,stones,sites:[{id:'rat',authoredArt:true}],story:{phase:story},firstKeyLit}));
const origin={east:1,north:2,height:3},dropPosition={east:7,north:8,height:9};
const stones=[{id:'dog',phase:'origin',origin},{id:'tiger',phase:'origin',origin},{id:'rat',phase:'origin',origin}];
const initial=game('town',stones), ambient=game('town',stones,'resonance');
const carried=game('town',[{id:'dog',phase:'carried'},stones[1],stones[2]]);
const dropped=game('town',[{id:'dog',phase:'dropped',dropPosition},stones[1],stones[2]]);
const deposited=game('town',[{id:'dog',phase:'ring'},stones[1],stones[2]],'',true);
const summit=game('summit',stones,'resonance');
const replay=[undefined,initial,...Array(180).fill(initial),game('town',stones),ambient,...Array(60).fill(ambient),carried,dropped,deposited,
 summit,undefined,undefined,game('summit',stones),undefined,game('town',stones)];
const [a,b]=versions.map(build);
for(const r of replay)assert.deepEqual(a.step(r),b.step(r));
assert.deepEqual(b.stats(),{alloc:2,strings:9});
assert.ok(a.stats().strings>=249&&a.stats().alloc>b.stats().alloc);
console.log(JSON.stringify({frames:replay.length,old:a.stats(),new:b.stats()}));
