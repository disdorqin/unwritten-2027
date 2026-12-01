import {BoxGeometry,Color,DataTexture,Group,InstancedMesh,MeshLambertMaterial,NearestFilter,Object3D,PointLight,SRGBColorSpace} from 'three';
import {createStaticFootIndex} from './town-c-static-foot-index.js';
import {tavernSurfaceTexture} from './goal-a-tavern-surfaces.js';
import {kaykitShellReplaces,mountGoalAKaykitFurniture} from './goal-a-kaykit-tavern-art.js';
import {c2R30DeepMouths,type C2R30DeepMouth} from './town-c2-r30-deep-mouths.js';
import {warriorSafetyPocket} from '../../../src/shared/town-c-warrior-safety-pocket.js';
/** U10 city ENY local frame. Existing houses, statue, forge, arcade and wall remain separate reusable modules.
 * This shell supplies only missing street, gates, tavern, square paving and enclosing rock. No registration/loot/teleport. */
type Family='stone'|'shade'|'tan'|'wood'|'moss'|'rust'|'crystal'|'moon';
type Piece={id:string;family:Family;e:number;n:number;y:number;w:number;h:number;d:number;solid:boolean};
type Box=Readonly<{min:readonly number[];max:readonly number[]}>;
const colors:Record<Family,number>={stone:0x8a8378,shade:0x2c3648,tan:0xa98a56,wood:0x5d4630,moss:0x44503c,rust:0x8a4a34,crystal:0x7fd4c8,moon:0xe8ecf0};
const pieces:Piece[]=[];
function p(id:string,family:Family,e:number,n:number,y:number,w:number,h:number,d:number,solid=false){pieces.push({id,family,e,n,y,w,h,d,solid})}
const cityMouths:readonly C2R30DeepMouth[]=Object.freeze([
 c2R30DeepMouths['minus140-to-minus165'].to,
 c2R30DeepMouths['minus165-to-minus190'].from,
]);
function pieceBox(piece:Piece):Box{return {min:[piece.e-piece.w/2,piece.y-piece.h/2,-piece.n-piece.d/2],max:[piece.e+piece.w/2,piece.y+piece.h/2,-piece.n+piece.d/2]}}
function matchesMouth(mouth:unknown,expected:C2R30DeepMouth):mouth is C2R30DeepMouth{
 if(!mouth||typeof mouth!=='object')return false;
 const m=mouth as Record<string,unknown>;
 return m.layer===expected.layer&&m.axis===expected.axis&&m.at===expected.at&&m.centre===expected.centre&&m.width===expected.width&&m.height===expected.height;
}
function circleTouches(box:Box,e:number,n:number,r:number){
 return Math.hypot(Math.max(0,box.min[0]-e,e-box.max[0]),Math.max(0,box.min[2]+n,-n-box.max[2]))<r;
}
export const warriorCityShellPlan={
  depth:-165,length:180,
  segments:[['gate',0,25],['homes',25,80],['square',80,120],['workshops',120,170],['cold-exit',170,180]] as const,
  floor:{minE:0,maxE:180,minN:-30,maxN:30},
  tavern:{east:125,north:20,entry:{east:125,north:14.35},counter:{east:125,north:22.15}},
  mainRoute:[{east:1,north:0},{east:24,north:0},{east:80,north:0},{east:120,north:0},{east:170,north:0},{east:179,north:0}],
  forgeApproach:[{east:142,north:0},{east:142,north:4.9}],
  coldFlame:{east:98.1,north:-9.65},
} as const;
// A full continuous cave bed. Pavers are flush, not independent raised blockers.
p('bed','shade',90,0,-.491,180,.98,60);
for(let e=0;e<180;e+=1.2)for(let n=-7.5;n<7.5;n+=1.25){
  const w=Math.min(1.2,180-e),d=Math.min(1.25,7.5-n);
  p('street/'+e+'/'+n,(Math.round(e*10+n*4)%11===0?'tan':'stone'),e+w/2,n+d/2,-.047,w-.025,.094,d-.025);
}
for(let e=80;e<120;e+=1.25)for(let n=-20;n<20;n+=1.25){
  if(Math.abs(n+.625)<7.5)continue;
  p('square/'+e+'/'+n,(Math.round(e+n)%9===0?'tan':'stone'),e+.625,n+.625,-.044,1.215,.088,1.215);
}
// Two enclosing cliff walls and overhead rock plates. The exterior is not a second world.
for(const side of [-1,1])for(let e=1;e<180;e+=2){
  for(let row=0;row<9;row++){
    const n=side*(30.9+(row%3)*.35+Math.sin(e*.17+row)*.28);
    p('cave-wall/'+side+'/'+e+'/'+row,(row+e)%5?'shade':'stone',e,n,1+row*2,2.03,2.06,2.4,true);
  }
  for(let r=0;r<5;r++)p('roof/'+side+'/'+e+'/'+r,'shade',e,side*(3+r*6),19+(r%3)*.55,2.04,2.2,6.2,true);
}
// Real E0/E180 receiving walls. The exact N[-30,-1.7]/[1.7,30] jambs
// leave the C contract's 3.4 m opening; the lintel starts at its 3.24 m datum.
for(const e of [0,180]){
 for(const s of [-1,1])p('end-wall/'+e+'/jamb/'+s,'stone',e,s*15.85,9.5,2.4,19,28.3,true);
 // Centre rounded up one ULP: the binary AABB bottom must not undercut 3.24.
 p('end-wall/'+e+'/lintel','shade',e,0,11.120000000000003,2.4,15.76,3.4,true);
}
// Tall stone gateway, half-open leaf outside a protected 5.6 m central opening.
// The second gate is the end of this local level, not a fake teleport to the palace.
function gate(e:number,exit:boolean){
  const h=exit?8:10;
  for(const s of [-1,1]){
    p('gate/'+e+'/base/'+s,'shade',e,s*5.15,.40,4.1,.8,3.7,true);
    for(let row=0;row<Math.floor(h/.62);row++)for(let j=0;j<4;j++){
      const n=s*(3.8+j*.75+(row%2)*.065);
      p('gate/'+e+'/course/'+s+'/'+row+'/'+j,(row+j)%5?'stone':'tan',e,n,.82+(row+.5)*.62,2.7,.60,.73,true);
    }
    for(let row=0;row<10;row++){
      p('gate/'+e+'/pilaster/'+s+'/'+row,'tan',e-.98,s*3.43,.45+row*.78,.5,.73,.67);
      p('gate/'+e+'/pier-edge/'+s+'/'+row,'shade',e+.91,s*6.55,.45+row*.78,.52,.74,.67);
    }
    // Leaf, resting beside jamb; no blocker in the middle of the corridor.
    p('gate/'+e+'/half-leaf/'+s,'shade',e+.37,s*4.25,2.2,.68,4.4,1.45,true);
    for(let i=0;i<7;i++)p('gate/'+e+'/strap/'+s+'/'+i,'rust',e-.01,s*4.25,.3+i*.56,.11,.13,1.38);
  }
  for(let row=0;row<5;row++)for(let j=0;j<17;j++)
    p('gate/'+e+'/head/'+row+'/'+j,(row+j)%7?'stone':'shade',e,-6.4+j*.8,h-.7+row*.44,3.15+row*.43,.42,.78,true);
  for(let j=0;j<17;j++)p('gate/'+e+'/eave/'+j,'tan',e,-6.4+j*.8,h+1.44,4.95,.27,.79);
  // Unlettered beam, visible chisel marks only.
  for(let j=0;j<14;j++)p('gate/'+e+'/chisel/'+j,'shade',e-1.67,-2.7+j*.41,h-.65,.04,.08,.23);
}
gate(8,false);gate(175,true);
// Barbican stone cheeks, open alcoves, lamp recesses, ancient unlettered wear.
for(const s of [-1,1])for(let e=12;e<25;e+=1){
  for(let row=0;row<9;row++)
    p('barbican/'+s+'/'+e+'/'+row,row%3?'stone':'shade',e,s*7.6,.32+row*.62,.98,.60,1.26,true);
  if(e%3===0)for(let r=0;r<4;r++)p('barbican/recess/'+s+'/'+e+'/'+r,'shade',e,s*6.95,1.35+r*.18,.28,.16,.025);
}
// Stone posts at the edge of the square, keeping the street and existing statue free.
for(const e of [83,91,112,118])for(const n of [-17,17]){
  for(let row=0;row<10;row++)p('square/pier/'+e+'/'+n+'/'+row,row%4?'stone':'shade',e,n,.25+row*.48,.85,.46,.83,true);
  p('square/cap/'+e+'/'+n,'tan',e,n,4.95,1.3,.32,1.3);
}
// Tavern occupies the previously empty north-side workshop pocket, clear of the forge and wall staircase.
const te=125,tn=20;
p('tavern/foundation','stone',te,tn,-.10,11,.2,11.4);
for(let row=0;row<9;row++){
  for(let i=0;i<20;i++){
    const e=te-5.2+i*.55+(row%2)*.06;
    if(Math.abs(e-te)>1.45||row>=6)p('tavern/front/'+row+'/'+i,(row+i)%7?'stone':'tan',e,14.4,.24+row*.46,.53,.45,.56,true);
    p('tavern/rear/'+row+'/'+i,(row+i)%5?'stone':'shade',e,24.55,.24+row*.46,.53,.45,.56,true);
  }
  for(const s of [-1,1])for(let i=0;i<18;i++)p('tavern/side/'+s+'/'+row+'/'+i,row%4?'stone':'tan',te+s*5.45,14.8+i*.56,.24+row*.46,.55,.45,.55,true);
}
for(let e=te-5.5;e<te+5.5;e+=.55)for(let n=14.1;n<24.55;n+=1.15)
  p('tavern/roof/'+e+'/'+n,'shade',e+.27,n+.55,4.28,.56,.28,1.15);
