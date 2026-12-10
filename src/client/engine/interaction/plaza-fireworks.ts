import {Color,Vec3,type AppBase} from 'playcanvas';
import {publicFireworksStand as stand,fireworksSiteRangeMetres,fireworksShowMs,isFireworksSeed,isFireworksTheme} from '../../../presence/firework-sites';
import {makePlayerFireworksTable} from '../../../shared/plaza-firework-score';

export function plazaFireworksOffer(domain:string,p:{east:number;north:number;grounded:boolean},certify:()=>boolean){
 return domain==='town'&&p.grounded&&Math.hypot(p.east-stand.east,p.north-stand.north)<=fireworksSiteRangeMetres&&certify();
}
/** The normal signed-in Presence relay starts the display, never a local key press.
 * Same authored show, seeded timing, launch coordinates and colours as 3.x. */
export function createPlazaFireworks(app:Pick<AppBase,'drawLines'>){
 let active:ReturnType<typeof makePlayerFireworksTable>|undefined,start=-Infinity;
 const rays=24,pts=Array.from({length:rays*2},()=>new Vec3()),colors=[new Color(),new Color()];
 return {
  accept(e:Record<string,unknown>,now:number){
   if(e.type!=='event'||e.kind!=='fireworks'||!isFireworksSeed(e.seed)||!isFireworksTheme(e.theme)||
    !Number.isInteger(e.from)||Number(e.from)<1||Number(e.from)>65535||!Number.isSafeInteger(e.startAt)||!Number.isFinite(now))return false;
   const at=Number(e.startAt);if(at<=start||at>now+2000||at+fireworksShowMs<=now)return false;
   active=makePlayerFireworksTable(e.seed,e.theme);start=at;return true;
  },
  draw(now:number,visible:boolean){
   if(!active)return;
   const age=(now-start)/1000;if(age>=active.duration){active=undefined;return}
   if(!visible||!Number.isFinite(age)||age<0)return;
   for(const b of active.bursts){
    const t=age-b.time;if(t<-.8||t>2.2)continue;
    colors[0]!.fromString(b.outer);colors[1]!.fromString(b.inner);
    if(t<0){const u=1+t/.8,[x,y,z]=stand.launch,p=pts[0]!,q=pts[1]!;
     p.set(x+(b.x-x)*u,y+(b.y-y)*u,z+(b.z-z)*u);q.set(p.x,p.y-1,p.z);app.drawLines([p,q],colors[1]!);continue}
    const r=b.radius*(1-Math.exp(-2*t)),fall=(b.shape==='willow'?3:1.4)*t*t;
    for(let j=0;j<rays;j++){
     const h=b.shape==='ring'?Math.sin(j*2*Math.PI/rays):1-2*(j+.5)/rays;
     const a=b.shape==='ring'?0:j*2.39996323,w=b.shape==='ring'?Math.cos(j*2*Math.PI/rays):Math.sqrt(1-h*h);
     const dx=Math.cos(a)*w,dy=h,dz=Math.sin(a)*w;
     pts[2*j]!.set(b.x+r*dx,b.y+r*dy-fall,b.z+r*dz);
     pts[2*j+1]!.set(b.x+.91*r*dx,b.y+.91*r*dy-fall,b.z+.91*r*dz);
    }
    app.drawLines(pts,colors[0]!);
   }
  }
 };
}
