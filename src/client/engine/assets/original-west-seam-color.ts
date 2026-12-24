/** Original town-side face colors from the pinned strip, only the three
 * crater edge tiles. Blend colors at decode; positions, normals, indices and
 * S remain the verified original bytes. No material substitution. */
import palette from './original-west-seam-palette.json';
const angle=2*Math.atan2(-.630028,.776572);
const c=Math.cos(angle),s=Math.sin(angle);
export const isOriginalWestColorSeam=(uri:string)=>
 /^\/models\/world-v4\/legacy\/q1\/crater\/q1-crater\.(?:-1|0|1)\.1\.lod[0-2]\.glb(?:[?#]|$)/.test(uri);
export function originalWestSeamColor(localE:number,localN:number,r:number,g:number,b:number):[number,number,number]|undefined{
 const east=-120+c*localE-s*localN,north=185+s*localE+c*localN;
 if(Math.abs(east)>=2||north<140||north>=220)return;
 const target=palette.colors[Math.floor(north)-palette.south];
 if(!target)return;
 // Match the authored strip face at E=0; feather westward within 2m.
 // Fade at the two aperture ends to preserve the other original areas.
 let t=Math.min(1,1-Math.abs(east)/2, north-140,220-north);
 t=t*t*(3-2*t);
 return [Math.round(r+(target[0]!-r)*t),Math.round(g+(target[1]!-g)*t),Math.round(b+(target[2]!-b)*t)];
}
