/** Read only the already-mounted original high-detail model; no duplicate geometry. */
type XYZ={x:number;y:number;z:number};
type City={group:{getObjectByName(s:string):{position:XYZ}|undefined};step(f:XYZ,x:number,z:number):XYZ|undefined;
 towerRoute:readonly(readonly number[])[];observatoryAccess:{bridgeEnd:{x:number;z:number};upperY:number}};
const courts=new WeakMap<City,XYZ[]>();
export function skyDreamVisitAt(model:City,p:XYZ):0|1|2|4{
 if(![p.x,p.y,p.z].every(Number.isFinite))return 0;
 const foot=model.step(p,p.x,p.z);if(!foot||Math.abs(foot.y-p.y)>.025)return 0;
 const near=(x:number,y:number,z:number)=>Math.hypot(x-p.x,z-p.z)<=.85&&Math.abs(y-p.y)<=.18;
 const upper=model.observatoryAccess;if(near(upper.bridgeEnd.x,upper.upperY,upper.bridgeEnd.z))return 1;
 const top=model.towerRoute.at(-1);if(top&&near(top[0]!,top[1]!,top[2]!))return 2;
 let stones=courts.get(model);if(!stones){stones=[1,2].flatMap(g=>{const p=model.group.getObjectByName('sky-city-tree-court-gate-'+g+'-paver-4')?.position;return p?[p]:[]});courts.set(model,stones);}
 return stones.some(q=>near(q.x,0,q.z))?4:0;
}
