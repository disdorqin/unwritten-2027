import {D19_LANDING_DECK_PIN,D19_LANDING_GEAR_PIN,D19_LANDING_RAMP_PIN} from './d19-landing-source.js';
import {readD19ThresholdReadyIntent,type D19ThresholdReadyIntent} from './d19-threshold-wire.js';
export const D19_LANDING_READY_PINS=Object.freeze({deckPin:D19_LANDING_DECK_PIN.sha256,gearPin:D19_LANDING_GEAR_PIN.sha256,rampPin:D19_LANDING_RAMP_PIN.sha256});
export type D19LandingReadyIntent=D19ThresholdReadyIntent&typeof D19_LANDING_READY_PINS;
export function readD19LandingReadyIntent(raw:unknown):D19LandingReadyIntent|undefined{
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return;
 const v=raw as Record<string,unknown>;
 if(Object.keys(v).sort().join(',')!=='deckPin,epoch,gearPin,mountedGeneration,rampPin,ship,supportLease,visualLease'||v.deckPin!==D19_LANDING_READY_PINS.deckPin||v.gearPin!==D19_LANDING_READY_PINS.gearPin||v.rampPin!==D19_LANDING_READY_PINS.rampPin)return;
 const ack=readD19ThresholdReadyIntent({ship:v.ship,epoch:v.epoch,mountedGeneration:v.mountedGeneration,supportLease:v.supportLease,visualLease:v.visualLease});
 return ack?{...ack,...D19_LANDING_READY_PINS}:undefined;
}
