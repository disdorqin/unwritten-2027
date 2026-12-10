import lever from './original-mine-winch-frontier.json';
import data from './original-mine-frontier.json';
/** This lookup supplies neither a height nor a passage: the original closed mine
 * layout still owns both. Never apply a mask computed for different visual bytes. */
export function originalMineFrontier(visualSha:string|undefined){
 if(visualSha!==data.visualSHA||visualSha!==lever.visualSHA||data.authority!=='none'||lever.authority!=='none')throw Error('mine frontier visual mismatch');
 const {x0,z0,step,nx,nz}=data.grid,l=lever.grid;
 const contains=(g:typeof data.grid,x:number,z:number)=>{
   const ix=Math.floor((x-g.x0)/g.step),iz=Math.floor((z-g.z0)/g.step);
   if(ix<0||ix>=g.nx||iz<0||iz>=g.nz||!Number.isInteger(ix)||!Number.isInteger(iz))return false;
   const row=g.rows[iz]!;for(let i=0;i<row.length;i+=2){if(ix<row[i]!)return false;if(ix<=row[i+1]!)return true;}return false;
 };
 return {bounds:[x0,x0+step*nx,z0,Math.max(z0+step*nz,l.z0+l.step*l.nz)] as const,contains:(x:number,z:number)=>contains(data.grid,x,z)||contains(l,x,z)};
}
