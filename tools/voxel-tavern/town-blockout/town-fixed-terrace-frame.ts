/** Fixed original front-seam frame shared by the source terrace and the
 * static 4.0 selection. The central movable bar belongs solely to C2. */
export type TerraceSolid={e:number;n:number;y:number;w:number;d:number;h:number};
export function terraceSolidHits(s:TerraceSolid,e:number,n:number,y:number,r:number,body=1.8){
 return y+body>s.y-s.h/2&&y<s.y+s.h/2&&Math.hypot(Math.max(0,Math.abs(e-s.e)-s.w/2),Math.max(0,Math.abs(n-s.n)-s.d/2))<r;
}
export function emitFixedTerraceFrame(s:{east:number;north:number}, add:(e:number,n:number,y:number,w:number,d:number,h:number,shade:string,solid?:boolean)=>void){
   for(const e of [s.east-5.6,s.east-2,s.east+2,s.east+5.6]){
    add(e,s.north,347+.55,.48,.55,1.1,'#78848c',true);
    add(e,s.north,348.18,.26,.26,.65,'#48555b',true);
    add(e,s.north,348.53,.48,.48,.12,'#ccd6db');
   }
   // Central old fixed bar is replaced by the real C2 controlled bar.
   for(const e of [s.east-3.8,s.east+3.8]){
    add(e,s.north,347+.62,3.35,.16,1.24,'#5b625f',true);
    add(e,s.north,348.04,3.35,.2,.14,'#bca06b');
   }
   for(const e of [s.east-2,s.east+2])add(e,s.north,349.4,.45,.48,2.2,'#56636a',true);
   add(s.east,s.north,350.55,4.5,.6,.40,'#6d5240');
}
