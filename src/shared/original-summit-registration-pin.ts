import value from './original-summit-registration-pin.json' with {type:'json'};
import cloud from './original-cloud-registration-pin.json' with {type:'json'};
export const originalSummitRegistration=value,originalCloudRegistration=cloud;
export function originalSummitRegistrationBlocks(east:number,north:number,feet:number,radius:number,body:number,cloudDeck=false){
 const slack=cloudDeck?0:.025;
 return (cloudDeck?cloud:value).boxes.some(([x,y,z,X,Y,Z])=>feet+slack<Y!&&feet+body-slack>y!&&Math.hypot(Math.max(x!-east,east-X!,0),Math.max(z!+north,-north-Z!,0))<radius);
}
