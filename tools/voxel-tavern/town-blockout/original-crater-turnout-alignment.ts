/** Geometry alone. No train dispatch, switch preference or movement permission. */
type P=Readonly<{east:number;north:number;y:number}>;
type Plan={variant:{points:readonly (readonly number[])[]};points:readonly P[]};
const horizontal=(a:P,b:P)=>Math.hypot(a.east-b.east,a.north-b.north);
const finite=(p:P)=>[p.east,p.north,p.y].every(Number.isFinite);
export function originalCraterTurnoutAlignment(original:readonly P[],plan:Plan){
 const join=149,last=plan.points.at(-1),throat=plan.variant.points.map(([east,north,y])=>({east,north,y}));
 if(original.length!==600||!last||throat.length!==48||plan.points.length!==146||
    !original.every(finite)||!plan.points.every(finite)||!throat.every(finite))throw Error('original crater alignment changed');
 const hasJoin=(a:P,b:P)=>horizontal(a,b)<.00001&&Math.abs(a.y-b.y)<.00001;
 if(!hasJoin(last,original[join])||!hasJoin(throat.at(-1)!,plan.points[0]))throw Error('original crater turnout gap');
 const points=[...throat.slice(0,-1),...plan.points,...original.slice(join+1)];
 let maxGrade=0,minRadius=Infinity;
 for(let i=1;i<points.length;i++){
   const a=points[i-1],b=points[i],span=horizontal(a,b);
   if(span<=1e-6)throw Error('degenerate original crater rail segment');
   maxGrade=Math.max(maxGrade,Math.abs(b.y-a.y)/span);
   if(i<2)continue;
   const c=points[i-2],cross=Math.abs((a.east-c.east)*(b.north-c.north)-(a.north-c.north)*(b.east-c.east));
   if(cross>1e-8)minRadius=Math.min(minRadius,horizontal(c,a)*span*horizontal(c,b)/(2*cross));
 }
 if(maxGrade>.12||minRadius<22)throw Error('original crater grade/radius gate');
 return {points,maxGrade,minRadius};
}
