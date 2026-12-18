import source from './original-summit-wing-frame.json' with {type:'json'};

export const originalWingRackPin = Object.freeze({uri:source.uri,sha256:source.sha256,bytes:source.bytes});
export const originalWingRackPosition = source.position as [number,number,number];
/** The original rack's fifteen solid frame pieces; never a walkable floor. */
export function originalWingRackFrameBlocks(east:number,north:number,height:number,radius:number,body:number){
 if(east<367.3-radius||east>368.5+radius||north<1690.3-radius||north>1693.9+radius||height+.025>=802.4||height+body-.025<=800)return false;
 return source.boxes.some(([x,y,z,X,Y,Z])=>height+.025<Y!&&height+body-.025>y!&&Math.hypot(Math.max(x!-east,east-X!,0),Math.max(z!+north,-north-Z!,0))<radius);
}
