import type {GraphNode,Vec3} from 'playcanvas';
import type {OriginalGardenDomain} from './original-garden-expedition';
const originalCounts:Record<OriginalGardenDomain,number>={'alien-garden-dome':68,'alien-garden-isles':73};
const levelName=/^ez-tree-(4101|4102|4103|4104)-lod([012])$/;
/** The source Three LOD grouping was exported as ordinary glTF children.
 * Rebind the original 0/80/200m selection before the first draw. No mesh,
 * texture or collision is recreated, and no variant is deleted. */
export function bindOriginalGardenTreeLod(domain:OriginalGardenDomain,roots:readonly GraphNode[],camera:Readonly<Vec3>){
 const groups:{root:GraphNode;levels:GraphNode[];current:number}[]=[];
 function visit(root:GraphNode){
  const original=root.children.map(node=>({node,match:levelName.exec(node.name)})).filter(x=>x.match!==null);
  if(original.length){
   if(original.length!==3||new Set(original.map(x=>x.match![1])).size!==1||new Set(original.map(x=>x.match![2])).size!==3)
    throw Error('incomplete original Garden tree tier set');
   groups.push({root,levels:original.sort((a,b)=>Number(a.match![2])-Number(b.match![2])).map(x=>x.node),current:-1});
  }
  for(const child of root.children)visit(child);
 }
 for(const root of roots)visit(root);
 if(groups.length!==originalCounts[domain])throw Error('original Garden tree group count drift');
 const update=(point:Readonly<Vec3>)=>{
  for(const g of groups){
   const p=g.root.getPosition(),d2=(p.x-point.x)**2+(p.y-point.y)**2+(p.z-point.z)**2;
   const tier=d2>=200**2?2:d2>=80**2?1:0;
   if(tier===g.current)continue;
   g.levels.forEach((n,i)=>{n.enabled=i===tier;});g.current=tier;
  }
 };
 update(camera);
 return {update,count:groups.length};
}
