// Canonical fixed upper-ropeway deck and end rail envelope.
export const summitDockFrame={east:300,north:676} as const;
type Dock={east:number;north:number;height:number;yaw:number;cabin:number};
const offset=(d:Dock,e:number,n:number)=>{
 const x=e-d.east,z=n-d.north,c=Math.cos(d.yaw),s=Math.sin(d.yaw);
 return {u:x*c+z*s,v:x*s-z*c};
};
export function summitDockFloor(d:Dock,e:number,n:number,r=.27){
 const {u,v}=offset(d,e,n);
 return Math.abs(u)<=2.4-r&&Math.abs(v)<=2.5-r ? d.height : undefined;
}
export function summitDockRail(d:Dock,e:number,n:number,h:number,r=.27,body=1.8){
 if(h+body<=d.height||h>=d.height+1.02)return false;
 const {u,v}=offset(d,e,n),edge=u*(d.cabin===0?1:-1);
 return edge>.16-r&&edge<2.29+r&&Math.abs(Math.abs(v)-2.38)<.07+r;
}
