/**
 * Q1 tour-rail ride controller (pure, host-agnostic).
 *
 * Consumes the captured q1-tour-rail route/stops and the original timetable.
 * It decides board/disembark eligibility and the exact seat pose along the
 * loop; it does NOT grant transport authority. The 4.0 host still has to
 * publish the accepted ride state and the server remains the sole motion
 * authority (the mount is owned by Q2).
 */
import { createRailTimetable, railDwellSeconds } from '../../../../tools/voxel-tavern/town-blockout/town-rail-timetable';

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
  now: () => number = () => performance.now(),
) {
  if (route.length < 2) throw new RangeError('tour rail needs at least two route points');
  if (stops.length < 2) throw new RangeError('tour rail needs at least two stops');
  const cumulative = [0];
  for (let i = 1; i < route.length; i++) {
    cumulative.push(cumulative[i - 1] + Math.hypot(route[i].east - route[i - 1].east, route[i].north - route[i - 1].north));
  }
  const closing = Math.hypot(route[0].east - route.at(-1)!.east, route[0].north - route.at(-1)!.north);
  const length = cumulative.at(-1)! + closing;
  if (!(length > 0)) throw new RangeError('tour rail route has zero length');
  if (stops.some((stop) => !Number.isFinite(stop.distance) || stop.distance < 0 || stop.distance >= length)) {
    throw new RangeError('tour rail stop distance outside the route');
  }
  const timetable = createRailTimetable(stops as readonly (TourRailStop & { distance: number })[], length);
  let riding = false;
  let clockMs = now();
  let phase = { leg: 0, distance: 0, stopped: true, secondsLeft: railDwellSeconds };

  function wrap(distance: number) {
    return ((distance % length) + length) % length;
  }

  function poseAt(distance: number): TourRailPose {
    const d = wrap(distance);
    let i = 0;
    while (i < route.length - 1 && d >= cumulative[i + 1]) i++;
    const a = route[i], b = i + 1 < route.length ? route[i + 1] : route[0];
    const start = cumulative[i], span = (i + 1 < route.length ? cumulative[i + 1] : length) - start;
    const t = span > 0 ? Math.min(1, Math.max(0, (d - start) / span)) : 0;
    return {
      east: a.east + (b.east - a.east) * t,
      north: a.north + (b.north - a.north) * t,
      height: a.height + (b.height - a.height) * t,
      yaw: tourRailYaw(b.east - a.east, b.north - a.north),
    };
  }

  function currentStop() {
    return phase.stopped ? timetable.legs[phase.leg].from : undefined;
  }

  function canBoard(east: number, north: number, ground: number) {
    const stop = currentStop();
    return stop && Math.abs(ground - stop.ground) < BOARD_HEIGHT
      && Math.hypot(east - stop.east, north - stop.north) < BOARD_RADIUS ? stop : undefined;
  }

  return {
    routeLength: length,
    stops,
    cycleSeconds: timetable.cycleSeconds,
    dwellSeconds: railDwellSeconds,
    get riding() { return riding; },
    get atPlatform() { return phase.stopped; },
    get currentStop() { return currentStop(); },
    get seat() { return poseAt(phase.distance); },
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
      const exit = seats.find((seat) => !canStand || canStand(seat.east, seat.north, seat.ground));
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
      return { riding, atPlatform: phase.stopped, stop: currentStop(), seat: riding ? poseAt(phase.distance) : undefined };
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