for(let n=15;n<24.55;n+=1.6){
  p('tavern/beam/'+n,'wood',te,n,3.89,10.5,.27,.32);
  for(const s of [-1,1])p('tavern/beam-post/'+n+'/'+s,'wood',te+s*5.02,n,1.88,.21,3.7,.23,true);
}
for(let i=0;i<15;i++)p('tavern/counter-top/'+i,'wood',te-3.65+i*.5,23.15,1.04,.49,.17,1.22,true);
for(let i=0;i<15;i++)p('tavern/counter-base/'+i,i%4?'stone':'shade',te-3.65+i*.5,23.15,.45,.49,.90,.94,true);
for(let i=0;i<9;i++){
 const e=te-3.4+i*.79;
 if(i!==4&&i!==5){p('tavern/stool/'+i,'wood',e,21.1,.35,.45,.7,.43,true);
 p('tavern/stool-seat/'+i,'tan',e,21.1,.73,.60,.12,.57,true);}
 p('tavern/cup-base/'+i,'tan',e,23.15,1.2,.19,.08,.18);
 for(const s of [-1,1])p('tavern/cup-rim/'+i+'/'+s,'stone',e+s*.075,23.15,1.28,.04,.12,.16);
}
for(const s of [-1,1])for(let j=0;j<2;j++){
 const e=te+s*3.1,n=17+j*2.4;
 p('tavern/table/'+s+'/'+j,'wood',e,n,.82,1.65,.19,1.24,true);
 for(const dx of [-.62,.62])for(const dn of [-.43,.43])p('tavern/table-leg/'+s+'/'+j+'/'+dx+'/'+dn,'wood',e+dx,n+dn,.4,.16,.8,.17,true);
 for(let i=0;i<5;i++)p('tavern/plate/'+s+'/'+j+'/'+i,'stone',e-.4+i*.20,n,.95,.15,.06,.22);
}
for(let i=0;i<4;i++){
 const e=te-3.9+i*2.55;
 p('tavern/dead-lamp-chain/'+i,'rust',e,19.2,3.48,.08,.72,.08);
 p('tavern/dead-lamp/'+i,'shade',e,19.2,3.03,.44,.25,.44);
}
// Unreadable open ledger. No invented names, dates or secret text.
for(const s of [-1,1]){
 p('tavern/ledger-page/'+s,'tan',te+s*.16,22.94,1.17,.31,.045,.43);
 for(let i=0;i<5;i++)p('tavern/ledger-faint/'+s+'/'+i,'shade',te+s*.16,22.8+i*.063,1.196,.21-i*.02,.004,.018);
}
for(let i=0;i<9;i++)p('tavern/rear-shelf/'+i,'wood',te-4+i,24.13,2.15,.99,.16,.65);
// Broken cold-transition wall edges leave the last approach open.
for(let e=168;e<180;e+=.8)for(const s of [-1,1])for(let j=0;j<5;j++)
 p('cold-transition/'+e+'/'+s+'/'+j,j%3?'shade':'stone',e,s*(7.8+j*.53),.26+j*.22,.76,.5+j*.24,.78,true);
