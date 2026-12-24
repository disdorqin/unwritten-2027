/** Existing campaign victory authorizes travel only to a formally released
 * client room. Unreleased destinations do not acquire a persistent guest.
 * Keep the authored return policy available for an existing earned guest. */
export function createOriginalExpeditionReleaseRead(options:{
 hub:string;known:Iterable<string>;released?:Iterable<string>;
 victory:(principal:string)=>boolean;
}){
 const known=new Set(options.known),released=new Set(options.released??[]);
 return (principal:string,from:string,to:string)=>{
  if(!principal)return false;
  if(from===options.hub){if(!known.has(to)||!released.has(to))return false;}
  else if(to!==options.hub||!known.has(from))return false;
  try{return options.victory(principal)===true;}catch{return false;}
 };
}
