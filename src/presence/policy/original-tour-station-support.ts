type PhysicalQuery={query(q:{domainId:string;east:number;north:number;heightH:number;maxDrop:number}):{topH:number}|null;
 bodyBlocked(q:{domainId:string;east:number;north:number;standH:number;radius:number;bodyHeight:number;supportHeight:number}):boolean};
/** Port shared by the mounted server rail and the entrance HUD. The source must be the live
 * domain SupportIndex. Only the loader can attest that this exact railway is presently resident. */
export function originalTourStationSupport(source:PhysicalQuery,live:()=>boolean,capsule:{radius:number;height:number}){
 if(!Number.isFinite(capsule.radius)||!Number.isFinite(capsule.height)||capsule.radius<=0||capsule.height<=0)throw Error('invalid locomotion capsule');
 return (east:number,north:number,height:number)=>{
   if(!live()||![east,north,height].every(Number.isFinite))return false;
   const domainId='town';const hit=source.query({domainId,east,north,heightH:height+.025,maxDrop:.05});
   return !!hit&&Math.abs(hit.topH-height)<=.025&&!source.bodyBlocked({domainId,east,north,standH:hit.topH,supportHeight:hit.topH,radius:capsule.radius,bodyHeight:capsule.height});
 };
}
