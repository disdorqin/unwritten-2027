import type {createMountedD09FleetCandidate} from './d09-mounted-fleet-candidate.js';
import type {createMountedD09ExpeditionCandidate} from './d09-mounted-expedition-candidate.js';
import type {createMountedD07ServiceCandidate} from './d07-service-mounted-candidate.js';
import type {createMountedD07Candidate} from './d07-mounted-candidate.js';
import type {GuestCheckpoint} from './anonymous-guest-ledger.js';
import type {ElevatorFoot,ElevatorPacket} from '../shared/goal-b-elevator-wire.js';
import type {SkyWingPacket,SkyWingRecord} from '../shared/goal-b-sky-wing-wire.js';
import type {WorldTransferPolicy,TransferPose} from './world-domain-transfer-router.js';
export type GoalBContact=Readonly<{principalId:string;domainId:string;domainRevision:number;foot:TransferPose;fresh:boolean;connected:boolean;grounded?:boolean;acceptedAt?:number}>;
export type GoalBTransportPeerPorts=Readonly<{
 now():number;wallNow():number;
 orbitalAllowed?(id:string,direction:'enter'|'return'):boolean;
 /** Read-only authenticated durable rejoin, not a fresh movement pose. */
 fleetDurableRecovery?(id:string):GuestCheckpoint|undefined;
 context(id:string):GoalBContact|undefined;
 checkpoint(id:string):GuestCheckpoint|undefined;
 checkpointWalk(id:string):boolean;
 contacts():readonly {principalId:string;domainId:string;foot:ElevatorFoot}[];
 readWing(id:string):SkyWingRecord|undefined;
 commitWing(id:string,prior:SkyWingRecord,next:SkyWingRecord,guard:()=>boolean):boolean;
 commitGuest(id:string,source:GuestCheckpoint,target:GuestCheckpoint):boolean;
}>;
export type MountedGoalBTransport=Readonly<{
 nativeD09Fleet?:ReturnType<typeof createMountedD09FleetCandidate>;
 nativeD09Expedition?:ReturnType<typeof createMountedD09ExpeditionCandidate>;
 nativeD07Service?:ReturnType<typeof createMountedD07ServiceCandidate>;
 nativeD07?:ReturnType<typeof createMountedD07Candidate>;
 blocksMotion(id:string):boolean;
 allowsTransfer(id:string,target:string):boolean;
 action(id:string,revision:number,kind:'sky-wing-action'|'weiyang-elevator-action',intent:unknown):Promise<{accepted:boolean;exitFoot?:TransferPose}>;
 tick(ids:readonly string[]):Promise<void>;
 snapshot(id:string,revision:number,version:number,exitFoot?:TransferPose):Readonly<{kind:'sky-wing-runtime';state:SkyWingPacket}|{kind:'weiyang-elevator-runtime';state:ElevatorPacket}>|undefined;
 transfer:WorldTransferPolicy;
 disconnect(id:string):void;
}>;
export type MountedGoalBTransportFactory=(ports:GoalBTransportPeerPorts)=>Promise<MountedGoalBTransport>;
