/**
 * J-A01: client-led local locomotion for the 4.0 PlayCanvas candidate host.
 *
 * Ordinary town movement is CLIENT-LED (the negotiated formal policy): the
 * host runs the REAL walking rules locally — the same constants and probe
 * shape as the formal viewer (tools/voxel-tavern/town-blockout/viewer.ts):
 *   walk 7.5 m/s, sprint 11.3 m/s, gravity 22, jump impulse sqrt(2*g*1.255)
 *   (a 1.255 m hop), step height 0.43 m, body capsule radius 0.27 m,
 *   5-point ground probing, horizontal blocking on unsupported cells —
 * and publishes the resulting foot through the formal Presence client.
 *
 * Hard boundaries (第三轮联合总装令 J-A01):
 *   - SINGLE motion owner: this sim is the only thing that moves the local
 *     player; snapshots never re-project the local player;
 *   - NO forced snapback: the server's client-led policy means ordinary
 *     walking is never corrected back (Muse's rebound fix preserved);
 *   - NO second physics engine: support queries read the SAME canonical
 *     collider sidecars (SupportIndex) — no Ammo actor drives the player;
 *   - camera follows the local sim IMMEDIATELY (no per-frame server wait).
 */
import type { SupportIndex } from '../physics/support';
import type { PlayerInputState } from './input';

/** Constants copied from the formal viewer's ordinary walking rules. */
export const WALK_METRES_PER_SECOND = 7.5;
export const SPRINT_METRES_PER_SECOND = 11.3;
export const GRAVITY = 22;
export const JUMP_VELOCITY = Math.sqrt(2 * GRAVITY * 1.255);
export const STEP_HEIGHT = 0.43;
export const BODY_RADIUS = 0.27;
/** A ledge may start a natural fall only when a loaded walkable landing is
 * within this drop. Deeper voids/unloaded areas stay blocked, not teleported. */
export const MAX_WALK_OFF_DROP = 4;
export const EYE_HEIGHT = 1.6;
export const LOOK_SENSITIVITY = 0.002;
export const PITCH_LIMIT = 1.5;

export interface WalkInput {
  /** -1..1 forward intent (keys + touch stick, clamped). */
  forward: number;
  /** -1..1 strafe intent (right positive). */
  right: number;
  /** Raw look deltas this frame (pixels). */
  lookDx: number;
  lookDy: number;
  jumpPressed: boolean;
  sprintHeld: boolean;
  /** Optional presentation-derived slowdown; cannot increase the original speed. */
  speedScale?:number;
}

export interface WalkPose {
  east: number;
  north: number;
  height: number;
  yaw: number;
  pitch: number;
  grounded: boolean;
}

/**
 * The local walk simulation. `update` runs one frame of the real rules and
 * returns the new pose; the host owns rendering and Presence publishing.
 */
export class LocalWalkSim {
  private east: number;
  private north: number;
  private height: number;
  private yaw = 0;
  private pitch = 0;
  private riseSpeed = 0;
  private grounded = true;
  private jumpWasPressed = false;
  /** Diagnostics: frames the horizontal probe blocked movement. */
  private blockedFrames = 0;
  private domainId?: string;
  private crouched=false;
  private airLanding?:{east:number;north:number;height:number};
  private previousAirLanding?:{east:number;north:number;height:number};
  private overlapping=false;
  /** A physical contact is not a certified interaction/transfer foot. */
  get needsEscape(){return this.overlapping;}
  get crouching(){return this.crouched;}
  private lowCapsule?: (source:WalkPose, target:{east:number;north:number})=>boolean;
  bindMinePosture(probe:(source:WalkPose,target:{east:number;north:number})=>boolean){this.lowCapsule=probe;}

  constructor(spawn: { east: number; north: number; height: number }, private readonly support: SupportIndex,private readonly clipGroundStep?:(from:WalkPose,to:{east:number;north:number})=>{east:number;north:number}|undefined) {
    this.east = spawn.east;
    this.north = spawn.north;
    this.height = spawn.height;
  }

