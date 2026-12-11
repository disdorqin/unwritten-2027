/** Source-only deep mine fixture presentation. Derived verbatim from
 * dbd2c6e01 town-c-first-mine-deep-works.ts (geometry and pixel patterns).
 * No Three imports or alternate gameplay authority in the PC runtime. */
import {firstMineDeepWorks} from '../../../shared/town-c-first-mine-deep-works';
import {firstMineShallowWorks} from '../../../shared/town-c-first-mine-shallow-works';
export type K='rock'|'basalt'|'wood'|'iron'|'rust'|'cloth'|'dust'|'frost';
const colors:Record<K,number>={rock:0x6d6257,basalt:0x333b48,wood:0x745237,iron:0x78828b,rust:0x896044,cloth:0x747b6b,dust:0x9a9183,frost:0x93acbf};
export type Part={k:K;x:number;y:number;z:number;w:number;h:number;d:number};

export function originalDeepWorkParts(){
 const parts:Part[]=[];
 const add=(k:K,x:number,y:number,z:number,w:number,h:number,d:number)=>parts.push({k,x,y,z,w,h,d});
 {
 const f=-91;
 // Four weathered shallow alcoves: layered ice and timber retaining frames.
 for(const s of firstMineShallowWorks.fixtures){
  for(let i=0;i<10;i++)for(let j=0;j<7;j++){
   const x=s.x-2.25+i*.5,z=s.z-.58+j*.17;
   const height=.18+((i*7+j*3)%8)*.13;
   for(let k=0;k<Math.ceil(height/.15);k++)add((i+j+k)%4?'frost':'rock',x,f+.075+k*.15,z,.48,.145,.16);
  }
  for(const dx of [-2.1,2.1]){
   for(let k=0;k<13;k++){
    add('wood',s.x+dx,f+.14+k*.27,s.z-.32,.24,.26,.30);
    if(k%3===0)add('iron',s.x+dx,f+.14+k*.27,s.z-.12,.29,.09,.07);
   }
  }
  for(let j=0;j<14;j++)add(j%4?'wood':'iron',s.x-2.1+j*.32,f+3.51,s.z-.32,.31,.27,.32);
  // Flush snow tracks beside the nest, with no false ore or collision.
  for(let i=-8;i<=8;i++)for(let j=-6;j<=6;j++){
   if(Math.hypot(i,j)>6.1+Math.sin(i*4+j*5)*.9)continue;
   add((i*i+j*j)%5?'frost':'dust',s.x+i*.23,f+.009,s.foot[2]+j*.22,.225,.018,.215);
  }
 }
 // Contoured rubble mass; shared solid envelope leaves x=-40 approach clear.
 for(let i=0;i<7;i++)for(let j=0;j<16;j++){
   const x=-46.9+i*.57,z=126.2+j*.61;
   const h=.45+((i*11+j*7)%13)*.19+(6-i)*.085;
   for(let k=0;k<Math.ceil(h/.28);k++){
     const y=f+.14+k*.28;
     add((i+j+k)%5?'rock':'basalt',x+.02*Math.sin(j+k),y,z,.55,.265,.59);
     if((i*17+j*5+k)%19===0)add('dust',x+.27,y,z,.02,.12,.19);
   }
 }
 // Broken timber frame with iron plates, restrained inside collision box.
 for(let i=0;i<7;i++){
   const x=-36+i*.66;
   for(let k=0;k<11;k++)add(k%4?'wood':'rust',x,f+.15+k*.28,126.1,.29,.27,.32);
   for(const z of [125.64,126.96])add('iron',x,f+.13,z,.48,.26,.25);
   add('wood',x,f+3.12,126.1,.65,.28,.36);
   for(let j=0;j<5;j++)add('iron',x+.13,f+.40+j*.51,125.92,.09,.09,.065);
 }
 // Two complete rows of bunks, mattresses, abandoned blankets.
 for(const s of [-1,1]){
   const z=s===-1?126.35:135.65;
   for(let i=0;i<5;i++){
     const x=31.2+i*2.35;
     for(const dx of [-.94,.94])for(const dz of [-.76,.76])add('wood',x+dx,f+1.12,z+dz,.16,2.24,.16);
     for(const y of [.38,1.55]){
       for(let j=0;j<10;j++)add('wood',x-.91+j*.20,f+y,z,.19,.13,1.54);
       for(const dz of [-.73,.73])add('iron',x,f+y,z+dz,1.96,.19,.13);
       for(const dx of [-.91,.91])add('wood',x+dx,f+y+.12,z,.13,.24,1.52);
       add('dust',x,f+y+.17,z,1.74,.19,1.36);
       for(let a=0;a<8;a++)for(let b=0;b<5;b++){
         if(a>=6&&b>=3)continue;
         add((a+b)%8?'cloth':'dust',x-.76+a*.19,f+y+.29+(a%3)*.01,z-.56+b*.24,.19,.06,.23);
       }
       add('cloth',x-.62,f+y+.34,z+.49,.46,.14,.32);
     }
     for(const dz of [-.73,.73])for(let j=0;j<8;j++)
       add('rust',x+.93,f+.26+j*.25,z+dz,.05,.10,.07);
   }
 }
 // Narrow lockers, hinges and chipped handles.
 for(let i=0;i<4;i++){
   const z=129.25+i*1.10;
   add('basalt',46.5,f+1.18,z,1.6,2.36,1.03);
   for(let row=0;row<9;row++)for(let col=0;col<5;col++)
      add((row+col)%4?'iron':'rust',45.68,f+.14+row*.255,z-.41+col*.20,.11,.244,.192);
   add('rust',45.66,f+1.27,z+.22,.12,.22,.09);
 }
 // Bank-side damp scree and frost traces: flush nonmineable inlay.
 // No extra water or phase source.
 for(const s of firstMineDeepWorks.snakes)for(let i=-6;i<=6;i++)for(let j=-5;j<=5;j++){
   if(Math.hypot(i,j)>5.6+Math.sin(i*4+j*3)*.7)continue;
   const x=s.east+i*.13,z=s.north+j*.11;
   if(z>=136.94||x<-47.9||x>47.9||x>-4.28&&x<7.48)continue;
   add((i*i+j*j)%4?'dust':'frost',x,f+.009,z,.125,.018,.103);
 }
 }

 return parts;
}
export const originalDeepWorkFamilies=Object.keys(colors) as K[];
export function originalDeepWorkPixels(k:K){
 const data=new Uint8Array(1024);for(let j=0;j<256;j++){const d=((j*17+Math.floor(j/16)*11)%23)-11;for(let c=0;c<3;c++)data[j*4+c]=Math.max(0,Math.min(255,((colors[k]>>(16-c*8))&255)+d));data[j*4+3]=255}
 return data;
}
// Exact old BoxGeometry topology, normals and UVs (DataTexture.flipY=false).
export const originalDeepWorkBox={"positions":[0.5,0.5,0.5,0.5,0.5,-0.5,0.5,-0.5,0.5,0.5,-0.5,-0.5,-0.5,0.5,-0.5,-0.5,0.5,0.5,-0.5,-0.5,-0.5,-0.5,-0.5,0.5,-0.5,0.5,-0.5,0.5,0.5,-0.5,-0.5,0.5,0.5,0.5,0.5,0.5,-0.5,-0.5,0.5,0.5,-0.5,0.5,-0.5,-0.5,-0.5,0.5,-0.5,-0.5,-0.5,0.5,0.5,0.5,0.5,0.5,-0.5,-0.5,0.5,0.5,-0.5,0.5,0.5,0.5,-0.5,-0.5,0.5,-0.5,0.5,-0.5,-0.5,-0.5,-0.5,-0.5],"normals":[1,0,0,1,0,0,1,0,0,1,0,0,-1,0,0,-1,0,0,-1,0,0,-1,0,0,0,1,0,0,1,0,0,1,0,0,1,0,0,-1,0,0,-1,0,0,-1,0,0,-1,0,0,0,1,0,0,1,0,0,1,0,0,1,0,0,-1,0,0,-1,0,0,-1,0,0,-1],"uvs":[0,1,1,1,0,0,1,0,0,1,1,1,0,0,1,0,0,1,1,1,0,0,1,0,0,1,1,1,0,0,1,0,0,1,1,1,0,0,1,0,0,1,1,1,0,0,1,0],"indices":[0,2,1,2,3,1,4,6,5,6,7,5,8,10,9,10,11,9,12,14,13,14,15,13,16,18,17,18,19,17,20,22,21,22,23,21]} as const;
