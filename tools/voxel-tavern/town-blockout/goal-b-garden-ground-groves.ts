import {Box3,Group,LOD,Mesh,Vector3,type BufferGeometry,type Material} from 'three';
import {loadFloatingGardenTreeAssets,type GardenTerrainSupport} from './alien-world/geometry/floating-garden-isles';
type Point=Readonly<{east:number;north:number}>;
type Bounds=Readonly<{minE:number;maxE:number;minN:number;maxN:number;minY:number;maxY:number}>;
export type GardenGroundGrovesOptions=Readonly<{
 room:'dome'|'isles';supportAt:GardenTerrainSupport;
 blocked:(east:number,north:number,feet:number,radius:number,bodyHeight:number)=>boolean;
 route?:readonly Point[];sources?:readonly LOD[];
}>;
const clusters={
 dome:[[68,88],[93,76],[85,106],[111,88],[42,92],[94,91],[123,164],[162,187],[253,196],[245,241],[302,303],[383,305],[389,367],[112,43],[154,105],[310,185],[171,225],[257,175],[382,341]],
 isles:[[68,87],[93,83],[38,94],[107,99],[123,146],[159,200],[187,292],[283,319],[311,299],[295,343],[345,399],[371,384],[402,378],[445,313],[433,91],[93,36],[330,159],[460,440]],
} as const;
function distanceToSegment(p:Point,a:Point,b:Point){
 const dx=b.east-a.east,dn=b.north-a.north,l2=dx*dx+dn*dn;
 const t=l2?Math.max(0,Math.min(1,((p.east-a.east)*dx+(p.north-a.north)*dn)/l2)):0;
 return Math.hypot(p.east-a.east-dx*t,p.north-a.north-dn*t);
}
function seeded(seed:number){let s=seed>>>0;return ()=>((s=(Math.imul(s,1664525)+1013904223)>>>0)/4294967296);}
const e=(east:number,north:number)=>({east,north});
const islesRoutes=[
 [e(64,64),e(200,350),e(211,344)], // approach and stair
 [e(211,344),e(245,282),e(250,280),e(267.83,290.97),e(380,360)], // complete launch/glide corridor
 [e(380,360),e(400,340),e(400,70),e(80,70),e(80,64)],
];
const domeProtected=[{east:64,north:64,r:7},{east:80,north:64,r:7},{east:208,north:192,r:32},{east:356,north:340,r:22}];
const islesProtected=[{east:64,north:64,r:7},{east:80,north:64,r:7},{east:250,north:280,r:25},{east:318,north:238,r:16},{east:178,north:225,r:14},{east:380,north:360,r:12}];
/** Conservative exact transformed low-triangle bounds; only triangles with
 * vertices below body headroom contribute to blockers. High canopy remains
 * overhead, not an invisible cylinder through the entire tree. */
function lowBounds(root:LOD,baseY:number):Bounds|undefined{
 root.updateMatrixWorld(true);
 const box=new Box3(),p=new Vector3(),triangle=[new Vector3(),new Vector3(),new Vector3()];
 root.levels[0]!.object.traverse(o=>{
  const m=o as Mesh;if(!m.isMesh)return;
  const g=m.geometry,a=g.getAttribute('position'),idx=g.index;
  for(let i=0;i+2<(idx?.count??a.count);i+=3){
   for(let j=0;j<3;j++)triangle[j]!.fromBufferAttribute(a,idx?idx.getX(i+j):i+j).applyMatrix4(m.matrixWorld);
   if(triangle.every(v=>v.y>baseY+2.25))continue;
   for(const v of triangle)box.expandByPoint(p.copy(v));
  }
 });
 return box.isEmpty()?undefined:{minE:box.min.x,maxE:box.max.x,minN:-box.max.z,maxN:-box.min.z,minY:box.min.y,maxY:box.max.y};
}
function releaseSource(root:Group){
 const gs=new Set<BufferGeometry>(),ms=new Set<Material>();
 root.traverse(o=>{const m=o as Mesh;if(!m.isMesh)return;gs.add(m.geometry);for(const mat of Array.isArray(m.material)?m.material:[m.material])ms.add(mat);});
 gs.forEach(g=>g.dispose());ms.forEach(m=>m.dispose());root.clear();
}
/** Content-side ecology layer. Uses the four existing, licensed EZ-Tree
 * prototypes at all three LOD levels. The grove has no terrain authority. */