  get pose(): WalkPose {
    return {
      east: this.east, north: this.north, height: this.height,
      yaw: this.yaw, pitch: this.pitch, grounded: this.grounded,
    };
  }
  get blockedCount(): number { return this.blockedFrames; }

  setDomainId(domainId: string | undefined): void { if(this.domainId!==domainId){this.crouched=false;this.overlapping=false;this.airLanding=this.previousAirLanding=undefined;}this.domainId = domainId; }

  teleport(foot: { east: number; north: number; height: number }): void {
    // Only for server-accepted landings (restored checkpoints / transfers),
    // never a client invention: the host gates every call.
    this.east = foot.east;
    this.north = foot.north;
    this.height = foot.height;
    this.riseSpeed = 0;
    this.airLanding=this.previousAirLanding=undefined;
    this.overlapping=false;
    this.crouched=false;
    this.grounded = true;
  }

  /** Restore only the authenticated saved heading; normal ground corrections
   * preserve the live mouse direction. Pitch is not persisted by the ledger. */
  restoreHeading(yaw:number):void {
    if(!Number.isFinite(yaw))throw Error('invalid restored heading');
    this.yaw=((yaw%(2*Math.PI))+2*Math.PI)%(2*Math.PI);
    this.pitch=0;
  }

  /** 5-point ground probe with the viewer's step allowance. */
  private surfaceAt(east: number, north: number, maxDrop = STEP_HEIGHT + 0.46, probeH = this.height + STEP_HEIGHT): number | undefined {
    if(this.grounded){
      const authored=this.support.queryAuthoredWalk({east,north,standH:this.height,radius:BODY_RADIUS,maxStep:STEP_HEIGHT,domainId:this.domainId});
      if(authored!==undefined)return authored===null?undefined:authored;
    }
    let best: number | undefined;
    const probe = (e: number, n: number, rim = false) => {
      const hit = this.support.query({ east: e, north: n, heightH: probeH, maxDrop, domainId: this.domainId, rim });
      if (hit && (best === undefined || hit.topH > best)) best = hit.topH;
    };
    probe(east, north);
    probe(east - BODY_RADIUS, north, true);
    probe(east + BODY_RADIUS, north, true);
    probe(east, north - BODY_RADIUS, true);
    probe(east, north + BODY_RADIUS, true);
    // The circular body can touch a rotated tread between the four cardinal
    // probes. Use the exact same authored polygon contact as the blocker.
    const contact = this.support.queryWalkableContact({ east, north, radius: BODY_RADIUS,
      heightH: probeH, maxDrop, domainId: this.domainId });
    if (contact && (best === undefined || contact.topH > best)) best = contact.topH;
    return best;
  }

