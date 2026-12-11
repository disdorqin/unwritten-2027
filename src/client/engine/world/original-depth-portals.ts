/** Original same-foot R30 walking thresholds. No lift, fake item or direct
 * room skip. The mounted source and prepared receiver remain separate gates;
 * the formal Presence server alone accepts a domain revision. */
import {undergroundTransferConnections} from '../../../../tools/voxel-tavern/town-blockout/underground-world-transfer-policy';
import {findReadyDomainPortal,type DomainPortalBinding} from './domain-portal-transfer';
type Foot=Readonly<{east:number;north:number;height:number}>;
const links=undergroundTransferConnections.filter(c=>c.id.includes('/ramp-'));
const byDomain=new Map<string,DomainPortalBinding[]>();
for(const l of links){
 const p=Object.freeze({portalId:'original-depth/'+l.id,fromDomain:l.fromDomain,toDomain:l.toDomain,sourceAnchor:Object.freeze({...l.departure}),targetFoot:Object.freeze({...l.landing}),radius:l.departureRadius});
 const row=byDomain.get(l.fromDomain)??[];row.push(p);byDomain.set(l.fromDomain,row);
}
const all=Object.freeze([...byDomain.values()].flat());
export const originalDepthDomains=Object.freeze([...byDomain.keys()]);
export function isOriginalDepthPortal(p:DomainPortalBinding){
 return all.some(a=>a.portalId===p.portalId&&a.fromDomain===p.fromDomain&&a.toDomain===p.toDomain&&a.radius===p.radius&&
  a.sourceAnchor.east===p.sourceAnchor.east&&a.sourceAnchor.north===p.sourceAnchor.north&&a.sourceAnchor.height===p.sourceAnchor.height&&
  a.targetFoot.east===p.targetFoot.east&&a.targetFoot.north===p.targetFoot.north&&a.targetFoot.height===p.targetFoot.height);
}
export function originalDepthPortal(o:{domain:string;foot:Foot;grounded:boolean;locked:boolean;admitted:(domain:string)=>boolean;sourceReady:(p:DomainPortalBinding)=>boolean}):DomainPortalBinding|undefined{
 if(o.locked||!o.grounded||![o.foot.east,o.foot.north,o.foot.height].every(Number.isFinite)||!o.admitted(o.domain))return;
 return findReadyDomainPortal(byDomain.get(o.domain)??[],o.domain,p=>
  Math.hypot(o.foot.east-p.sourceAnchor.east,o.foot.north-p.sourceAnchor.north,o.foot.height-p.sourceAnchor.height!)<=p.radius&&
  o.admitted(p.toDomain)&&o.sourceReady(p));
}
