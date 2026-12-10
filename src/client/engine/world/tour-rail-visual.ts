import type {GraphNode} from 'playcanvas';
import type {TourRailRide} from './tour-rail-ride';

/** Bind only a mounted original tour-rail GLB subtree. No collision, seat or motion authority. */
export function bindTourRailVisual(root:GraphNode) {
  const named=(name:string)=>root.find(n=>n.name===name) as GraphNode[];
  const engines=named('tour-train-engine'), coaches=named('tour-train-coach'), anchors=named('tour-train-under-seat');
  if(engines.length!==1||coaches.length!==2||anchors.length!==1)return;
  const engine=engines[0].parent, middle=anchors[0].parent;
  const others=coaches.map(c=>c.parent).filter(c=>c!==middle);
  if(!engine||!middle||!engine.parent||others.length!==1||!others[0]||!coaches.some(c=>c.parent===middle))return;
  const tail=others[0],nodes=[engine,middle,tail];
  if(new Set(nodes).size!==3 || nodes.some(n=>n.parent!==engine.parent))return;
  // Never move the scene root/track or add a second vehicle. The loader owns destruction.
  return (vehicles:TourRailRide['vehicles'])=>{
    if(vehicles.length!==3||vehicles.some(p=>![p.east,p.north,p.height,p.yaw,p.pitch].every(Number.isFinite)))return false;
    vehicles.forEach((p,i)=>{
      const y=(Math.PI-p.yaw)/2,x=-p.pitch/2;
      nodes[i].setPosition(p.east,p.height,-p.north);
      // Original car mesh forward is +Z. qY * qX keeps original bogie pitch and model orientation.
      nodes[i].setRotation(Math.cos(y)*Math.sin(x),Math.sin(y)*Math.cos(x),-Math.sin(y)*Math.sin(x),Math.cos(y)*Math.cos(x));
    });
    return true;
  };
}
