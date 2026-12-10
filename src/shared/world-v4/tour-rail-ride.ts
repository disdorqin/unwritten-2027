/**
 * Q1 tour-rail ride controller (pure, host-agnostic).
 *
 * Consumes the captured q1-tour-rail route/stops and the original timetable.
 * It decides board/disembark eligibility and the exact seat pose along the
 * loop; it does NOT grant transport authority. The 4.0 host still has to
 * publish the accepted ride state and the server remains the sole motion
 * authority (the mount is owned by Q2).
 */
import { createRailTimetable, railDwellSeconds } from './tour-rail-timetable.js';
import {tourRailBodyBlocks} from './tour-rail-body.js';

export type TourRailRoutePoint = Readonly<{ east: number; north: number; height: number }>;
export type TourRailStop = Readonly<{
  id: string; label: string; east: number; north: number; ground: number; railY: number;
  yaw: number; halfLength: number; speed: number; distance: number;
}>;
export type TourRailPose = Readonly<{ east: number; north: number; height: number; yaw: number }>;

export type TourRailRide = ReturnType<typeof createTourRailRide>;

const BOARD_RADIUS = 3, BOARD_HEIGHT = .65;

/** Same yaw convention as LocalWalkSim: forward = (sin yaw, cos yaw). */
export function tourRailYaw(dEast: number, dNorth: number) {
  return Math.atan2(dEast, dNorth);
}

export function createTourRailRide(
  route: readonly TourRailRoutePoint[],
  stops: readonly TourRailStop[],
  length: number, // original spline length (platform alignment changes the chords, not the clock)
  now: () => number = Date.now,
) {
  if (route.length < 2) throw new RangeError('tour rail needs at least two route points');
  if (stops.length < 2) throw new RangeError('tour rail needs at least two stops');
  if (!(length > 0) || !Number.isFinite(length)) throw new RangeError('invalid original tour rail length');
  if (stops.some((stop) => !Number.isFinite(stop.distance) || stop.distance < 0 || stop.distance >= length)) {
    throw new RangeError('tour rail stop distance outside the route');
  }
  const timetable = createRailTimetable(stops as readonly (TourRailStop & { distance: number })[], length);
  let riding = false;
  let clockMs = now();
  let phase = timetable.sample(clockMs, { leg: 0, distance: 0, stopped: true, secondsLeft: railDwellSeconds });

  function wrap(distance: number) {
    return ((distance % length) + length) % length;
  }

  function poseAt(distance: number): TourRailPose {
    const f = wrap(distance) / length * route.length, i = Math.min(route.length-1, Math.floor(f)), t = f-i;
    const a = route[i], b = route[(i+1) % route.length];
    return {
      east: a.east + (b.east - a.east) * t,
      north: a.north + (b.north - a.north) * t,
      height: a.height + (b.height - a.height) * t,
      yaw: tourRailYaw(b.east - a.east, b.north - a.north),
    };
  }

  // Vehicle pivots in the original builder sit midway between the two bogies.
  function vehicleAt(distance: number) {
    const back = poseAt(distance-2.1), front = poseAt(distance+2.1);
    const de = front.east-back.east, dn = front.north-back.north;
    return { east:(back.east+front.east)/2, north:(back.north+front.north)/2, height:(back.height+front.height)/2,
      yaw:tourRailYaw(de,dn), pitch:Math.atan2(front.height-back.height,Math.hypot(de,dn)) };
  }
  function seatAt(distance: number): TourRailPose {
    const {east,north,height} = vehicleAt(distance), rear=poseAt(distance-5), ahead=poseAt(distance+12);
    return { east,north,height:height+2.46,yaw:tourRailYaw(ahead.east-rear.east,ahead.north-rear.north) };
  }
  function vehiclesAt(distance:number){return [6.15,0,-6.15].map(offset=>vehicleAt(distance+offset));}
  function currentStop() {
    return phase.stopped ? timetable.legs[phase.leg].from : undefined;
  }

  function canBoard(east: number, north: number, ground: number) {
    const stop = currentStop();
    return stop && Math.abs(ground - stop.ground) < BOARD_HEIGHT
      && Math.hypot(east - stop.east, north - stop.north) < BOARD_RADIUS
      && !tourRailBodyBlocks(vehiclesAt(phase.distance),east,north,ground,1.8,.27) ? stop : undefined;
  }

  return {
    routeLength: length,
    stops,
    cycleSeconds: timetable.cycleSeconds,
    dwellSeconds: railDwellSeconds,
    get riding() { return riding; },
    get atPlatform() { return phase.stopped; },
    get currentStop() { return currentStop(); },
    get seat() { return seatAt(phase.distance); },
    get vehicles() { return vehiclesAt(phase.distance); },
    vehiclesAt,
    canBoard,
    board(stopId: string) {
      if (riding || currentStop()?.id !== stopId) return false;
      riding = true;
      return true;
    },
    disembark(canStand?: (east: number, north: number, ground: number) => boolean) {
      if (!riding) return undefined;
      const stop = currentStop();
      if (!stop) return undefined;
      const seats = [[2.25, 0], [-2.25, 0], [0, 2.25], [0, -2.25]]
        .map(([de, dn]) => ({ east: stop.east + de, north: stop.north + dn, ground: stop.ground }));
      const cars=vehiclesAt(phase.distance);
      const exit = seats.find(seat=>!tourRailBodyBlocks(cars,seat.east,seat.north,seat.ground,1.8,.27)&&(!canStand||canStand(seat.east,seat.north,seat.ground)));
      if (!exit) return undefined;
      riding = false;
      return exit;
    },
    cancelRide() { riding = false; },
    /** Advance the shared clock and sample the timetable. */
    update(seconds: number) {
      if (!(seconds >= 0) || !Number.isFinite(seconds)) throw new RangeError('invalid tour rail delta');
      clockMs += seconds * 1000;
      phase = timetable.sample(clockMs, phase);
      return { riding, atPlatform: phase.stopped, stop: currentStop(), seat: riding ? seatAt(phase.distance) : undefined };
    },
    timetable(stopId: string) {
      return {
        atStop: currentStop(),
        nextStop: timetable.legs[phase.leg].to,
        departureSeconds: phase.stopped ? phase.secondsLeft : undefined,
        ...timetable.arrival(phase, stopId),
      };
    },
    /** Deterministic pose for tests/authority review. */
    poseAt,
  };
}
