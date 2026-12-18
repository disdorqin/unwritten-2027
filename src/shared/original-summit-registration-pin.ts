import value from './original-summit-registration-pin.json' with {type:'json'};
export const originalSummitRegistration = value;
export function originalSummitRegistrationBlocks(east:number,north:number,feet:number,radius:number,body:number){
 return value.boxes.some(([x,y,z,X,Y,Z])=>feet+.025<Y!&&feet+body-.025>y!&&Math.hypot(Math.max(x!-east,east-X!,0),Math.max(z!+north,-north-Z!,0))<radius);
}