// The cold-flame street has eight small, physical lantern monuments, all
// outside the safe walkway. Self-lit mineral cores only: no added PointLight.
for(const {east:e,north:n} of warriorSafetyPocket.lampFeet){
 const id='cold-street-lamp/'+e+'/'+n;
 p(id+'/plinth','shade',e,n,.13,1.02,.26,1.02,true);
 p(id+'/base','stone',e,n,.32,.82,.13,.82,true);
 for(let row=0;row<7;row++){
  const w=.48-.02*row;
  p(id+'/stem/'+row,row%3?'stone':'tan',e,n,.42+row*.22,w,.21,w,true);
  for(const dx of [-1,1])p(id+'/chisel/'+row+'/'+dx,'shade',e+dx*(w/2-.025),n,.42+row*.22,.046,.09,.12);
 }
 p(id+'/capital','tan',e,n,1.94,.66,.17,.66,true);
 p(id+'/cup','shade',e,n,2.08,.58,.13,.58);
 for(let j=0;j<8;j++){
  const a=j*Math.PI/4;
  p(id+'/lip/'+j,'stone',e+Math.cos(a)*.25,n+Math.sin(a)*.25,2.22,.18,.16,.18);
  p(id+'/flame/'+j,'crystal',e+Math.cos(a)*.16,n+Math.sin(a)*.16,2.34+(j%3)*.06,.12,.33+(j%3)*.10,.12);
 }
 p(id+'/heart','moon',e,n,2.55,.13,.59,.13);
 for(let j=0;j<4;j++)p(id+'/heart-tip/'+j,'crystal',e+Math.sin(j*1.57)*.08,n+Math.cos(j*1.57)*.08,2.77+j*.04,.08,.16,.08);
}
// Thin worn floor inlays delineate the main safe routes, without a raised curb.
for(let e=97;e<144;e+=.75)for(const n of [-1.65,1.65]){
 if(n>0&&(e>=123&&e<=127||e>=140&&e<=144))continue;
 p('safe-path/street/'+e+'/'+n,'tan',e,n,.006,.70,.012,.065);
}
for(const [e,start,end] of [[96.9,-6,-1.8],[125,1.8,14.4],[142,1.8,4.5]])
 for(let n=start+.3;n<end;n+=.6)for(const side of [-1,1])
  p('safe-path/approach/'+e+'/'+n+'/'+side,'tan',e+side*1.05,n,.006,.06,.012,.53);
