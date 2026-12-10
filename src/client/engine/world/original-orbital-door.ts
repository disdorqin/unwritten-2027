import type {DomainPortalBinding} from './domain-portal-transfer';
type Room='sky'|'weiyang-hub';
type Point=Readonly<{east:number;north:number;height:number}>;
// Authored approach, not the solid portal slab. Regression recomputes both
// from the original retained ship and Y750 city geometry without a transfer.
const sky=Object.freeze({east:0,north:34.65,height:763.8}),hub=Object.freeze({east:256,north:295.2,height:0});
const gates:Readonly<Record<Room,DomainPortalBinding>>=Object.freeze({
 sky:Object.freeze({portalId:'original-s1-to-docking',fromDomain:'sky',toDomain:'weiyang-hub',sourceAnchor:sky,targetFoot:hub,radius:1.2}),
 'weiyang-hub':Object.freeze({portalId:'original-docking-to-s1',fromDomain:'weiyang-hub',toDomain:'sky',sourceAnchor:hub,targetFoot:sky,radius:1.2})
});
/** Nearby source may prepare resources. It cannot establish story approval,
 * grant a landing, create a ship, or supersede the existing transfer CAS. */
export function originalOrbitalDoor(domain:string,foot:Point,grounded:boolean,sourceMounted:(room:Room,p:Point)=>boolean){
 if(!grounded||(domain!=='sky'&&domain!=='weiyang-hub'))return;
 const gate=gates[domain],a=domain==='sky'?sky:hub;
 if(!(Math.hypot(foot.east-a.east,foot.north-a.north,foot.height-a.height)<=gate.radius)||
    Math.abs(foot.height-a.height)>.025||!sourceMounted(domain,foot)||!sourceMounted(domain,a))return;
 return gate;
}
