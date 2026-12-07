/** Local capability/admission guard, NOT authentication or server authority.
 * New space experiences are PC-only. Existing town/sky/Weiyang/alien
 * domains retain their existing mobile policies.
 */
export type DeviceSignals=Readonly<{mobileHint?:boolean;userAgent:string;platform:string;maxTouchPoints:number;coarsePrimary:boolean;finePointer:boolean}>;
export function allowsNewSpaceResources(d:DeviceSignals):boolean {
  if(d.mobileHint===true||/Android|iPhone|iPad|iPod|Mobile|Tablet/i.test(d.userAgent)||
    (/^Mac/i.test(d.platform)&&d.maxTouchPoints>1))return false;
  return !(d.coarsePrimary&&!d.finePointer);
}
export function browserAllowsNewSpaceResources():boolean{
  const n=navigator as Navigator&{userAgentData?:{mobile?:boolean}};
  return allowsNewSpaceResources({mobileHint:n.userAgentData?.mobile,userAgent:n.userAgent,platform:n.platform,
    maxTouchPoints:n.maxTouchPoints,coarsePrimary:matchMedia('(pointer: coarse)').matches,
    finePointer:matchMedia('(any-pointer: fine)').matches});
}
export function newSpaceDomain(domainId:string):boolean{
  return /^candidate-(?:fleet|orbital-visuals|weiyang-(?:service|tremor)|x0[1-6])$/.test(domainId);
}
