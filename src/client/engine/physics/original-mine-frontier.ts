import data from './original-mine-frontier.json';
/** This lookup supplies neither a height nor a passage: the original closed mine
 * layout still owns both. Never apply a mask computed for different visual bytes. */
export function originalMineFrontier(visualSha:string|undefined){
 if(visualSha!==data.visualSHA||data.authority!=='none')throw Error('mine frontier visual mismatch');
 const {x0,z0,step,nx,nz,rows}=data.grid;
 return {bounds:[x0,x0+step*nx,z0,z0+step*nz] as const,contains:(x:number,z:number)=>{
   const ix=Math.floor((x-x0)/step),iz=Math.floor((z-z0)/step);
   if(ix<0||ix>=nx||iz<0||iz>=nz||!Number.isInteger(ix)||!Number.isInteger(iz))return false;
   const row=rows[iz]!;for(let i=0;i<row.length;i+=2){if(ix<row[i]!)return false;if(ix<=row[i+1]!)return true;}return false;
 }};
}
