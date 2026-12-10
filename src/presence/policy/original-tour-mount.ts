import type {originalTourHostSession} from './original-tour-host-session.js';
/** Only install after the original train model/route and station body/ground were certified.
 * Never derive station clearance from client poses or from the route manifest alone. */
export type OriginalTourMount={
 clockAt:(wallMs:number)=>Parameters<typeof originalTourHostSession>[0]&{update(seconds:number):unknown};
 stand:(east:number,north:number,height:number)=>boolean;
};