  /** Render-cadence mouse/touch look, independent of the ground step clock. */
  applyLook(dx:number,dy:number):void{
    this.yaw -= dx * LOOK_SENSITIVITY;
    this.pitch = Math.max(-PITCH_LIMIT, Math.min(PITCH_LIMIT, this.pitch + dy * LOOK_SENSITIVITY));
    this.yaw = ((this.yaw % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
  }

  update(dt: number, input: WalkInput): WalkPose {
    this.applyLook(input.lookDx,input.lookDy);

    // Movement intent in the ENH plane; facing = (sin yaw, cos yaw).
    const magnitude = Math.min(1, Math.hypot(input.forward, input.right));
    const low=this.grounded&&this.domainId==='underground/mine'?this.lowCapsule:undefined;
    this.crouched=low?.(this.pose,this.pose)===true;
    const scale=typeof input.speedScale==='number'&&Number.isFinite(input.speedScale)?Math.max(.55,Math.min(1,input.speedScale)):1;
    const speed = (input.sprintHeld && input.forward > 0.12 ? SPRINT_METRES_PER_SECOND : WALK_METRES_PER_SECOND)*scale;
    if (magnitude > 1e-4) {
      const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
      // Intent axes: forward along facing, right = facing rotated +90° (E,N).
      const dirE = (sin * input.forward + cos * input.right) / Math.max(1, Math.hypot(input.forward, input.right));
      const dirN = (cos * input.forward - sin * input.right) / Math.max(1, Math.hypot(input.forward, input.right));
      let candidateE = this.east + dirE * speed * magnitude * dt;
      let candidateN = this.north + dirN * speed * magnitude * dt;
      if(low&&!this.crouched&&low(this.pose,{east:candidateE,north:candidateN}))this.crouched=true;
      if(this.crouched){
        candidateE=this.east+dirE*Math.min(speed,2.4)*magnitude*dt;
        candidateN=this.north+dirN*Math.min(speed,2.4)*magnitude*dt;
      }
      if(this.clipGroundStep){const clip=this.clipGroundStep(this.pose,{east:candidateE,north:candidateN});if(clip){candidateE=clip.east;candidateN=clip.north;}}
      // Viewer rule: (1) candidate must have walkable support within the
      // 0.43 m step allowance; (2) no collider AABB may intersect the body
      // capsule standing at that support height.
      const surface = this.surfaceAt(candidateE, candidateN);
      const landing = surface === undefined
        ? this.surfaceAt(candidateE, candidateN, MAX_WALK_OFF_DROP + STEP_HEIGHT)
        : surface;
      const blockedAtCurrentHeight = this.support.bodyBlocked({
        east: candidateE, north: candidateN, radius: BODY_RADIUS, standH: this.height, supportHeight: this.grounded?landing:Math.min(this.height,landing??this.height), ...(this.crouched?{bodyHeight:1.1}:{}), domainId: this.domainId,
      });
      const blockedAtLanding = landing !== undefined && this.support.bodyBlocked({
        east: candidateE, north: candidateN, radius: BODY_RADIUS, standH: landing, supportHeight: landing, ...(this.crouched?{bodyHeight:1.1}:{}), domainId: this.domainId,
      });
      const slopeDenied=this.grounded&&surface!==undefined&&!this.support.allowsGroundStep(this.domainId,this.pose,{east:candidateE,north:candidateN,height:surface});
      const escape=blockedAtLanding&&this.grounded&&!this.crouched&&surface!==undefined&&this.support.allowsStaticOverlapEgress({east:this.east,north:this.north,standH:this.height},{east:candidateE,north:candidateN,standH:surface},BODY_RADIUS,this.domainId);
      // Airborne movement must not enter a walkable top while the feet are
      // already below it. Analytic terrain has no solid AABB to stop that
      // lateral step; once under the top, a later downward sweep cannot hit it.
      // Wait until the jump actually clears the candidate surface.
      const entersUnderLanding=!this.grounded&&landing!==undefined&&landing>this.height+1e-6;
      if (slopeDenied || (!this.grounded && blockedAtCurrentHeight) || entersUnderLanding || blockedAtLanding&&!escape || landing === undefined) {
        this.blockedFrames++;
      } else {
        // The projected clear landing belongs to the exact accepted horizontal step.
        if(!this.grounded&&landing!==undefined&&landing<=this.height+1e-6&&Math.hypot(candidateE-this.east,candidateN-this.north)>1e-6){this.previousAirLanding=this.airLanding;this.airLanding={east:candidateE,north:candidateN,height:landing};}
        this.east = candidateE;
        this.north = candidateN;
        if (this.grounded && surface !== undefined) {
          this.height = surface; // follow steps/slopes within the 0.43 m rule
          this.overlapping=escape===true;
        } else if (this.grounded && landing !== undefined) {
          // Leave the ledge under normal gravity. Do not snap to a lower floor;
          // the vertical integrator lands only after physically traversing it.
          this.airLanding={east:candidateE,north:candidateN,height:landing};
          this.grounded = false;
          this.riseSpeed = 0;
        }
      }
    }

    // Vertical: real gravity + 1.255 m jump impulse. Trapezoid integration
    // keeps the 1.255 m apex exact for linear velocity (semi-implicit Euler
    // loses ~5% at 60 Hz).
    if (this.grounded && !this.crouched && !this.overlapping && input.jumpPressed && !this.jumpWasPressed) {
      this.previousAirLanding=undefined;
      this.airLanding=this.support.bodyBlocked({east:this.east,north:this.north,standH:this.height,radius:BODY_RADIUS,domainId:this.domainId})?undefined:{east:this.east,north:this.north,height:this.height};
      this.riseSpeed = JUMP_VELOCITY;
      this.grounded = false;
    }
    this.jumpWasPressed = input.jumpPressed;
    if (!this.grounded) {
      const before = this.riseSpeed;
      const fromH = this.height;
      this.riseSpeed -= GRAVITY * dt;
      this.height += ((before + this.riseSpeed) / 2) * dt;
      // Descending contact must lie inside the swept interval, even if a
      // long frame crosses the entire floor. Step-up allowance is for walking.
      const ground = this.riseSpeed <= 0 && this.height <= fromH
        ? this.surfaceAt(this.east, this.north, fromH - this.height, fromH)
        : undefined;
      if (ground !== undefined) {
        const clear=(p:{east:number;north:number;height:number})=>!this.support.bodyBlocked({east:p.east,north:p.north,standH:p.height,supportHeight:p.height,radius:BODY_RADIUS,domainId:this.domainId});
        const contact={east:this.east,north:this.north,height:ground};
        if(clear(contact)){
          this.height=ground;this.riseSpeed=0;this.grounded=true;this.overlapping=false;this.airLanding=this.previousAirLanding=undefined;
        }else{
          // A blocker may have appeared at the rim during streaming or a
          // dynamic object may have moved. Never plant the body inside it.
          // Only retreat to the immediately preceding, still-certified local
          // landing, within a single bounded step; no spawn/remote snapback.
          const safe=[this.airLanding,this.previousAirLanding].find(p=>p&&p.height<=fromH+.025&&p.height>=this.height-.025&&Math.hypot(p.east-this.east,p.north-this.north)<=BODY_RADIUS*2&&clear(p)&&Math.abs((this.support.query({east:p.east,north:p.north,heightH:p.height+.025,maxDrop:.05,domainId:this.domainId})?.topH??Infinity)-p.height)<=.025);
          if(safe){
            this.east=safe.east;this.north=safe.north;this.height=safe.height;this.riseSpeed=0;this.grounded=true;this.overlapping=false;this.airLanding=this.previousAirLanding=undefined;
          }else{
            // Physical contact, NOT a certified foot: settle rather than
            // hover forever. Only user-directed overlap egress can recover.
            this.height=ground;this.riseSpeed=0;this.grounded=true;this.overlapping=true;
            this.airLanding=this.previousAirLanding=undefined;
          }
        }
      }
    } else {
      // Walking off an edge: no support below within the drop allowance.
      if(this.overlapping&&!this.support.bodyBlocked({east:this.east,north:this.north,standH:this.height,radius:BODY_RADIUS,domainId:this.domainId}))this.overlapping=false;
      const ground = this.surfaceAt(this.east, this.north);
      if (ground === undefined) {
        this.grounded = false;
        this.riseSpeed = 0;
      }
    }
    return this.pose;
  }
}

/** Bounded production catch-up: no single stalled render frame can skip
 * a thin fence or run an unbounded physics loop. Keep the full normal
 * 30/60Hz rate; under a severe stall consume at most 100ms. Stop at the
 * first crossing so the host can prepare that exact domain foot. */
export function advanceWalkFrame(sim:LocalWalkSim,dt:number,input:WalkInput,stop:()=>boolean=()=>false):WalkPose{
 const elapsed=Number.isFinite(dt)?Math.min(.1,Math.max(0,dt)):0;
 const steps=Math.max(1,Math.ceil(elapsed*30-1e-9));
 const step=elapsed/steps;
 let pose=sim.pose;
 for(let i=0;i<steps;i++){
  pose=sim.update(step,i===0?input:{...input,lookDx:0,lookDy:0});
  if(stop())break;
 }
 return pose;
}

/** The source-authored front ridge was surveyed with 0.125m (60Hz at
 * ordinary walk speed) segments. Variable 240Hz substeps can be rejected
 * at a tiny triangle boundary that the unchanged 60Hz certified segment
 * traverses, e.g. E478.65,N744.5. Accumulate only ordinary grounded ridge
 * horizontal input to the same 60Hz simulation clock. Never weaken its
 * 0.85 uphill predicate, body radius, support, transfer or server authority.
 * Camera look remains immediate at every render frame. */
export function createAuthoredRidgeStepper(){
 const fixed=1/60;
 let remaining=0;
 function reset(){remaining=0;}
 function update(sim:LocalWalkSim,dt:number,input:WalkInput,active:boolean,stop:()=>boolean=()=>false):WalkPose{
  if(!active||!sim.pose.grounded||input.jumpPressed||sim.needsEscape||Math.hypot(input.forward,input.right)<=1e-4){
   reset();return advanceWalkFrame(sim,dt,input,stop);
  }
  sim.applyLook(input.lookDx,input.lookDy);
  remaining+=Number.isFinite(dt)?Math.min(.1,Math.max(0,dt)):0;
  const gazeConsumed={...input,lookDx:0,lookDy:0};
  let pose=sim.pose;
  while(remaining+1e-9>=fixed){
   remaining=Math.max(0,remaining-fixed);
   pose=sim.update(fixed,gazeConsumed);
   // A crossing or natural airborne step hands control back immediately;
   // no deferred local distance survives a new domain, landing or lock.
   if(stop()||!pose.grounded||sim.needsEscape){reset();break;}
  }
  return pose;
 }
 return {update,reset};
}

/** Camera placement for the PlayCanvas host: ENH foot -> render XYZ. */
export function applyWalkCamera(
  camera: { setPosition(x: number, y: number, z: number): void; setEulerAngles(x: number, y: number, z: number): void },
  pose: WalkPose,
  mode: 'first' | 'third' = 'first',
): void {
  // Render frame: X=E, Y=H, Z=-N (coordinates.ts contract).
  const eye = pose.height + EYE_HEIGHT;
  if (mode === 'first') {
    camera.setPosition(pose.east, eye, -pose.north);
  } else {
    const back = 4;
    camera.setPosition(
      pose.east - Math.sin(pose.yaw) * back,
      eye + 1.2,
      -pose.north + Math.cos(pose.yaw) * back,
    );
  }
  // Camera default look is -Z (= +N). Facing (sin yaw, -cos yaw) in render XYZ
  // needs a Y rotation of -yaw; pitch sign matches the viewer (dy positive = up).
  camera.setEulerAngles(pose.pitch * 180 / Math.PI, -pose.yaw * 180 / Math.PI, 0);
}

/** Touch look rate at full joystick deflection (radians/second). */
export const TOUCH_LOOK_RATE = 2;

/** Translate InputBridge state into a WalkInput frame (keys + touch + look). */
export function walkInputFrom(state: PlayerInputState, dt: number, keyCode: Record<string, number> = {} as Record<string, number>): WalkInput {
  const k = (code: string) => state.keys[keyCode[code] ?? -1] ?? 0;
  const [stickX = 0, stickY = 0] = state.leftStick;
  const [lookX = 0, lookY = 0] = state.rightStick;
  const keyboardForward = (k('W') || k('UP') ? 1 : 0) - (k('S') || k('DOWN') ? 1 : 0);
  const keyboardRight = (k('D') || k('RIGHT') ? 1 : 0) - (k('A') || k('LEFT') ? 1 : 0);
  return {
    forward: Math.max(-1, Math.min(1, keyboardForward + stickY)),
    right: Math.max(-1, Math.min(1, keyboardRight + stickX)),
    // Desktop mouse deltas are pixels (LOOK_SENSITIVITY applies inside the
    // sim); touch joystick positions become a radian/second look rate.
    lookDx: (state.mouse[0] ?? 0) + lookX * TOUCH_LOOK_RATE * dt,
    lookDy: (state.mouse[1] ?? 0) + lookY * TOUCH_LOOK_RATE * dt,
    jumpPressed: state.jump > 0 || state.touchJump,
    sprintHeld: k('SHIFT') > 0,
  };
}
