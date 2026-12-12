// Verbatim 3.6 prototype block (dbd2c6e01, town-d-r30-forest.ts).
// Keep the Three.js field generator out of the PlayCanvas browser bundle.
import type {ForestKind as Kind, ForestPart, ForestPlacement} from './original-front-forest';
type Part={x:number;y:number;z:number;w:number;h:number;d:number;shade:string;yaw?:number;roll?:number};
const box=(x:number,y:number,z:number,w:number,h:number,d:number,shade:string,yaw=0,roll=0):Part=>({x,y,z,w,h,d,shade,yaw,roll});
function prototype(kind:Kind,variant:number,near:boolean):Part[]{
 const a:Part[]=[];
 if(kind==='pine'||kind==='flagpine'){
   const wind=kind==='flagpine'?.23:0,levels=kind==='pine'?5:4;
   const warm=variant===1,blue=variant===2;
   const dark=warm?'#3e523b':blue?'#314d49':'#2e4938';
   const needle=warm?'#5b6b46':blue?'#4c6864':'#48634b';
   const snow=blue?'#cfdee4':'#dce5e7';
   a.push(box(0,1.65,0,.43,3.3,.43,'#594637'));
   if(near){
     a.push(box(0,.47,0,.49,.90,.51,'#6b5040'));
     for(const s of [-1,1]){
       a.push(box(s*.16,.22,0,.17,.24,.79,'#554637'));
       a.push(box(s*.222,1.37,.08,.035,1.78,.06,'#342c25'));
     }
   }
   for(let j=0;j<levels;j++){
     const y=2.25+j*1.0,w=(2.25-j*.38)*(variant===1?1.04:.93),shift=j*wind;
     const twist=j*.31+variant*.18;
     a.push(box(shift,y,0,w*1.35,.62,w*.78,dark,twist));
     a.push(box(shift,y+.25,0,w*.78,.73,w*1.35,needle,twist));
     a.push(box(shift,y+.65,0,w*.67,.14,w*.73,snow,twist));
     if(near)for(let k=0;k<4;k++){
       const angle=k*Math.PI/2+twist,dirX=Math.cos(angle),dirZ=Math.sin(angle);
       const reach=w*(.53+.07*((j+k+variant)%3));
       const x=shift+dirX*reach,z=dirZ*reach;
       a.push(box(x,y-.13,z,w*.55,.28,w*.42,dark,-angle));
       a.push(box(x,y+.065,z,w*.47,.105,w*.34,snow,-angle));
       if((j+k+variant)%2===0)a.push(box(x+dirX*w*.12,y-.34,z+dirZ*w*.12,w*.22,.30,w*.22,needle,-angle));
     }
   }
   a.push(box(levels*wind,2.3+levels,0,.55,.94,.60,needle));
   if(near)a.push(box(levels*wind,2.78+levels,0,.38,.22,.40,snow));
 }else if(kind==='shrub'){
   a.push(box(0,.24,0,1.4,.46,1.2,'#536247',.3),box(.48,.51,.25,.8,.55,.9,'#667658',.2),box(-.36,.52,-.25,.75,.65,.75,'#475a44'),box(.46,.82,.25,.62,.10,.62,'#d1dadc'));
 }else{
   const tint=variant===0?'#737870':variant===1?'#8c7c6c':'#637179';
   a.push(box(0,.38,0,1.8,.92,1.6,tint,.35),box(.2,1.01,-.1,1.24,.43,1.1,'#969991',.35),box(-.61,.32,.37,.7,.66,.75,'#5d655e',-.3),box(.23,1.26,-.1,1.02,.13,.85,'#d2dce0',.35));
   if(near){
     a.push(box(.73,.22,-.47,.54,.48,.61,'#59636a',.67),box(-.28,.91,.37,.69,.16,.35,'#b0aaa0',.35));
     a.push(box(.58,.54,.57,.16,.73,.08,'#4c514d',.22,.17),box(.13,.83,-.49,.74,.065,.13,'#b8c5cb',.35));
   }
 }
 return a;
}

const cache = new Map<string, ForestPart[]>();
export function originalForestParts(p: ForestPlacement, near: boolean): readonly ForestPart[] {
  const variant = Math.abs(Math.round(p.east*7+p.north*13))%3;
  const key = p.kind + variant + (near ? 'n' : 'f');
  let parts = cache.get(key);
  if (!parts) {
    parts = prototype(p.kind, variant, near).map(b => ({
      center: [b.x,b.y,b.z], size: [b.w,b.h,b.d], shade:b.shade, yaw:b.yaw, roll:b.roll,
    }));
    cache.set(key, parts);
  }
  return parts;
}
