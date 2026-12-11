/** Original heat gauge, driven only by the authenticated current snapshot.
 * No local heating clock, material fabrication or interaction authority. */
import type {OriginalForgeHeat} from '../network/underground-deep-gameplay';
type Node={enabled:boolean;setLocalPosition(x:number,y:number,z:number):unknown;setLocalScale(x:number,y:number,z:number):unknown};
type Root={findByName(n:string):Node|null};
const last=new WeakMap<Root,string>();
export function syncOriginalWarriorForgeArt(root:Root|undefined,heat:OriginalForgeHeat|undefined){
 if(!root)return false;
 const gauge=root.findByName('forge-heat-gauge');
 if(!gauge)return false;
 const valid=!!heat&&[heat.level,heat.min,heat.max].every(Number.isFinite)&&heat.level>=0&&heat.level<=1&&heat.min>=0&&heat.max<=1&&heat.min<heat.max;
 if(!valid||!heat){gauge.enabled=false;last.delete(root);return false;}
 const names=['forge-heat-cold','forge-heat-working','forge-heat-hot','forge-heat-indicator'];
 const nodes=names.map(n=>root.findByName(n));
 if(nodes.some(n=>!n)){gauge.enabled=false;last.delete(root);return false;}
 const key=[heat.level,heat.min,heat.max].join('/');
 if(last.get(root)===key&&gauge.enabled)return true;
 const width=1.52,ranges=[[0,heat.min],[heat.min,heat.max],[heat.max,1]];
 for(let i=0;i<3;i++){
  const [from,to]=ranges[i]!,node=nodes[i]!;
  node.enabled=from!<to!;
  node.setLocalScale(width*(to!-from!),.15,.015);
  node.setLocalPosition(width*((from!+to!)/2-.5),0,.04);
 }
 nodes[3]!.setLocalPosition(width*(heat.level-.5),0,.072);
 gauge.enabled=true;last.set(root,key);return true;
}
