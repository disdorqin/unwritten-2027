import type { Camera,PointLight,Scene,WebGLRenderer } from 'three';
type Receipt={reason:string;ready:{name:string;tag:string;key:string;meshId:number;materialId:number;issueMs:number}[]}
export function createNamedCraterPrewarm():{
 clear:()=>void;
 attempt:(o:{renderer:WebGLRenderer;scene:Scene;camera:Camera;
 exclusions:readonly {light:PointLight;mask:number;owner:string}[];
 budgetMs?:number;now?:()=>number})=>Promise<Receipt>;
};
