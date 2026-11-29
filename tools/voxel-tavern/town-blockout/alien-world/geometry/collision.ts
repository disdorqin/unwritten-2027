import {blocked,type TerrainCollider} from '../core/terrain-handoff';
/** Legacy world-Z calling convention, with the original support-only
 * interpretation. All oriented rectangle math lives in the shared core. */
export function isBodyBlocked(colliders:readonly TerrainCollider[],east:number,footY:number,worldZ:number,radius=.32,height=1.7){
 return blocked(colliders,{east,north:-worldZ,height:footY},radius,height,false);
}
