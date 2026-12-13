import {skyDreamResidentAt,skyDreamResidentStations} from '../../../shared/sky-dream-residents';
import type {SkyDreamView} from '../network/sky-dream-bridge';
type Node={enabled:boolean;findByName(name:string):Node|null};
const names=['sky-city-dream-falling-petals','sky-city-dormitory-dream-windows','sky-city-dream-street-lanterns','sky-city-dream-resident-echoes'] as const;
const roots=new WeakMap<Node,{groups:Node[];active?:boolean}>();
/** These names come from the pinned original sky GLB, including the previously
 * invisible groups exported by the source builder. No additional geometry. */
export function syncOriginalSkyDreamArt(root:Node|undefined,active=false){
 if(!root)return false;let entry=roots.get(root);
 if(!entry){const groups=names.map(n=>root.findByName(n));if(groups.some(n=>!n)){for(const n of groups)if(n)n.enabled=false;return false;}entry={groups:groups as Node[]};roots.set(root,entry);}
 if(entry.active!==active){for(const n of entry.groups)n.enabled=active;entry.active=active;}return true;
}
export function originalSkyDreamOffer(root:Node|undefined,view:SkyDreamView|undefined,foot:{east:number;north:number;height:number}){
 if(!root||!view?.active||view.mask===15)return;
 const who=skyDreamResidentAt(foot.east,foot.height-750,-foot.north);
 if(!who||!root.findByName('sky-city-dream-resident-echoes')?.enabled||!root.findByName('sky-city-resident-echo-'+who)?.enabled)return;
 const bit=1<<skyDreamResidentStations.findIndex(r=>r[0]===who);
 return !(view.mask&bit)||who==='陈星垣'&&view.mask===7?who:undefined;
}