export const warriorCityShellPieces=Object.freeze(pieces);
function texture(f:Family){const bytes=new Uint8Array(1024),base=colors[f],accent=colors[f==='wood'?'tan':f==='shade'?'stone':'shade'];for(let y=0;y<16;y++)for(let x=0;x<16;x++){
 const c=(x===0||y===0||x===15||y===15||(x*13+y*7+x*y)%29<3)?accent:base;bytes.set([c>>16,(c>>8)&255,c&255,255],(y*16+x)*4)
}const t=new DataTexture(bytes,16,16);t.colorSpace=SRGBColorSpace;t.magFilter=t.minFilter=NearestFilter;t.generateMipmaps=false;t.needsUpdate=true;return t}
export function createWarriorCityShell(){
 const group=new Group();group.name='u10-city-complete-street-shell';const geo=new BoxGeometry(),pose=new Object3D();
 const resources:{mesh:InstancedMesh;mat:MeshLambertMaterial;map:DataTexture}[]=[];
 for(const f of Object.keys(colors) as Family[]){
   const rows=pieces.filter(p=>p.family===f&&!p.id.startsWith('tavern/'));if(!rows.length)continue;const map=texture(f),mat=new MeshLambertMaterial({map,emissive:new Color(f==='crystal'||f==='moon'?colors[f]:f==='wood'||f==='tan'?0x5f4931:0x37434b),emissiveIntensity:f==='crystal'||f==='moon'?.65:.30,emissiveMap:map});
   // Spatial chunks prevent the entire 180m street from rendering around every corner.
   for(let start=0;start<180;start+=30){
    const chunk=rows.filter(p=>Math.min(179.999,Math.max(0,p.e))>=start&&Math.min(179.999,Math.max(0,p.e))<start+30);if(!chunk.length)continue;
    const mesh=new InstancedMesh(geo,mat,chunk.length);chunk.forEach((p,i)=>{pose.position.set(p.e,p.y,-p.n);pose.scale.set(p.w,p.h,p.d);pose.updateMatrix();mesh.setMatrixAt(i,pose.matrix)});mesh.computeBoundingSphere();group.add(mesh);resources.push({mesh,mat,map});
   }
 }
 // Separate only the existing tavern geometry so the rest of the city
 // retains its original material and batching. Brick dimensions stay exact.
 for(const f of Object.keys(colors) as Family[]){
  const rows=pieces.filter(p=>p.family===f&&p.id.startsWith('tavern/')&&!kaykitShellReplaces(p));if(!rows.length)continue;
  const map=tavernSurfaceTexture(f==='wood'?'wood':f==='tan'?'wood':'stone'),mat=new MeshLambertMaterial({map,color:f==='shade'?0x8c949b:f==='tan'?0xd6c2a0:0xffffff,emissive:f==='wood'||f==='tan'?0x805638:0x444d52,emissiveMap:map,emissiveIntensity:.40});
  const mesh=new InstancedMesh(geo,mat,rows.length);mesh.name='warrior-city/tavern-shell/'+f;
  const c=new Color();rows.forEach((p,i)=>{pose.position.set(p.e,p.y,-p.n);pose.scale.set(p.w,p.h,p.d);pose.updateMatrix();mesh.setMatrixAt(i,pose.matrix);const v=.81+.19*((i*13)%17)/16;mesh.setColorAt(i,c.setRGB(v,v,v))});
  mesh.computeBoundingSphere();group.add(mesh);resources.push({mesh,mat,map});
 }
 const furniture=mountGoalAKaykitFurniture(group,pieces);
 const solids=pieces.filter(p=>p.solid),solidBoxes=solids.map(pieceBox);
 const collisionIndex=createStaticFootIndex(solidBoxes);
 function canStand(e:number,n:number,y=0,r=.27){
   // Mouth centres lie on the E boundary; their circles still use exact solid collision.
   if(![e,n,y,r].every(Number.isFinite)||e<0||e>180||n-r< -30||n+r>30)return false;
   return !collisionIndex.blocks(e,n,y,r);
 }
 function passageLocal(e:number,n:number,radius=.27,height=1.8){
   if(![e,n,radius,height].every(Number.isFinite)||radius<=0||height<=0||!canStand(e,n,0,radius))return;
   let clearance=Infinity;
   for(const box of collisionIndex.candidates(e,n,radius)){
    if(box.min[1]>0&&circleTouches(box,e,n,radius))clearance=Math.min(clearance,box.min[1]);
   }
   return Number.isFinite(clearance)?{floor:0,clearance}:undefined;
 }
 function acceptsMouth(mouth:unknown){
   const expected=cityMouths.find(m=>matchesMouth(mouth,m));
   if(!expected)return false;
   const eps=1e-9,{minN,maxN}=warriorCityShellPlan.floor;
   const wall=pieces.filter(p=>p.solid&&p.id.startsWith('end-wall/'+expected.at+'/'));
   const jambs=wall.filter(p=>p.id.includes('/jamb/')),heads=wall.filter(p=>p.id.endsWith('/lintel'));
   if(jambs.length!==2||heads.length!==1)return false;
   const left=jambs.find(p=>p.n<expected.centre),right=jambs.find(p=>p.n>expected.centre),head=heads[0];
   if(!left||!right)return false;
   const near=(a:number,b:number)=>Math.abs(a-b)<=eps;
   if(!near(left.n-left.d/2,minN)||!near(left.n+left.d/2,expected.centre-expected.width/2)||
      !near(right.n-right.d/2,expected.centre+expected.width/2)||!near(right.n+right.d/2,maxN)||
      !near(head.n-head.d/2,expected.centre-expected.width/2)||!near(head.n+head.d/2,expected.centre+expected.width/2)||
      !near(head.y-head.h/2,expected.height)||head.y+head.h/2<19-eps)return false;
   const passage=passageLocal(expected.at,expected.centre,.27,expected.height);
   return !!passage&&passage.floor===0&&passage.clearance>=expected.height-eps&&
    !collisionIndex.blocks(expected.at,expected.centre,0,.27,expected.height);
 }
 const lamp=new PointLight(new Color(colors.crystal),13,15,2);lamp.position.set(98.1,1.2,9.65);group.add(lamp);
 return {group,canStand,passageLocal,acceptsMouth,solids,plan:warriorCityShellPlan,count:pieces.length,dispose(){furniture.dispose();group.removeFromParent();for(const {mesh} of resources)mesh.dispose();for(const mat of new Set(resources.map(r=>r.mat)))mat.dispose();for(const map of new Set(resources.map(r=>r.map)))map.dispose();geo.dispose();}};
}
