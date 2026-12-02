import type {AircraftPoint} from '../shared/aircraft-flight.js';
import type {GoalBFlightRuntimeSnapshot} from '../shared/goal-b-flight-wire.js';
import type {GoalBStarportAssemblyHost} from '../shared/goal-b-starport-assembly.js';
import type {GuestFlightRecord} from './anonymous-guest-ledger.js';
import type {WorldTransferPolicy} from './world-domain-transfer-router.js';

export type MountedFlightContext=Readonly<{principalId:string;domainId:string;domainRevision:number;foot:AircraftPoint;fresh:boolean;connected:boolean}>;
export type MountedFlightTransaction=Readonly<{
 context(id:string):MountedFlightContext|undefined;
 readFlight(id:string):GuestFlightRecord|undefined;
 readIgnition:GoalBStarportAssemblyHost['readIgnition'];
 flightPermitted(id:string):boolean;
 canEnterSky(id:string):boolean;
 commitFlight(id:string,expected:GuestFlightRecord,next:GuestFlightRecord,landing:Readonly<{domainId:'mountain'|'sky';foot:AircraftPoint}>|undefined,guard:()=>boolean):boolean|Promise<boolean>;
 now():number;
 tickSeconds():number;
}>;
export type MountedFlightRuntime=Readonly<{
 action(c:MountedFlightContext,intent:unknown):Promise<boolean>;
 snapshot(id:string,version:number):Promise<GoalBFlightRuntimeSnapshot|undefined>;
 tick(id:string):Promise<boolean>;
 blocksMotion(id:string):boolean;
 awaitingSky(id:string):boolean;
 allowsTransfer(id:string,target:string):boolean;
 transfer:WorldTransferPolicy;
 disconnect(id:string):void;
}>;
export type MountedFlightFactory=(tx:MountedFlightTransaction,fuel:(id:string)=>number|undefined)=>MountedFlightRuntime;