export async function buildGardenGroundGroves(options:GardenGroundGrovesOptions){
 const sourceOwner=new Group();
 let sources=options.sources;
 if(!sources){try{sources=await loadFloatingGardenTreeAssets(sourceOwner);}catch(err){releaseSource(sourceOwner);throw err;}}
 const group=new Group();group.name='garden-'+options.room+'-ground-groves';
 group.userData={terrainOwner:'goal-a',authority:false,source:'existing-ez-tree-4x3',staticPrototype:true};
 const placements:Array<{east:number;north:number;height:number;species:number;radius:number;bounds:Bounds}>=[];
 const rand=seeded(options.room==='dome'?20270102:20270103);
 const paths=options.room==='dome'?[options.route??[]]:islesRoutes;
 const protectedDisks=options.room==='dome'?domeProtected:islesProtected;
 const offsets=[[-5,-4],[5,-3],[-3,6],[6,7],[0,0]] as const;
 for(const [ci,[ce,cn]] of clusters[options.room].entries()){
  for(const [j,[de,dn]] of offsets.entries()){
   const species=(ci+j*3)%sources.length,source=sources[species]!;
   if(!source?.levels.length)continue;
   const east=ce+de+(rand()-.5)*2.0,north=cn+dn+(rand()-.5)*2.0;
   const height=options.supportAt(east,north);if(height===undefined||!Number.isFinite(height))continue;
   const root=source.clone(true);root.name='garden-grove-'+ci+'-'+j;
   const scale=source.scale.x*(.82+rand()*.57);root.scale.setScalar(scale);
   root.rotation.y=rand()*Math.PI*2;root.position.set(east,height-.16,-north);root.updateMatrixWorld(true);
   const full=new Box3().setFromObject(root);
   if(full.isEmpty())continue;
   const radius=Math.hypot(Math.max(Math.abs(full.min.x-east),Math.abs(full.max.x-east)),Math.max(Math.abs(full.min.z+north),Math.abs(full.max.z+north)));
   const p={east,north};
   if(east-radius<1||north-radius<1||east+radius>511||north+radius>511)continue;
   if(protectedDisks.some(a=>Math.hypot(east-a.east,north-a.north)<a.r+radius+2))continue;
   if(paths.some(path=>path.some((a,i)=>i>0&&distanceToSegment(p,path[i-1]!,a)<radius+(options.room==='isles'?8:3.4))))continue;
   if(placements.some(a=>Math.hypot(east-a.east,north-a.north)<Math.max(3.2,(a.radius+radius)*.56)))continue;
   // All four trunk-foot samples must be on canonical ground; no floating roots.
   const feet=[[east-.4,north],[east+.4,north],[east,north-.4],[east,north+.4]] as const;
   if(feet.some(([x,n])=>{const y=options.supportAt(x,n);return y===undefined||Math.abs(y-height)>.35||options.blocked(x,n,y,.28,1.8);}))continue;
   const bounds=lowBounds(root,height);if(!bounds)continue;
   root.userData={source:'existing-ez-tree',species,collision:'transformed low-triangle bounds',authority:false};
   group.add(root);placements.push({east,north,height,species,radius,bounds});
  }
 }
 let disposed=false;
 return {group,placements:Object.freeze(placements),
  blocked(east:number,north:number,feet:number,radius=.28,bodyHeight=1.8){
   if(disposed)return false;
   return placements.some(({bounds:b})=>feet<b.maxY&&feet+bodyHeight>b.minY&&east>=b.minE-radius&&east<=b.maxE+radius&&north>=b.minN-radius&&north<=b.maxN+radius);
  },
  dispose(){if(disposed)return;disposed=true;group.removeFromParent();group.clear();if(!options.sources)releaseSource(sourceOwner);}
 };
}
