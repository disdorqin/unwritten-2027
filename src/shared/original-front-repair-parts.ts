/** Exact original B front-cable fixture parts, shared by the legacy
 * Three.js host and the PlayCanvas renderer. Visuals never authorize repairs. */
export type FrontRepairPart={x:number;y:number;z:number;w:number;h:number;d:number;color:string;yaw?:number;pitch?:number};
export const frontRepairShape={brake:{w:.84,d:.72,h:1.65},cableWheel:{w:1.02,d:.84,h:1.6},weightTower:{w:1.04,d:.86,h:.72},weightFrame:{w:.88,d:.73,h:1.05}} as const;
export const frontRepairKeys=['brake','cableWheel','weightTower','weightFrame'] as const;
type SiteKey=typeof frontRepairKeys[number];
export type FrontRepairPresentation=Readonly<{
 version:number;line:1|2;impacts:number;brakePulled:boolean;cableHeight:number;cableTurns:number;cableAligned:boolean;
 weightMounted:readonly boolean[];carriedWeight:number|null;
}>;
/** Positions from the real installed original repairProps.sites, including
 * the surveyed wheel foundation. Verified against production on test boot. */
export const frontRepairSites=[
 {key:'brake',east:525.65,north:326.6,height:26.14,halfWidth:.42,halfDepth:.36,top:1.65,foundationDepth:0},
 {key:'cableWheel',east:481.7,north:424.5,height:24.80562406539916,halfWidth:.51,halfDepth:.42,top:1.6,foundationDepth:.5972285461425741},
 {key:'weightTower',east:437.85,north:523.2,height:140,halfWidth:.52,halfDepth:.43,top:.72,foundationDepth:0},
 {key:'weightFrame',east:440.6,north:514.9,height:140,halfWidth:.44,halfDepth:.365,top:1.05,foundationDepth:0},
] as const;

 const stone='#737c82',iron='#394d58',brass='#bda16e',rust='#9b4a2c',wood='#76573c',steel='#a8b8bd',dark='#4e5d66';
 const part=(x:number,y:number,z:number,w:number,h:number,d:number,color:string,pitch=0):FrontRepairPart=>({x,y,z,w,h,d,color,pitch});
 export function frontRepairStaticParts(key:SiteKey,foundationDepth=0):FrontRepairPart[]{
  const p=[part(0,.06,0,frontRepairShape[key].w,.12,frontRepairShape[key].d,stone)];
  if(key==='brake')p.push(part(0,.65,0,.36,1.18,.42,iron),part(0,1.18,0,.66,.34,.32,dark),part(-.24,.28,.25,.22,.28,.12,wood),part(-.24,.52,.25,.055,.44,.055,steel,-.3),part(-.24,.7,.25,.24,.09,.12,dark),part(.30,.22,-.24,.16,.24,.18,wood));
  if(key==='cableWheel')p.push(part(0,.46,0,.82,.72,.56,iron),part(-.38,1.05,0,.12,1.1,.46,iron),part(.38,1.05,0,.12,1.1,.46,iron),part(0,1.48,0,.88,.14,.42,brass),part(-.38,.32,-.33,.08,.55,.08,steel,.35));
  if(key==='weightTower')p.push(part(0,.14,0,.94,.08,.76,wood),part(-.46,.35,-.34,.08,.54,.09,iron),part(.46,.35,-.34,.08,.54,.09,iron),part(0,.65,-.34,.96,.12,.10,iron));
  if(key==='weightFrame')p.push(part(-.36,.55,0,.12,.86,.36,iron),part(.36,.55,0,.12,.86,.36,iron),part(0,.99,0,.84,.12,.36,iron),part(0,.22,-.20,.52,.18,.18,wood),...Array.from({length:4},(_,i)=>part((i%2?1:-1)*.19,.45+Math.floor(i/2)*.31,-.19,.30,.055,.17,brass)));
  if(foundationDepth>.01){const shape=frontRepairShape[key];p.push(part(0,-foundationDepth/2,0,shape.w,foundationDepth+.04,shape.d,stone));}
  return p;
 }
 export function frontRepairDynamicParts(key:SiteKey,state:FrontRepairPresentation|undefined):FrontRepairPart[]{
  const s=state?.line===1?state:undefined;
  if(key==='brake'){
   const impacts=s?.impacts??0,out=[part(0,1.18,.17,.53,.31,.055,impacts===9?steel:rust)];
   for(let i=0;i<9;i++)out.push(part(-.20+(i%3)*.16,1.07+Math.floor(i/3)*.105,.205,.115, .07,.025,i<impacts?steel:i%2?rust:'#71351e'));
   out.push(part(.05,s?.brakePulled ? .91 : 1.35,.24,.085,.48,.08,iron,s?.brakePulled?-1.03:.22),part(.05,s?.brakePulled ? .73 : 1.55,.24,.24,.10,.12,brass),part(-.25,1.18,.21,.09,.09,.04,s?.brakePulled?steel:rust));return out;
  }
  if(key==='cableWheel'){
   const height=s?.cableHeight??0,turns=s?.cableTurns??0,out:FrontRepairPart[]=[];
   for(let i=0;i<12;i++){const theta=i*Math.PI/6+turns*Math.PI*2/3;out.push(part(Math.cos(theta)*.27,1.1+Math.sin(theta)*.27,0,.13,.105,.20,brass));}
   // The accessible slack section rises into the actual guide slot.
   // No duplicate timebase: cable height is the acknowledged server value.
   for(let i=0;i<7;i++){const x=-.42+i*.14,y=1.38-(1-height)*.59*(1-(x/.49)**2);out.push(part(x,y,.23,.15,.065,.085,s?.cableAligned?steel:dark));}
   out.push(part(.37,1.08,.29,.075,.27,.08,brass,turns*Math.PI*2/3),part(0,1.38,.28,.14,.09,.11,s?.cableAligned?'#dfc58d':rust));return out;
  }
  return Array.from({length:4},(_,i)=>{
   const mounted=s?.weightMounted[i]??false,carried=s?.carriedWeight===i,show=key==='weightFrame'?mounted:!mounted&&!carried;
   return key==='weightFrame'?part((i%2?1:-1)*.19,.34+Math.floor(i/2)*.31,.04,show ? .32 : 0,show ? .21 : 0,show ? .32 : 0,dark):
     part((i%2?1:-1)*.24,.29,(i<2?1:-1)*.19,show ? .34 : 0,show ? .25 : 0,show ? .29 : 0,iron);
  }).concat(key==='weightFrame'?[part(.34,.62,.19,.065,.27,.035,s?.weightMounted.every(Boolean)?steel:iron)]:[]);
 }
